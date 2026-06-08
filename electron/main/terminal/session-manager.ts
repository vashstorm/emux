/**
 * Session Manager
 * Manages terminal PTY sessions attached to tmux targets
 * Implements terminal session manager behavior for the TypeScript Electron backend.
 */

import { EventEmitter } from 'events';
import { TmuxAdapter } from '../tmux/adapter.js';
import { spawnTmuxAttach, type PtyInstance } from './pty.js';
import {
  nextTerminalGroupName,
  normalizeWindowSize,
  parseAttachTarget,
  type WindowSize,
  CHANNEL_CAPACITY,
  TERMINAL_CLOSE_GRACE_MS,
} from './target.js';
import { TerminalSession, type SessionInfo, type MessageHandler } from './terminal-session.js';
import type { TerminalServerMessage } from '../../shared/ipc.js';
import { IpcError } from '../../shared/errors.js';
import log from 'electron-log/main';

interface ActiveSession {
  session: TerminalSession;
  outputEmitter: EventEmitter;
  pendingMessages: TerminalServerMessage[];
}

export class SessionManager {
  private readonly sessions = new Map<string, ActiveSession>();
  private readonly tmux: TmuxAdapter;
  private nextId = 0;

  constructor(tmuxPath?: string) {
    this.tmux = new TmuxAdapter(undefined, tmuxPath);
  }

  async attach(
    targetName: string,
    target: string,
    initialSize: WindowSize = { cols: 80, rows: 24 }
  ): Promise<{ sessionId: string; target: string }> {
    if (!targetName?.trim()) {
      throw new IpcError('bad_request', 'target name is required');
    }

    const trimmedTarget = target?.trim();
    if (!trimmedTarget) {
      throw new IpcError('bad_request', 'session target is required');
    }

    const size = normalizeWindowSize(initialSize);
    const tempSession = nextTerminalGroupName();

    try {
      await this.prepareTerminalTarget(trimmedTarget, tempSession);
    } catch (error) {
      await this.cleanupTerminalGroup(tempSession);
      throw error;
    }

    const pty = this.spawnPtyForTarget(tempSession, size);
    const sessionId = this.nextSessionId(targetName);
    const outputEmitter = new EventEmitter();
    outputEmitter.setMaxListeners(CHANNEL_CAPACITY);
    const pendingMessages: TerminalServerMessage[] = [];

    const onMessage: MessageHandler = (message: TerminalServerMessage) => {
      if (outputEmitter.listenerCount('message') === 0) {
        pendingMessages.push(message);
        return;
      }
      outputEmitter.emit('message', message);
    };

    const session = new TerminalSession(
      sessionId,
      targetName,
      trimmedTarget,
      tempSession,
      pty,
      onMessage
    );

    this.sessions.set(sessionId, { session, outputEmitter, pendingMessages });

    log.debug(
      `terminal pty client attached: targetName=${targetName}, target=${trimmedTarget}, tempSession=${tempSession}`
    );

    return { sessionId, target: trimmedTarget };
  }

  private async prepareTerminalTarget(
    displayTarget: string,
    tempSession: string
  ): Promise<void> {
    const resolved = await this.resolveTerminalTarget(displayTarget);

    await this.tmux.runCommand([
      'new-session',
      '-d',
      '-t',
      resolved.sourceSession,
      '-s',
      tempSession,
    ]);

    await this.tmux.runCommand([
      'set-option',
      '-t',
      tempSession,
      'status',
      'off',
    ]);

    await this.tmux.runCommand([
      'select-window',
      '-t',
      `${tempSession}:${resolved.windowId}`,
    ]);

    await this.tmux.runCommand([
      'select-pane',
      '-t',
      resolved.paneId,
    ]);
  }

  private async resolveTerminalTarget(
    target: string
  ): Promise<{ sourceSession: string; windowId: string; paneId: string }> {
    const tmuxTarget = parseAttachTarget(target);
    const output = await this.tmux.runCommand([
      'display-message',
      '-p',
      '-t',
      tmuxTarget,
      '-F',
      '#{session_name}\x1f#{window_id}\x1f#{pane_id}',
    ]);

    const fields = output.split('\x1f');
    if (fields.length !== 3) {
      throw new IpcError(
        'internal_error',
        `tmux did not resolve target ${tmuxTarget} to a session, window, and pane id`
      );
    }

    const sourceSession = fields[0]?.trim();
    const windowId = fields[1]?.trim();
    const paneId = fields[2]?.trim();

    if (
      !sourceSession ||
      !windowId ||
      !windowId.startsWith('@') ||
      !paneId ||
      !paneId.startsWith('%')
    ) {
      throw new IpcError(
        'internal_error',
        `tmux did not resolve target ${tmuxTarget} to valid terminal ids`
      );
    }

    return { sourceSession, windowId, paneId };
  }

  private spawnPtyForTarget(tempSession: string, size: WindowSize): PtyInstance {
    const tmuxPath = this.tmux.getPath();
    return spawnTmuxAttach(tmuxPath, tempSession, size);
  }

  async cleanupTerminalGroup(tempSession: string): Promise<void> {
    try {
      const tmuxPath = this.tmux.getPath();
      const { execFile } = await import('child_process');
      await new Promise<void>((resolve, reject) => {
        execFile(
          tmuxPath,
          ['kill-session', '-t', tempSession],
          (error) => {
            if (error) reject(error);
            else resolve();
          }
        );
      });
    } catch {
      // Ignore cleanup errors
    }
  }

  async detach(sessionId: string): Promise<void> {
    const activeSession = this.sessions.get(sessionId);
    if (!activeSession) {
      return;
    }

    const { session, outputEmitter, pendingMessages } = activeSession;
    pendingMessages.length = 0;
    await session.close();
    await session.waitClosed();
    await this.cleanupTerminalGroup(session.getTempSession());
    outputEmitter.removeAllListeners();
    this.sessions.delete(sessionId);
  }

  private shuttingDown = false;

  async shutdown(): Promise<void> {
    if (this.shuttingDown) {
      return;
    }
    this.shuttingDown = true;

    try {
      const allSessions = Array.from(this.sessions.values()).map(
        ({ session }) => session
      );

      for (const session of allSessions) {
        await session.close();
      }

      for (const session of allSessions) {
        await session.waitClosed();
      }

      await new Promise((resolve) => setTimeout(resolve, TERMINAL_CLOSE_GRACE_MS));

      for (const { session, outputEmitter, pendingMessages } of Array.from(this.sessions.values())) {
        pendingMessages.length = 0;
        await this.cleanupTerminalGroup(session.getTempSession());
        outputEmitter.removeAllListeners();
      }
      this.sessions.clear();
    } finally {
      this.shuttingDown = false;
    }
  }

  listActive(): SessionInfo[] {
    return Array.from(this.sessions.values())
      .map(({ session }) => session.info())
      .sort((a, b) => {
        const cmp = a.targetName.localeCompare(b.targetName);
        if (cmp !== 0) return cmp;
        return a.target.localeCompare(b.target);
      });
  }

  getSession(sessionId: string): TerminalSession | undefined {
    return this.sessions.get(sessionId)?.session;
  }

  getOutputEmitter(sessionId: string): EventEmitter | undefined {
    return this.sessions.get(sessionId)?.outputEmitter;
  }

  flushPendingOutput(sessionId: string): void {
    const activeSession = this.sessions.get(sessionId);
    if (!activeSession) {
      return;
    }

    for (const message of activeSession.pendingMessages.splice(0)) {
      activeSession.outputEmitter.emit('message', message);
    }
  }

  hasSession(sessionId: string): boolean {
    return this.sessions.has(sessionId);
  }

  private nextSessionId(targetName: string): string {
    this.nextId += 1;
    return `${targetName}#${this.nextId}`;
  }
}

export type { WindowSize };

/**
 * Terminal Session
 * Wraps node-pty process with event handlers for data/exit
 * Implements terminal session behavior for the TypeScript Electron backend.
 */

import type { TerminalServerMessage } from '../../shared/ipc.js';
import type { IpcErrorPayload } from '../../shared/errors.js';
import type { PtyInstance } from './pty.js';
import type { WindowSize } from './target.js';

export type MessageHandler = (message: TerminalServerMessage) => void;

export class TerminalSession {
  private readonly id: string;
  private readonly targetName: string;
  private readonly target: string;
  private readonly tempSession: string;
  private readonly pty: PtyInstance;
  private readonly onMessage: MessageHandler;
  private closed = false;
  private closeSent = false;

  constructor(
    id: string,
    targetName: string,
    target: string,
    tempSession: string,
    pty: PtyInstance,
    onMessage: MessageHandler
  ) {
    this.id = id;
    this.targetName = targetName;
    this.target = target;
    this.tempSession = tempSession;
    this.pty = pty;
    this.onMessage = onMessage;

    this.pty.onData((data: string) => {
      if (!this.closed) {
        this.onMessage({ type: 'output', data });
      }
    });

    this.pty.onExit((exitData) => {
      this.handleExit(exitData.exitCode, exitData.signal);
    });
  }

  getId(): string {
    return this.id;
  }

  getTargetName(): string {
    return this.targetName;
  }

  getTarget(): string {
    return this.target;
  }

  getTempSession(): string {
    return this.tempSession;
  }

  getPid(): number | undefined {
    return this.pty.process.pid;
  }

  write(data: string): void {
    if (this.closed) {
      throw new Error('Session is closed');
    }
    this.pty.write(data);
  }

  resize(size: WindowSize): void {
    if (this.closed) {
      throw new Error('Session is closed');
    }
    this.pty.resize(size.cols, size.rows);
  }

  async close(): Promise<void> {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.pty.kill();
    this.sendCloseOnce();
  }

  private static readonly WAIT_CLOSED_TIMEOUT_MS = 5000;

  waitClosed(): Promise<void> {
    return new Promise((resolve) => {
      if (this.closeSent) {
        resolve();
        return;
      }
      const startTime = Date.now();
      const checkClosed = () => {
        if (this.closeSent) {
          resolve();
        } else if (Date.now() - startTime >= TerminalSession.WAIT_CLOSED_TIMEOUT_MS) {
          resolve();
        } else {
          setTimeout(checkClosed, 10);
        }
      };
      checkClosed();
    });
  }

  info(): SessionInfo {
    return {
      id: this.id,
      targetName: this.targetName,
      target: this.target,
    };
  }

  private handleExit(exitCode: number, signal?: number): void {
    if (this.closed) {
      return;
    }

    if (signal) {
      this.onMessage({
        type: 'error',
        error: {
          code: 'terminal_closed',
          message: `Terminal session ended with signal ${signal}`,
        },
      });
    } else if (exitCode !== 0) {
      this.onMessage({
        type: 'error',
        error: {
          code: 'terminal_closed',
          message: `Terminal session ended with exit code ${exitCode}`,
        },
      });
    }

    this.closed = true;
    this.sendCloseOnce();
  }

  private sendCloseOnce(): void {
    if (!this.closeSent) {
      this.closeSent = true;
      this.onMessage({ type: 'close' });
    }
  }
}

export interface SessionInfo {
  id: string;
  targetName: string;
  target: string;
}

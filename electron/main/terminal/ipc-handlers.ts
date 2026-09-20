/**
 * Terminal IPC Handler
 * Registers terminal IPC channels and integrates with SessionManager
 */

import { ipcMain, BrowserWindow } from 'electron';
import { ipcResultOk } from '../../shared/ipc.js';
import { SessionManager } from './session-manager.js';
import type { TerminalServerMessage } from '../../shared/ipc.js';

let sessionManager: SessionManager | null = null;
let mainWindowRef: BrowserWindow | null = null;
const outputHandlers = new Map<string, (message: TerminalServerMessage) => void>();

export function initTerminalIpc(mainWindow: BrowserWindow, tmuxPath?: string): void {
  mainWindowRef = mainWindow;
  sessionManager = new SessionManager(tmuxPath);
}

/**
 * Update the main window reference when the window is recreated (macOS activate)
 */
export function updateTerminalMainWindow(mainWindow: BrowserWindow): void {
  mainWindowRef = mainWindow;
}

export function getSessionManager(): SessionManager | null {
  return sessionManager;
}

export function setupTerminalIpcHandlers(): void {
  if (!sessionManager) {
    throw new Error('Terminal IPC not initialized - call initTerminalIpc first');
  }

  ipcMain.handle('terminal:attach', async (event, payload) => {
    validateSender(event);
    const { sessionId, target } = await sessionManager!.attach(
      payload.targetName,
      payload.target,
      { cols: payload.cols ?? 80, rows: payload.rows ?? 24 }
    );
    setupOutputListener(sessionId);
    return ipcResultOk({ sessionId, target });
  });

  ipcMain.handle('terminal:input', async (event, payload) => {
    validateSender(event);
    const session = sessionManager!.getSession(payload.sessionId);
    if (!session) {
      throw new Error(`Session ${payload.sessionId} not found`);
    }
    session.write(payload.data);
    return ipcResultOk(undefined);
  });

  ipcMain.handle('terminal:resize', async (event, payload) => {
    validateSender(event);
    const session = sessionManager!.getSession(payload.sessionId);
    if (!session) {
      throw new Error(`Session ${payload.sessionId} not found`);
    }
    session.resize({ cols: payload.cols, rows: payload.rows });
    return ipcResultOk(undefined);
  });

  ipcMain.handle('terminal:close', async (event, payload) => {
    validateSender(event);
    removeOutputListener(payload.sessionId);
    await sessionManager!.detach(payload.sessionId);
    return ipcResultOk(undefined);
  });
}

function validateSender(event: Electron.IpcMainInvokeEvent): void {
  if (!mainWindowRef) {
    throw new Error('No main window reference');
  }
  if (event.sender !== mainWindowRef.webContents) {
    throw new Error('Invalid IPC sender');
  }
}

function setupOutputListener(sessionId: string): void {
  if (!sessionManager || !mainWindowRef) return;

  const emitter = sessionManager.getOutputEmitter(sessionId);
  if (!emitter) return;

  removeOutputListener(sessionId);

  const handler = (message: TerminalServerMessage) => {
    if (message.type === 'close') {
      emitter.off('message', handler);
      outputHandlers.delete(sessionId);
    }
    if (mainWindowRef && !mainWindowRef.isDestroyed()) {
      mainWindowRef.webContents.send('terminal:output', { ...message, sessionId });
    }
  };

  outputHandlers.set(sessionId, handler);
  emitter.on('message', handler);
  sessionManager.flushPendingOutput(sessionId);
}

function removeOutputListener(sessionId: string): void {
  if (!sessionManager) return;
  const emitter = sessionManager.getOutputEmitter(sessionId);
  if (!emitter) return;
  const handler = outputHandlers.get(sessionId);
  if (handler) {
    emitter.off('message', handler);
    outputHandlers.delete(sessionId);
  }
}

export async function shutdownTerminalSessions(): Promise<void> {
  if (sessionManager) {
    outputHandlers.clear();
    await sessionManager.shutdown();
    sessionManager = null;
  }
}

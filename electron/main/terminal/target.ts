/**
 * Terminal Target Builder
 * Builds tmux target strings from session/window/pane components
 * Defines attach targets for terminal sessions in the TypeScript Electron backend.
 */

import { IpcError } from '../../shared/errors.js';

export const DEFAULT_COLS = 80;
export const DEFAULT_ROWS = 24;
export const CHANNEL_CAPACITY = 1024;
export const TERMINAL_CLOSE_GRACE_MS = 200;
export const TMUX_CLIENT_FLAGS = 'active-pane';
export const INTERNAL_PREFIX = 'emux-terminal-';

let terminalGroupId = 0;

export function nextTerminalGroupName(): string {
  const pid = process.pid;
  terminalGroupId += 1;
  return `${INTERNAL_PREFIX}${pid}-${terminalGroupId}`;
}

export interface WindowSize {
  cols: number;
  rows: number;
}

export function normalizeWindowSize(size: WindowSize): WindowSize {
  return {
    cols: size.cols < 1 ? DEFAULT_COLS : size.cols,
    rows: size.rows < 1 ? DEFAULT_ROWS : size.rows,
  };
}

export function parseAttachTarget(target: string): string {
  const trimmed = target?.trim();
  if (!trimmed) {
    throw new IpcError('bad_request', 'session target is required');
  }

  for (const prefix of ['session:', 'window:', 'pane:']) {
    if (trimmed.startsWith(prefix)) {
      const value = trimmed.slice(prefix.length).trim();
      if (!value) {
        throw new IpcError('bad_request', `${prefix.slice(0, -1)} target is required`);
      }
      return value;
    }
  }

  return trimmed;
}

export function buildTarget(session: string, window?: string, pane?: string): string {
  const trimmedSession = session?.trim();
  if (!trimmedSession) {
    throw new IpcError('bad_request', 'session target is required');
  }

if (pane !== undefined) {
    const trimmedPane = pane.trim();
    if (!trimmedPane) {
      throw new IpcError('bad_request', 'pane target is required');
    }
    if (trimmedPane.startsWith('%') || trimmedPane.includes(':') || trimmedPane.includes('.')) {
      if (window !== undefined) {
        const trimmedWindow = window.trim();
        if (!trimmedWindow.startsWith('@') && !trimmedWindow.includes(':')) {
          return `${trimmedSession}:${trimmedWindow}.${trimmedPane}`;
        }
        return `${trimmedSession}:${trimmedWindow}.${trimmedPane}`;
      }
      return `${trimmedSession}.${trimmedPane}`;
    }
    if (window !== undefined) {
      const trimmedWindow = window.trim();
      if (!trimmedWindow.startsWith('@') && !trimmedWindow.includes(':')) {
        return `${trimmedSession}:${trimmedWindow}.${trimmedPane}`;
      }
      return `${trimmedSession}:${trimmedWindow}.${trimmedPane}`;
    }
    return `${trimmedSession}.${trimmedPane}`;
  }

  if (window !== undefined) {
    const trimmedWindow = window.trim();
    if (!trimmedWindow) {
      throw new IpcError('bad_request', 'window target is required');
    }
    if (trimmedWindow.startsWith('@') || trimmedWindow.includes(':')) {
      return trimmedWindow;
    }
    return `${trimmedSession}:${trimmedWindow}`;
  }

  return trimmedSession;
}

export function buildTargetFromParams(params: {
  session: string;
  window?: string;
  pane?: string;
}): string {
  return buildTarget(params.session, params.window, params.pane);
}

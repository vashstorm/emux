/**
 * PTY Factory
 * Spawns node-pty processes for tmux terminal sessions
 * Mirrors Rust spawn_terminal_process in session/mod.rs
 */

import * as pty from 'node-pty';
import * as os from 'os';
import { DEFAULT_COLS, DEFAULT_ROWS, normalizeWindowSize, type WindowSize } from './target.js';
import { IpcError } from '../../shared/errors.js';

export interface PtyOptions {
  cols?: number;
  rows?: number;
  cwd?: string;
  env?: Record<string, string>;
}

export interface PtyInstance {
  process: pty.IPty;
  onData: (callback: (data: string) => void) => void;
  onExit: (callback: (exitData: { exitCode: number; signal?: number }) => void) => void;
  write: (data: string) => void;
  resize: (cols: number, rows: number) => void;
  kill: () => void;
}

function getDefaultEnv(): Record<string, string> {
  const env: Record<string, string> = { ...process.env } as Record<string, string>;
  delete env.TMUX;
  delete env.TMUX_PANE;
  env.LANG = 'en_US.UTF-8';
  env.LC_ALL = 'en_US.UTF-8';
  env.TERM = 'xterm-256color';
  return env;
}

export function spawnPty(
  command: string,
  args: string[],
  options: PtyOptions = {}
): PtyInstance {
  const cols = options.cols ?? DEFAULT_COLS;
  const rows = options.rows ?? DEFAULT_ROWS;
  const cwd = options.cwd ?? os.homedir();
  const env = options.env ?? getDefaultEnv();

  const normalizedSize = normalizeWindowSize({ cols, rows });

  try {
    const ptyProcess = pty.spawn(command, args, {
      name: 'xterm-256color',
      cols: normalizedSize.cols,
      rows: normalizedSize.rows,
      cwd,
      env,
    });

    return {
      process: ptyProcess,
      onData: (callback: (data: string) => void) => {
        ptyProcess.onData(callback);
      },
      onExit: (callback: (exitData: { exitCode: number; signal?: number }) => void) => {
        ptyProcess.onExit(({ exitCode, signal }) => {
          callback({ exitCode, signal: signal ?? undefined });
        });
      },
      write: (data: string) => {
        ptyProcess.write(data);
      },
      resize: (cols: number, rows: number) => {
        const size = normalizeWindowSize({ cols, rows });
        ptyProcess.resize(size.cols, size.rows);
      },
      kill: () => {
        ptyProcess.kill();
      },
    };
  } catch (error) {
    throw new IpcError(
      'internal_error',
      `failed to spawn PTY: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

export function spawnTmuxAttach(
  tmuxPath: string,
  targetName: string,
  target: string,
  size: WindowSize
): PtyInstance {
  const args = [
    '-L',
    targetName,
    'attach-session',
    '-f',
    'active-pane',
    '-t',
    target,
  ];

  return spawnPty(tmuxPath, args, {
    cols: size.cols,
    rows: size.rows,
  });
}

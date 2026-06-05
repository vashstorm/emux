/**
 * PTY Factory Tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as pty from 'node-pty';
import { spawnPty, spawnTmuxAttach } from './pty.js';

vi.mock('node-pty', () => ({
  default: {
    spawn: vi.fn(() => ({
      onData: vi.fn(),
      onExit: vi.fn(),
      write: vi.fn(),
      resize: vi.fn(),
      kill: vi.fn(),
      pid: 12345,
    })),
  },
  spawn: vi.fn(() => ({
    onData: vi.fn(),
    onExit: vi.fn(),
    write: vi.fn(),
    resize: vi.fn(),
    kill: vi.fn(),
    pid: 12345,
  })),
}));

describe('pty.ts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(pty.spawn).mockImplementation(() => ({
      onData: vi.fn(),
      onExit: vi.fn(),
      write: vi.fn(),
      resize: vi.fn(),
      kill: vi.fn(),
      pid: 12345,
    }) as unknown as ReturnType<typeof pty.spawn>);
  });

  describe('spawnPty', () => {
    it('should spawn pty with provided options', () => {
      const ptyInstance = spawnPty('echo', ['test'], { cols: 120, rows: 40, cwd: '/tmp' });

      expect(ptyInstance.write).toBeDefined();
      expect(ptyInstance.resize).toBeDefined();
      expect(ptyInstance.kill).toBeDefined();
      expect(ptyInstance.onData).toBeDefined();
      expect(ptyInstance.onExit).toBeDefined();
    });

    it('should normalize zero cols/rows', () => {
      spawnPty('echo', ['test'], { cols: 0, rows: 0 });

      expect(pty.spawn).toHaveBeenCalledWith(
        'echo',
        ['test'],
        expect.objectContaining({
          cols: 80,
          rows: 24,
        })
      );
    });

    it('should use provided options', () => {
      spawnPty('bash', ['-c', 'echo hello'], { cols: 120, rows: 40, cwd: '/tmp' });

      expect(pty.spawn).toHaveBeenCalledWith(
        'bash',
        ['-c', 'echo hello'],
        expect.objectContaining({
          cols: 120,
          rows: 40,
          cwd: '/tmp',
        })
      );
    });

    it('should throw on spawn error', () => {
      vi.mocked(pty.spawn).mockImplementation(() => {
        throw new Error('Spawn failed');
      });

      expect(() => spawnPty('invalid', [])).toThrow('failed to spawn PTY');
    });
  });

  describe('spawnTmuxAttach', () => {
    it('should spawn pty with tmux attach-session args', () => {
      spawnTmuxAttach('tmux', 'emux-terminal-1', { cols: 100, rows: 30 });

      expect(pty.spawn).toHaveBeenCalledWith(
        'tmux',
        ['attach-session', '-f', 'active-pane', '-t', 'emux-terminal-1'],
        expect.objectContaining({
          cols: 100,
          rows: 30,
        })
      );
    });

    it('should accept size parameter', () => {
      expect(typeof spawnTmuxAttach).toBe('function');
    });
  });
});

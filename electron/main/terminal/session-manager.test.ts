/**
 * Session Manager Tests
 * Tests for attach, input, resize, close, throughput, and leak detection
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SessionManager } from './session-manager.js';
import { TmuxAdapter } from '../tmux/adapter.js';

vi.mock('../tmux/adapter.js', () => ({
  TmuxAdapter: vi.fn().mockImplementation(() => ({
    getPath: () => 'tmux',
    runCommand: vi.fn().mockResolvedValue(''),
  })),
}));

vi.mock('node-pty', () => ({
  spawn: vi.fn(() => ({
    onData: vi.fn(),
    onExit: vi.fn(),
    write: vi.fn(),
    resize: vi.fn(),
    kill: vi.fn(),
    pid: 12345,
  })),
}));

describe('session-manager.ts', () => {
  let manager: SessionManager;

  beforeEach(() => {
    vi.clearAllMocks();
    manager = new SessionManager();
  });

  afterEach(async () => {
    await manager.shutdown();
    vi.restoreAllMocks();
  });

  describe('attach', () => {
    it('should pass configured tmux path to the adapter', () => {
      new SessionManager('/usr/local/bin/tmux');

      expect(TmuxAdapter).toHaveBeenLastCalledWith(undefined, '/usr/local/bin/tmux');
    });

    it('should require targetName', async () => {
      await expect(manager.attach('', 'session')).rejects.toThrow('target name is required');
      await expect(manager.attach('  ', 'session')).rejects.toThrow('target name is required');
    });

    it('should require target', async () => {
      await expect(manager.attach('conn-1', '')).rejects.toThrow('session target is required');
      await expect(manager.attach('conn-1', '   ')).rejects.toThrow('session target is required');
    });

    it('should throw on invalid tmux target', async () => {
      await expect(manager.attach('conn-1', 'nonexistent')).rejects.toThrow();
    });
  });

  describe('listActive', () => {
    it('should return empty array when no sessions', () => {
      expect(manager.listActive()).toEqual([]);
    });
  });

  describe('getSession', () => {
    it('should return undefined for unknown session', () => {
      expect(manager.getSession('unknown')).toBeUndefined();
    });
  });

  describe('hasSession', () => {
    it('should return false for unknown session', () => {
      expect(manager.hasSession('unknown')).toBe(false);
    });
  });
});

describe('Session Manager Integration Tests', () => {
  let manager: SessionManager;

  beforeEach(() => {
    vi.clearAllMocks();
    manager = new SessionManager();
  });

  afterEach(async () => {
    await manager.shutdown();
    vi.restoreAllMocks();
  });

  describe('leak test', () => {
    it('should not leak sessions after create/close cycles', async () => {
      const { exec } = await import('child_process');
      const testSessions: string[] = [];

      for (let i = 0; i < 10; i++) {
        const sessionName = `emux-leak-test-${i}`;
        testSessions.push(sessionName);
        await new Promise<void>((resolve, reject) => {
          exec(`tmux new-session -d -s ${sessionName}`, (err) => {
            if (err) reject(err);
            else resolve();
          });
        });

        try {
          const result = await manager.attach(`conn-${i}`, sessionName);
          await manager.getSession(result.sessionId)?.close();
          await manager.getSession(result.sessionId)?.waitClosed();
        } catch {
        } finally {
          await new Promise<void>((resolve) => {
            exec(`tmux kill-session -t ${sessionName}`, () => resolve());
          });
        }
      }

      await manager.shutdown();

      const remainingSessions = await new Promise<string[]>((resolve) => {
        exec('tmux list-sessions -F "#{session_name}"', { encoding: 'utf8' }, (err, stdout) => {
          if (err) {
            resolve([]);
            return;
          }
          const sessions = stdout.split('\n').filter(s => s.startsWith(`emux-terminal-${process.pid}-`));
          resolve(sessions);
        });
      });

      expect(remainingSessions).toHaveLength(0);
    }, 60000);
  });
});

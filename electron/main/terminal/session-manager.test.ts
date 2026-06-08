/**
 * Session Manager Tests
 * Tests for attach, input, resize, close, throughput, and leak detection
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SessionManager } from './session-manager.js';
import { TmuxAdapter } from '../tmux/adapter.js';

const { mockRunCommand, mockTmuxAdapter } = vi.hoisted(() => {
  const runCommand = vi.fn().mockImplementation((args: string[]) => {
    if (args[0] === 'display-message') {
      return Promise.resolve('test-session\t@1\t%1');
    }
    return Promise.resolve('');
  });
  const tmuxAdapter = {
    getPath: () => 'tmux',
    runCommand,
  };
  return { mockRunCommand: runCommand, mockTmuxAdapter: tmuxAdapter };
});

vi.mock('../tmux/adapter.js', () => ({
  TmuxAdapter: vi.fn().mockImplementation(() => mockTmuxAdapter),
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

describe('Session Manager Cleanup Tests', () => {
  let manager: SessionManager;

  beforeEach(() => {
    vi.clearAllMocks();
    mockRunCommand.mockClear();
    manager = new SessionManager();
  });

  afterEach(async () => {
    await manager.shutdown();
    vi.restoreAllMocks();
  });

  describe('detach cleanup', () => {
    it('detach should remove session from sessions Map - TDD RED (needs working attach)', async () => {
      const { exec } = await import('child_process');
      const sessionName = 'emux-detach-test';
      await new Promise<void>((resolve, reject) => {
        exec(`tmux new-session -d -s ${sessionName}`, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });

      try {
        const result = await manager.attach('test-conn', sessionName);
        expect(manager.hasSession(result.sessionId)).toBe(true);

        await manager.detach(result.sessionId);

        expect(manager.hasSession(result.sessionId)).toBe(false);
      } finally {
        await new Promise<void>((resolve) => {
          exec(`tmux kill-session -t ${sessionName}`, () => resolve());
        });
      }
    })

    it('detach should remove outputEmitter listeners - TDD RED (needs working attach)', async () => {
      const { exec } = await import('child_process');
      const sessionName = 'emux-emitter-test';
      await new Promise<void>((resolve, reject) => {
        exec(`tmux new-session -d -s ${sessionName}`, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });

      try {
        const result = await manager.attach('test-conn', sessionName);
        const emitter = manager.getOutputEmitter(result.sessionId);

        expect(emitter).toBeDefined();
        if (emitter) {
          expect(emitter.listenerCount('message')).toBe(0);
        }

        await manager.detach(result.sessionId);

        const detachedEmitter = manager.getOutputEmitter(result.sessionId);
        expect(detachedEmitter).toBeUndefined();
      } finally {
        await new Promise<void>((resolve) => {
          exec(`tmux kill-session -t ${sessionName}`, () => resolve());
        });
      }
    })
  })

  describe('shutdown cleanup', () => {
    it('shutdown should clear all sessions from Map - TDD RED (needs working attach)', async () => {
      const { exec } = await import('child_process');
      const session1 = 'emux-shutdown-test-1';
      const session2 = 'emux-shutdown-test-2';

      for (const s of [session1, session2]) {
        await new Promise<void>((resolve, reject) => {
          exec(`tmux new-session -d -s ${s}`, (err) => {
            if (err) reject(err);
            else resolve();
          });
        });
      }

      try {
        const result1 = await manager.attach('conn-1', session1);
        const result2 = await manager.attach('conn-2', session2);

        expect(manager.hasSession(result1.sessionId)).toBe(true);
        expect(manager.hasSession(result2.sessionId)).toBe(true);

        await manager.shutdown();

        expect(manager.listActive()).toEqual([]);
        expect(manager.hasSession(result1.sessionId)).toBe(false);
        expect(manager.hasSession(result2.sessionId)).toBe(false);
      } finally {
        for (const s of [session1, session2]) {
          await new Promise<void>((resolve) => {
            exec(`tmux kill-session -t ${s}`, () => resolve());
          });
        }
      }
    })

    it('shutdown should remove all outputEmitter listeners - TDD RED (needs working attach)', async () => {
      const { exec } = await import('child_process');
      const session1 = 'emux-listener-test-1';
      const session2 = 'emux-listener-test-2';

      for (const s of [session1, session2]) {
        await new Promise<void>((resolve, reject) => {
          exec(`tmux new-session -d -s ${s}`, (err) => {
            if (err) reject(err);
            else resolve();
          });
        });
      }

      try {
        const result1 = await manager.attach('conn-1', session1);
        const result2 = await manager.attach('conn-2', session2);

        const emitter1 = manager.getOutputEmitter(result1.sessionId);
        const emitter2 = manager.getOutputEmitter(result2.sessionId);

        await manager.shutdown();

        const sessionsAfterShutdown = (manager as any).sessions;
        for (const [_, activeSession] of sessionsAfterShutdown) {
          expect(activeSession.outputEmitter.listenerCount('message')).toBe(0);
        }
      } finally {
        for (const s of [session1, session2]) {
          await new Promise<void>((resolve) => {
            exec(`tmux kill-session -t ${s}`, () => resolve());
          });
        }
      }
    })

    it('shutdown should clear pendingMessages - TDD RED (needs working attach)', async () => {
      const { exec } = await import('child_process');
      const sessionName = 'emux-pending-test';
      await new Promise<void>((resolve, reject) => {
        exec(`tmux new-session -d -s ${sessionName}`, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });

      try {
        const result = await manager.attach('conn-1', sessionName);

        const sessionsMap = (manager as any).sessions;
        const activeSession = sessionsMap.get(result.sessionId);
        expect(activeSession).toBeDefined();

        activeSession.pendingMessages.push({ type: 'output', data: 'test' });
        expect(activeSession.pendingMessages.length).toBeGreaterThan(0);

        await manager.shutdown();

        const sessionsAfterShutdown = (manager as any).sessions;
        let hasPendingMessages = false;
        for (const [_, active] of sessionsAfterShutdown) {
          if (active.pendingMessages && active.pendingMessages.length > 0) {
            hasPendingMessages = true;
          }
        }
        expect(hasPendingMessages).toBe(false);
      } finally {
        await new Promise<void>((resolve) => {
          exec(`tmux kill-session -t ${sessionName}`, () => resolve());
        });
      }
    })
  })

  describe('app close preserves user tmux sessions', () => {
    it('shutdown should not affect user tmux sessions outside emux - TDD RED (unit test only)', async () => {
      const { exec } = await import('child_process');
      const userSessionName = 'emux-user-preserve-test';

      await new Promise<void>((resolve, reject) => {
        exec(`tmux new-session -d -s ${userSessionName}`, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });

      try {
        const beforeSessions = await new Promise<string[]>((resolve) => {
          exec('tmux list-sessions -F "#{session_name}"', { encoding: 'utf8' }, (err, stdout) => {
            if (err) {
              resolve([]);
            } else {
              resolve(stdout.split('\n').filter(s => s === userSessionName));
            }
          });
        });

        expect(beforeSessions).toContain(userSessionName);

        await manager.shutdown();

        const afterSessions = await new Promise<string[]>((resolve) => {
          exec('tmux list-sessions -F "#{session_name}"', { encoding: 'utf8' }, (err, stdout) => {
            if (err) {
              resolve([]);
            } else {
              resolve(stdout.split('\n').filter(s => s === userSessionName));
            }
          });
        });

        expect(afterSessions).toContain(userSessionName);
      } finally {
        await new Promise<void>((resolve) => {
          exec(`tmux kill-session -t ${userSessionName}`, () => resolve());
        });
      }
    })
  })
})

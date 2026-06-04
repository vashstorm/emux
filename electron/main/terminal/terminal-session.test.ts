/**
 * Terminal Session Tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TerminalSession, type SessionInfo } from './terminal-session.js';
import type { TerminalServerMessage } from '../../shared/ipc.js';

class MockPtyInstance {
  pid = 12345;
  onDataCallback?: (data: string) => void;
  onExitCallback?: (exitData: { exitCode: number; signal?: string }) => void;
  writeData: string[] = [];
  resized: { cols: number; rows: number }[] = [];
  killed = false;

  onData(cb: (data: string) => void) {
    this.onDataCallback = cb;
  }
  onExit(cb: (exitData: { exitCode: number; signal?: string }) => void) {
    this.onExitCallback = cb;
  }
  write(data: string) {
    this.writeData.push(data);
  }
  resize(cols: number, rows: number) {
    this.resized.push({ cols, rows });
  }
  kill() {
    this.killed = true;
  }
}

describe('terminal-session.ts', () => {
  let mockPty: MockPtyInstance;
  let messages: TerminalServerMessage[];
  let session: TerminalSession;

  beforeEach(() => {
    mockPty = new MockPtyInstance();
    messages = [];

    const ptyInstance = {
      process: { pid: mockPty.pid },
      onData: (cb: (data: string) => void) => mockPty.onDataCallback = cb,
      onExit: (cb: (exitData: { exitCode: number; signal?: string }) => void) => mockPty.onExitCallback = cb,
      write: (data: string) => mockPty.write(data),
      resize: (cols: number, rows: number) => mockPty.resize(cols, rows),
      kill: () => mockPty.killed = true,
    };

    session = new TerminalSession(
      'test#1',
      'test-target',
      'test-session',
      'temp-test-session',
      ptyInstance as any,
      (msg) => messages.push(msg)
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('constructor', () => {
    it('should initialize with correct properties', () => {
      expect(session.getId()).toBe('test#1');
      expect(session.getTargetName()).toBe('test-target');
      expect(session.getTarget()).toBe('test-session');
      expect(session.getPid()).toBe(12345);
    });
  });

  describe('write', () => {
    it('should write data to pty', () => {
      session.write('hello\n');
      expect(mockPty.writeData).toEqual(['hello\n']);
    });

    it('should throw if session is closed', async () => {
      await session.close();
      expect(() => session.write('test')).toThrow('Session is closed');
    });
  });

  describe('resize', () => {
    it('should resize pty with normalized size', () => {
      session.resize({ cols: 80, rows: 24 });
      expect(mockPty.resized).toEqual([{ cols: 80, rows: 24 }]);
    });

    it('should throw if session is closed', async () => {
      await session.close();
      expect(() => session.resize({ cols: 80, rows: 24 })).toThrow('Session is closed');
    });
  });

  describe('close', () => {
    it('should kill pty and send close message', async () => {
      await session.close();
      expect(mockPty.killed).toBe(true);
      expect(messages).toContainEqual({ type: 'close' });
    });

    it('should be idempotent', async () => {
      await session.close();
      await session.close();
      expect(mockPty.killed).toBe(true);
    });
  });

  describe('onData handler', () => {
    it('should emit output message when data received', () => {
      mockPty.onDataCallback?.('hello world');
      expect(messages).toContainEqual({ type: 'output', data: 'hello world' });
    });

    it('should not emit after close', async () => {
      await session.close();
      mockPty.onDataCallback?.('should not appear');
      const outputMessages = messages.filter(m => m.type === 'output');
      expect(outputMessages).toHaveLength(0);
    });
  });

  describe('onExit handler', () => {
    it('should emit close on normal exit', () => {
      mockPty.onExitCallback?.({ exitCode: 0 });
      expect(messages).toContainEqual({ type: 'close' });
    });

    it('should emit error on non-zero exit', () => {
      mockPty.onExitCallback?.({ exitCode: 1 });
      expect(messages).toContainEqual({
        type: 'error',
        error: { code: 'terminal_closed', message: expect.stringContaining('exit code 1') }
      });
    });

    it('should emit error on signal', () => {
      mockPty.onExitCallback?.({ exitCode: -1, signal: 'SIGTERM' });
      expect(messages).toContainEqual({
        type: 'error',
        error: { code: 'terminal_closed', message: expect.stringContaining('SIGTERM') }
      });
    });
  });

  describe('info', () => {
    it('should return session info', () => {
      const info = session.info();
      expect(info).toEqual({
        id: 'test#1',
        targetName: 'test-target',
        target: 'test-session',
      });
    });
  });
});
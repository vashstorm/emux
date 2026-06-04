/**
 * Terminal Target Builder Tests
 */

import { describe, it, expect } from 'vitest';
import {
  buildTarget,
  buildTargetFromParams,
  normalizeWindowSize,
  parseAttachTarget,
  nextTerminalGroupName,
  DEFAULT_COLS,
  DEFAULT_ROWS,
  CHANNEL_CAPACITY,
  TERMINAL_CLOSE_GRACE_MS,
  TMUX_CLIENT_FLAGS,
  INTERNAL_PREFIX,
} from './target.js';

describe('target.ts', () => {
  describe('buildTarget', () => {
    it('should build session-only target', () => {
      expect(buildTarget('mysession')).toBe('mysession');
      expect(buildTarget('  mysession  ')).toBe('mysession');
    });

    it('should build session:window target', () => {
      expect(buildTarget('mysession', '1')).toBe('mysession:1');
      expect(buildTarget('mysession', 'main')).toBe('mysession:main');
    });

    it('should use window as-is if it starts with @', () => {
      expect(buildTarget('mysession', '@1')).toBe('@1');
    });

    it('should use window as-is if it contains :', () => {
      expect(buildTarget('mysession', 'session:window')).toBe('session:window');
    });

    it('should build session.window.pane target', () => {
      expect(buildTarget('mysession', undefined, '%1')).toBe('mysession.%1');
      expect(buildTarget('mysession', '1', '%1')).toBe('mysession:1.%1');
      expect(buildTarget('mysession', '@1', '%1')).toBe('mysession:@1.%1');
    });

    it('should use pane as-is if it starts with %', () => {
      expect(buildTarget('mysession', '1', '%2')).toBe('mysession:1.%2');
    });

    it('should use pane as-is if it contains : or .', () => {
      expect(buildTarget('mysession', '1', 'pane:1')).toBe('mysession:1.pane:1');
      expect(buildTarget('mysession', '1', 'pane.1')).toBe('mysession:1.pane.1');
    });

    it('should throw on empty session', () => {
      expect(() => buildTarget('')).toThrow();
      expect(() => buildTarget('   ')).toThrow();
    });

    it('should throw on empty window when provided', () => {
      expect(() => buildTarget('mysession', '  ')).toThrow();
    });

    it('should throw on empty pane when provided', () => {
      expect(() => buildTarget('mysession', undefined, '  ')).toThrow();
    });
  });

  describe('parseAttachTarget', () => {
    it('should unwrap renderer target prefixes', () => {
      expect(parseAttachTarget('session:dev')).toBe('dev');
      expect(parseAttachTarget('window:@1')).toBe('@1');
      expect(parseAttachTarget('pane:%2')).toBe('%2');
    });

    it('should preserve raw tmux targets', () => {
      expect(parseAttachTarget('dev:1.%2')).toBe('dev:1.%2');
    });

    it('should reject empty prefixed targets', () => {
      expect(() => parseAttachTarget('pane:')).toThrow('pane target is required');
    });
  });

  describe('buildTargetFromParams', () => {
    it('should build target from params object', () => {
      expect(buildTargetFromParams({ session: 'test' })).toBe('test');
      expect(buildTargetFromParams({ session: 'test', window: '1' })).toBe('test:1');
      expect(buildTargetFromParams({ session: 'test', window: '1', pane: '%2' })).toBe('test:1.%2');
    });
  });

  describe('normalizeWindowSize', () => {
    it('should return default cols/rows for zero values', () => {
      expect(normalizeWindowSize({ cols: 0, rows: 0 })).toEqual({ cols: DEFAULT_COLS, rows: DEFAULT_ROWS });
      expect(normalizeWindowSize({ cols: 0, rows: 24 })).toEqual({ cols: DEFAULT_COLS, rows: 24 });
      expect(normalizeWindowSize({ cols: 80, rows: 0 })).toEqual({ cols: 80, rows: DEFAULT_ROWS });
    });

    it('should return same values for positive dimensions', () => {
      expect(normalizeWindowSize({ cols: 120, rows: 40 })).toEqual({ cols: 120, rows: 40 });
    });

    it('should return default cols for negative cols', () => {
      expect(normalizeWindowSize({ cols: -1, rows: 24 })).toEqual({ cols: DEFAULT_COLS, rows: 24 });
    });

    it('should return default rows for negative rows', () => {
      expect(normalizeWindowSize({ cols: 80, rows: -1 })).toEqual({ cols: 80, rows: DEFAULT_ROWS });
    });
  });

  describe('nextTerminalGroupName', () => {
    it('should generate unique names with prefix and pid', () => {
      const name1 = nextTerminalGroupName();
      const name2 = nextTerminalGroupName();

      expect(name1.startsWith(INTERNAL_PREFIX)).toBe(true);
      expect(name2.startsWith(INTERNAL_PREFIX)).toBe(true);
      expect(name1).not.toBe(name2);
      expect(name1).toContain(String(process.pid));
    });
  });

  describe('constants', () => {
    it('should have correct default values', () => {
      expect(DEFAULT_COLS).toBe(80);
      expect(DEFAULT_ROWS).toBe(24);
      expect(CHANNEL_CAPACITY).toBe(1024);
      expect(TERMINAL_CLOSE_GRACE_MS).toBe(200);
      expect(TMUX_CLIENT_FLAGS).toBe('active-pane');
      expect(INTERNAL_PREFIX).toBe('emux-terminal-');
    });
  });
});

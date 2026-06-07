import { describe, it, expect, vi, beforeEach } from "vitest";
import { voiceAuditLogger } from "./audit.js";
import log from "electron-log/main";
import * as fs from "fs";

vi.mock("electron-log/main", () => ({
  default: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock("fs", () => ({
  existsSync: vi.fn().mockReturnValue(false),
  mkdirSync: vi.fn(),
  writeFileSync: vi.fn(),
  appendFileSync: vi.fn(),
  statSync: vi.fn(),
  openSync: vi.fn(),
  closeSync: vi.fn(),
  fsyncSync: vi.fn(),
}));

describe("audit.ts", () => {
  describe("VoiceAuditLogger", () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it("should export voiceAuditLogger instance", () => {
      expect(voiceAuditLogger).toBeDefined();
    });

    it("should have configure method", () => {
      expect(typeof voiceAuditLogger.configure).toBe("function");
    });

    it("should have log method", () => {
      expect(typeof voiceAuditLogger.log).toBe("function");
    });

    it("should have session start logging method", () => {
      expect(typeof voiceAuditLogger.logSessionStart).toBe("function");
    });

    it("should have session stop logging method", () => {
      expect(typeof voiceAuditLogger.logSessionStop).toBe("function");
    });

    it("should have session error logging method", () => {
      expect(typeof voiceAuditLogger.logSessionError).toBe("function");
    });

    it("should have audio sent logging method", () => {
      expect(typeof voiceAuditLogger.logAudioSent).toBe("function");
    });

    it("should have command executed logging method", () => {
      expect(typeof voiceAuditLogger.logCommandExecuted).toBe("function");
    });

    it("should have policy rejected logging method", () => {
      expect(typeof voiceAuditLogger.logPolicyRejected).toBe("function");
    });

    it("should have api error logging method", () => {
      expect(typeof voiceAuditLogger.logApiError).toBe("function");
    });

    it("should log session start to log.info and to file if enabled", () => {
      voiceAuditLogger.configure("/mock/path/audit.log", true);
      voiceAuditLogger.logSessionStart("session-1", "conv-1", "model-1");

      expect(log.info).toHaveBeenCalled();
      expect(fs.appendFileSync).toHaveBeenCalled();
    });

    it("should NOT log audio_sent to log.info but should log to file if enabled", () => {
      voiceAuditLogger.configure("/mock/path/audit.log", true);
      voiceAuditLogger.logAudioSent("session-1", "conv-1", 100);

      expect(log.info).not.toHaveBeenCalled();
      expect(fs.appendFileSync).toHaveBeenCalled();
    });
  });
});
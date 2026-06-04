import { describe, it, expect, vi, beforeEach } from "vitest";
import { voiceAuditLogger } from "./audit.js";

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
  });
});
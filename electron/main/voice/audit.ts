/**
 * Voice Session Audit Logging
 * Logs voice session events for security and debugging
 */

import log from "electron-log/main";
import * as fs from "fs";
import * as path from "path";

export type AuditEventType =
  | "session_start"
  | "session_stop"
  | "session_error"
  | "audio_sent"
  | "command_executed"
  | "policy_rejected"
  | "api_error";

export interface AuditEvent {
  timestamp?: string;
  type: AuditEventType;
  sessionId?: string;
  conversationId?: string;
  userId?: string;
  action?: string;
  details?: string;
  error?: string;
}

class VoiceAuditLogger {
  private auditLogPath: string | null = null;
  private enabled = false;

  configure(auditLogPath: string | null, enabled = true): void {
    this.auditLogPath = auditLogPath;
    this.enabled = enabled;

    if (enabled && this.auditLogPath) {
      const dir = path.dirname(this.auditLogPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
  }

  log(event: AuditEvent): void {
    const timestamp = new Date().toISOString();
    const fullEvent: AuditEvent = { ...event, timestamp };

    if (event.type !== "audio_sent") {
      log.info(`[VOICE_AUDIT] ${event.type}: ${JSON.stringify(fullEvent)}`);
    }

    if (this.enabled && this.auditLogPath) {
      try {
        const line = JSON.stringify(fullEvent) + "\n";
        fs.appendFileSync(this.auditLogPath, line, { encoding: "utf-8" });
      } catch (err) {
        log.error(`[VOICE_AUDIT] Failed to write audit log: ${err}`);
      }
    }
  }

  logSessionStart(sessionId: string, conversationId: string, model: string): void {
    this.log({
      type: "session_start",
      sessionId,
      conversationId,
      details: `Model: ${model}`,
    });
  }

  logSessionStop(sessionId: string, conversationId: string, durationMs: number): void {
    this.log({
      type: "session_stop",
      sessionId,
      conversationId,
      details: `Duration: ${durationMs}ms`,
    });
  }

  logSessionError(sessionId: string, conversationId: string, error: string): void {
    this.log({
      type: "session_error",
      sessionId,
      conversationId,
      error,
    });
  }

  logAudioSent(sessionId: string, conversationId: string, chunkSize: number): void {
    this.log({
      type: "audio_sent",
      sessionId,
      conversationId,
      details: `Chunk size: ${chunkSize} bytes`,
    });
  }

  logCommandExecuted(
    sessionId: string,
    conversationId: string,
    command: string,
    result: string
  ): void {
    this.log({
      type: "command_executed",
      sessionId,
      conversationId,
      action: command,
      details: result,
    });
  }

  logPolicyRejected(
    sessionId: string | undefined,
    operation: string,
    reason: string
  ): void {
    this.log({
      type: "policy_rejected",
      sessionId,
      action: operation,
      details: reason,
    });
  }

  logApiError(sessionId: string | undefined, conversationId: string, error: string): void {
    this.log({
      type: "api_error",
      sessionId,
      conversationId,
      error,
    });
  }
}

export const voiceAuditLogger = new VoiceAuditLogger();
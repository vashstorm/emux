import type { DatabaseConnection } from "./db.js";
import { nowUtc, randomHex } from "./utils.js";

export interface AiLogEntry {
  id: string;
  conversation_id: string;
  event_kind: string;
  model: string;
  status: string;
  prompt_text: string | null;
  tool_name: string | null;
  tool_call_id: string | null;
  tool_arguments_json: string | null;
  tool_result_json: string | null;
  metrics_json: string;
  duration_ms: number | null;
  raw_event_json: string;
  error_message: string | null;
  created_at: string;
}

export interface NewAiLogEntry {
  id?: string;
  conversation_id: string;
  event_kind: string;
  model: string;
  status: string;
  prompt_text?: string;
  tool_name?: string;
  tool_call_id?: string;
  tool_arguments_json?: string;
  tool_result_json?: string;
  metrics_json?: string;
  duration_ms?: number;
  raw_event_json?: string;
  error_message?: string;
  created_at?: string;
}

export interface AiLogListResponse {
  data: AiLogEntry[];
  next_cursor: string | null;
}

export class AiLogRepository {
  constructor(private conn: DatabaseConnection) {}

  insert(entry: NewAiLogEntry): void {
    const id = entry.id || randomHex(16);
    const createdAt = entry.created_at || nowUtc();

    const stmt = this.conn.db.prepare(`
      INSERT INTO ai_logs (id, conversation_id, event_kind, model, status, prompt_text, tool_name, tool_call_id, tool_arguments_json, tool_result_json, metrics_json, duration_ms, raw_event_json, error_message, created_at) 
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      id,
      entry.conversation_id,
      entry.event_kind,
      entry.model,
      entry.status,
      entry.prompt_text || null,
      entry.tool_name || null,
      entry.tool_call_id || null,
      entry.tool_arguments_json || null,
      entry.tool_result_json || null,
      entry.metrics_json || "{}",
      entry.duration_ms || null,
      entry.raw_event_json || "{}",
      entry.error_message || null,
      createdAt
    );
  }

  list(limit: number, before?: string | null): AiLogListResponse {
    const clampedLimit = Math.min(Math.max(limit, 1), 200);
    let rows: AiLogEntry[];

    if (before) {
      const stmt = this.conn.db.prepare(`
        SELECT id, conversation_id, event_kind, model, status, prompt_text, tool_name, tool_call_id, tool_arguments_json, tool_result_json, metrics_json, duration_ms, raw_event_json, error_message, created_at 
        FROM ai_logs 
        WHERE created_at < ? 
        ORDER BY created_at DESC, id DESC
        LIMIT ?
      `);
      rows = stmt.all(before, clampedLimit) as AiLogEntry[];
    } else {
      const stmt = this.conn.db.prepare(`
        SELECT id, conversation_id, event_kind, model, status, prompt_text, tool_name, tool_call_id, tool_arguments_json, tool_result_json, metrics_json, duration_ms, raw_event_json, error_message, created_at 
        FROM ai_logs 
        ORDER BY created_at DESC, id DESC
        LIMIT ?
      `);
      rows = stmt.all(clampedLimit) as AiLogEntry[];
    }

    const nextCursor = rows.length === clampedLimit ? rows[rows.length - 1]?.created_at || null : null;

    return {
      data: rows,
      next_cursor: nextCursor,
    };
  }

  clear(): void {
    const stmt = this.conn.db.prepare("DELETE FROM ai_logs");
    stmt.run();
  }

  updateToolCallStatus(
    conversationId: string,
    toolCallId: string,
    status: string,
    durationMs: number | null,
    toolResultJson: string | null,
    errorMessage: string | null
  ): void {
    const stmt = this.conn.db.prepare(`
      UPDATE ai_logs 
      SET status = ?, duration_ms = ?, tool_result_json = ?, error_message = ? 
      WHERE conversation_id = ? AND tool_call_id = ? AND event_kind = 'tool_call'
    `);
    stmt.run(status, durationMs, toolResultJson, errorMessage, conversationId, toolCallId);
  }

  deleteExpired(cutoff: string): number {
    const stmt = this.conn.db.prepare("DELETE FROM ai_logs WHERE created_at < ?");
    const result = stmt.run(cutoff);
    return result.changes;
  }
}
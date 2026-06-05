import type { DatabaseConnection } from "./db.js";
import { randomHex, nowUtc } from "./utils.js";

export interface AiUsageEvent {
  id: string;
  project_id: string | null;
  provider: string;
  model: string;
  target_name: string;
  session_name: string;
  status: string;
  duration_ms: number;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  total_tokens: number | null;
  estimated_cost: number | null;
  error_message: string | null;
  window_number: number | null;
  response_json: string | null;
  created_at: string;
}

export interface NewAiUsageEvent {
  project_id?: string;
  provider?: string;
  model?: string;
  target_name?: string;
  session_name?: string;
  status?: string;
  duration_ms?: number;
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  estimated_cost?: number;
  error_message?: string;
  window_number?: number;
  response_json?: string;
  created_at?: string;
}

export interface AiUsageSummary {
  total_events: number;
  total_success: number;
  total_error: number;
  total_duration_ms: number;
  total_prompt_tokens: number;
  total_completion_tokens: number;
  total_tokens: number;
  total_estimated_cost: number;
}

export class AiUsageRepository {
  constructor(private conn: DatabaseConnection) {}

  insert(event: NewAiUsageEvent): AiUsageEvent {
    const id = randomHex(16);
    const now = event.created_at || nowUtc();

    const stmt = this.conn.db.prepare(`
      INSERT INTO ai_usage_events (id, project_id, provider, model, target_name, session_name, status, duration_ms, prompt_tokens, completion_tokens, total_tokens, estimated_cost, error_message, window_number, response_json, created_at) 
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      id,
      event.project_id || null,
      event.provider || "",
      event.model || "",
      event.target_name || "",
      event.session_name || "",
      event.status || "success",
      event.duration_ms || 0,
      event.prompt_tokens || null,
      event.completion_tokens || null,
      event.total_tokens || null,
      event.estimated_cost || null,
      event.error_message || null,
      event.window_number || null,
      event.response_json || null,
      now
    );

    return this.getById(id)!;
  }

  getById(id: string): AiUsageEvent | undefined {
    const stmt = this.conn.db.prepare(`
      SELECT id, project_id, provider, model, target_name, session_name, status, duration_ms, prompt_tokens, completion_tokens, total_tokens, estimated_cost, error_message, window_number, response_json, created_at 
      FROM ai_usage_events 
      WHERE id = ?
    `);
    return stmt.get(id) as AiUsageEvent | undefined;
  }

  list(limit: number, projectId?: string | null, status?: string | null): AiUsageEvent[] {
    const clampedLimit = Math.min(Math.max(limit, 1), 200);

    let sql = "";
    let params: (string | number)[] = [];

    if (projectId && status) {
      sql = `
        SELECT id, project_id, provider, model, target_name, session_name, status, duration_ms, prompt_tokens, completion_tokens, total_tokens, estimated_cost, error_message, window_number, response_json, created_at 
        FROM ai_usage_events 
        WHERE project_id = ? AND status = ? 
        ORDER BY created_at DESC 
        LIMIT ?
      `;
      params = [projectId, status, clampedLimit];
    } else if (projectId) {
      sql = `
        SELECT id, project_id, provider, model, target_name, session_name, status, duration_ms, prompt_tokens, completion_tokens, total_tokens, estimated_cost, error_message, window_number, response_json, created_at 
        FROM ai_usage_events 
        WHERE project_id = ? 
        ORDER BY created_at DESC 
        LIMIT ?
      `;
      params = [projectId, clampedLimit];
    } else if (status) {
      sql = `
        SELECT id, project_id, provider, model, target_name, session_name, status, duration_ms, prompt_tokens, completion_tokens, total_tokens, estimated_cost, error_message, window_number, response_json, created_at 
        FROM ai_usage_events 
        WHERE status = ? 
        ORDER BY created_at DESC 
        LIMIT ?
      `;
      params = [status, clampedLimit];
    } else {
      sql = `
        SELECT id, project_id, provider, model, target_name, session_name, status, duration_ms, prompt_tokens, completion_tokens, total_tokens, estimated_cost, error_message, window_number, response_json, created_at 
        FROM ai_usage_events 
        ORDER BY created_at DESC 
        LIMIT ?
      `;
      params = [clampedLimit];
    }

    const stmt = this.conn.db.prepare(sql);
    return stmt.all(...params) as AiUsageEvent[];
  }

  listWindowAnalysisEvents(
    targetName: string,
    sessionName: string,
    after?: string | null,
    limit = 200
  ): AiUsageEvent[] {
    const clampedLimit = Math.min(Math.max(limit, 1), 200);
    const params: (string | number)[] = [targetName, sessionName];
    let sql = `
      SELECT id, project_id, provider, model, target_name, session_name, status, duration_ms, prompt_tokens, completion_tokens, total_tokens, estimated_cost, error_message, window_number, response_json, created_at
      FROM ai_usage_events
      WHERE target_name = ?
        AND session_name = ?
        AND window_number IS NOT NULL
    `;

    if (after) {
      sql += " AND created_at >= ?";
      params.push(after);
    }

    sql += " ORDER BY created_at DESC LIMIT ?";
    params.push(clampedLimit);

    const stmt = this.conn.db.prepare(sql);
    return stmt.all(...params) as AiUsageEvent[];
  }

  summary(projectId?: string | null): AiUsageSummary {
    let sql = "";
    let params: string[] = [];

    if (projectId) {
      sql = `
        SELECT 
          COUNT(*) as total_events,
          SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) as total_success,
          SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) as total_error,
          SUM(duration_ms) as total_duration_ms,
          COALESCE(SUM(prompt_tokens), 0) as total_prompt_tokens,
          COALESCE(SUM(completion_tokens), 0) as total_completion_tokens,
          COALESCE(SUM(total_tokens), 0) as total_tokens,
          COALESCE(SUM(estimated_cost), 0.0) as total_estimated_cost
        FROM ai_usage_events
        WHERE project_id = ?
      `;
      params = [projectId];
    } else {
      sql = `
        SELECT 
          COUNT(*) as total_events,
          SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) as total_success,
          SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) as total_error,
          SUM(duration_ms) as total_duration_ms,
          COALESCE(SUM(prompt_tokens), 0) as total_prompt_tokens,
          COALESCE(SUM(completion_tokens), 0) as total_completion_tokens,
          COALESCE(SUM(total_tokens), 0) as total_tokens,
          COALESCE(SUM(estimated_cost), 0.0) as total_estimated_cost
        FROM ai_usage_events
      `;
    }

    const stmt = this.conn.db.prepare(sql);
    const result = params.length > 0 ? stmt.get(...params) : stmt.get();
    return result as AiUsageSummary;
  }

  deleteExpired(cutoff: string): number {
    const stmt = this.conn.db.prepare("DELETE FROM ai_usage_events WHERE created_at < ?");
    const result = stmt.run(cutoff);
    return result.changes;
  }

  deleteStaleWindowEvents(projectId?: string | null): number {
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();

    let stmt;
    let result: { changes: number };

    if (projectId) {
      stmt = this.conn.db.prepare("DELETE FROM ai_usage_events WHERE project_id = ? AND created_at < ?");
      result = stmt.run(projectId, fiveMinutesAgo);
    } else {
      stmt = this.conn.db.prepare("DELETE FROM ai_usage_events WHERE created_at < ?");
      result = stmt.run(fiveMinutesAgo);
    }

    return result.changes;
  }
}

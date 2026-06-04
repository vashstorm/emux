import type { DatabaseConnection } from "./db.js";

const BASE_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL UNIQUE,
    path TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_usage_events (
    id TEXT PRIMARY KEY NOT NULL,
    project_id TEXT,
    provider TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT '',
    target_name TEXT NOT NULL DEFAULT '',
    session_name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'success',
    duration_ms INTEGER NOT NULL DEFAULT 0,
    prompt_tokens INTEGER,
    completion_tokens INTEGER,
    total_tokens INTEGER,
    estimated_cost REAL,
    error_message TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_events_created_at ON ai_usage_events(created_at);
CREATE INDEX IF NOT EXISTS idx_ai_usage_events_project_created ON ai_usage_events(project_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_usage_events_status_created ON ai_usage_events(status, created_at);

CREATE TABLE IF NOT EXISTS voice_conversation_messages (
    id TEXT PRIMARY KEY NOT NULL,
    conversation_id TEXT NOT NULL,
    role TEXT NOT NULL,
    kind TEXT NOT NULL,
    text TEXT NOT NULL,
    event_json TEXT,
    target_name TEXT,
    session_name TEXT,
    window_name TEXT,
    pane_index INTEGER,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_voice_history_conv_created ON voice_conversation_messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_voice_history_created ON voice_conversation_messages(created_at);

CREATE TABLE IF NOT EXISTS ai_logs (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    event_kind TEXT NOT NULL,
    model TEXT NOT NULL,
    status TEXT NOT NULL,
    prompt_text TEXT,
    tool_name TEXT,
    tool_call_id TEXT,
    tool_arguments_json TEXT,
    tool_result_json TEXT,
    metrics_json TEXT NOT NULL DEFAULT '{}',
    duration_ms INTEGER,
    raw_event_json TEXT NOT NULL DEFAULT '{}',
    error_message TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_logs_created_at ON ai_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_logs_conversation_created ON ai_logs(conversation_id, created_at DESC);
`;

export function runMigrations(conn: DatabaseConnection): void {
  conn.db.transaction(() => {
    conn.db.exec(BASE_SCHEMA_SQL);
    runAdditiveMigrations(conn);
  })();
}

function runAdditiveMigrations(conn: DatabaseConnection): void {
  const aiUsageColumns = getTableColumns(conn, "ai_usage_events");
  if (!aiUsageColumns.includes("window_number")) {
    conn.db.exec("ALTER TABLE ai_usage_events ADD COLUMN window_number INTEGER");
  }
  if (!aiUsageColumns.includes("response_json")) {
    conn.db.exec("ALTER TABLE ai_usage_events ADD COLUMN response_json TEXT");
  }

  const projectsColumns = getTableColumns(conn, "projects");
  if (!projectsColumns.includes("session_name")) {
    conn.db.exec("ALTER TABLE projects ADD COLUMN session_name TEXT NOT NULL DEFAULT ''");
  }
  if (!projectsColumns.includes("status")) {
    conn.db.exec("ALTER TABLE projects ADD COLUMN status TEXT NOT NULL DEFAULT 'stopped'");
  }
  if (!projectsColumns.includes("workdir")) {
    conn.db.exec("ALTER TABLE projects ADD COLUMN workdir TEXT NOT NULL DEFAULT ''");
  }
  if (!projectsColumns.includes("layout_json")) {
    conn.db.exec("ALTER TABLE projects ADD COLUMN layout_json TEXT NOT NULL DEFAULT '{\"schemaVersion\":1,\"windows\":[]}'");
  }
  if (!projectsColumns.includes("details_json")) {
    conn.db.exec("ALTER TABLE projects ADD COLUMN details_json TEXT NOT NULL DEFAULT '{}'");
  }
  if (!projectsColumns.includes("progress_json")) {
    conn.db.exec("ALTER TABLE projects ADD COLUMN progress_json TEXT NOT NULL DEFAULT '{}'");
  }
  if (!projectsColumns.includes("ai_html")) {
    conn.db.exec("ALTER TABLE projects ADD COLUMN ai_html TEXT NOT NULL DEFAULT ''");
  }
  if (!projectsColumns.includes("ai_status")) {
    conn.db.exec("ALTER TABLE projects ADD COLUMN ai_status TEXT NOT NULL DEFAULT 'idle'");
  }
  if (!projectsColumns.includes("ai_error")) {
    conn.db.exec("ALTER TABLE projects ADD COLUMN ai_error TEXT NOT NULL DEFAULT ''");
  }
  if (!projectsColumns.includes("last_synced_at")) {
    conn.db.exec("ALTER TABLE projects ADD COLUMN last_synced_at TEXT");
  }
  if (!projectsColumns.includes("schema_version")) {
    conn.db.exec("ALTER TABLE projects ADD COLUMN schema_version INTEGER NOT NULL DEFAULT 1");
  }
}

const ALLOWED_TABLE_NAMES = new Set(['ai_usage_events', 'projects', 'voice_conversation_messages', 'ai_logs']);

function getTableColumns(conn: DatabaseConnection, tableName: string): string[] {
  if (!ALLOWED_TABLE_NAMES.has(tableName)) {
    throw new Error(`Invalid table name: ${tableName}`);
  }

  const stmt = conn.db.prepare(`SELECT name FROM pragma_table_info('${tableName}')`);
  const rows = stmt.all() as { name: string }[];
  return rows.map((row) => row.name);
}

export function getSchema(conn: DatabaseConnection): string {
  const stmt = conn.db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name IN ('projects', 'ai_usage_events', 'voice_conversation_messages', 'ai_logs') ORDER BY name");
  const rows = stmt.all() as { sql: string }[];
  return rows.map((row) => row.sql).join("\n");
}

export function getAllIndexes(conn: DatabaseConnection): string[] {
  const stmt = conn.db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'idx_%' ORDER BY name");
  const rows = stmt.all() as { name: string }[];
  return rows.map((row) => row.name);
}
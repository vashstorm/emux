import { describe, test, expect, beforeEach, afterEach } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { openDatabase, closeDatabase, type DatabaseConnection } from "./db.js";
import { runMigrations, getSchema, getAllIndexes } from "./migrations.js";
import { ProjectRepository } from "./projects.js";
import { AiUsageRepository } from "./ai-usage.js";
import { AiLogRepository, type NewAiLogEntry } from "./ai-logs.js";
import { OmniHistoryRepository, type OmniConversationMessage } from "./voice-history.js";
import { runCleanupOnce, cutoff31DaysAgo } from "./cleanup.js";

describe("Storage Module", () => {
  let tempDir: string;
  let conn: DatabaseConnection;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "emux-storage-test-"));
    conn = openDatabase(path.join(tempDir, "test.db"));
    runMigrations(conn);
  });

  afterEach(() => {
    closeDatabase(conn);
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  describe("Database connection", () => {
    test("should execute PRAGMAs on open", () => {
      const journalMode = conn.db.pragma("journal_mode", { simple: true });
      expect(journalMode).toBe("wal");

      const synchronous = conn.db.pragma("synchronous", { simple: true });
      expect(synchronous).toBe(1); // NORMAL = 1

      const busyTimeout = conn.db.pragma("busy_timeout", { simple: true });
      expect(busyTimeout).toBe(5000);

      const foreignKeys = conn.db.pragma("foreign_keys", { simple: true });
      expect(foreignKeys).toBe(1);
    });

    test("should support transaction wrapper", () => {
      const result = conn.transaction(() => {
        const repo = new ProjectRepository(conn);
        return repo.create({ name: "tx-test", path: "/path" });
      });
      expect(result.name).toBe("tx-test");
    });
  });

  describe("Schema parity", () => {
    test("should create all required tables", () => {
      const tables = conn.db
        .prepare("SELECT name FROM sqlite_master WHERE type='table'")
        .all()
        .map((r: unknown) => (r as { name: string }).name);

      expect(tables).toContain("projects");
      expect(tables).toContain("ai_usage_events");
      expect(tables).toContain("voice_conversation_messages");
      expect(tables).toContain("ai_logs");
    });

    test("should have correct projects columns", () => {
      const columns = conn.db
        .prepare("SELECT name FROM pragma_table_info('projects') ORDER BY cid")
        .all()
        .map((r: unknown) => (r as { name: string }).name);

      expect(columns).toEqual([
        "id",
        "name",
        "path",
        "description",
        "created_at",
        "updated_at",
        "session_name",
        "status",
        "workdir",
        "layout_json",
        "details_json",
        "progress_json",
        "ai_html",
        "ai_status",
        "ai_error",
        "last_synced_at",
        "schema_version",
      ]);
    });

    test("should have correct ai_usage_events columns", () => {
      const columns = conn.db
        .prepare("SELECT name FROM pragma_table_info('ai_usage_events') ORDER BY cid")
        .all()
        .map((r: unknown) => (r as { name: string }).name);

      expect(columns).toEqual([
        "id",
        "project_id",
        "provider",
        "model",
        "target_name",
        "session_name",
        "status",
        "duration_ms",
        "prompt_tokens",
        "completion_tokens",
        "total_tokens",
        "estimated_cost",
        "error_message",
        "created_at",
        "window_number",
        "response_json",
      ]);
    });

    test("should have correct voice_conversation_messages columns", () => {
      const columns = conn.db
        .prepare("SELECT name FROM pragma_table_info('voice_conversation_messages') ORDER BY cid")
        .all()
        .map((r: unknown) => (r as { name: string }).name);

      expect(columns).toEqual([
        "id",
        "conversation_id",
        "role",
        "kind",
        "text",
        "event_json",
        "target_name",
        "session_name",
        "window_name",
        "pane_index",
        "created_at",
      ]);
    });

    test("should have correct ai_logs columns", () => {
      const columns = conn.db
        .prepare("SELECT name FROM pragma_table_info('ai_logs') ORDER BY cid")
        .all()
        .map((r: unknown) => (r as { name: string }).name);

      expect(columns).toEqual([
        "id",
        "conversation_id",
        "event_kind",
        "model",
        "status",
        "prompt_text",
        "tool_name",
        "tool_call_id",
        "tool_arguments_json",
        "tool_result_json",
        "metrics_json",
        "duration_ms",
        "raw_event_json",
        "error_message",
        "created_at",
      ]);
    });

    test("should create required indexes", () => {
      const indexes = getAllIndexes(conn);
      expect(indexes).toContain("idx_ai_usage_events_created_at");
      expect(indexes).toContain("idx_ai_usage_events_project_created");
      expect(indexes).toContain("idx_ai_usage_events_status_created");
      expect(indexes).toContain("idx_voice_history_conv_created");
      expect(indexes).toContain("idx_voice_history_created");
      expect(indexes).toContain("idx_ai_logs_created_at");
      expect(indexes).toContain("idx_ai_logs_conversation_created");
    });

    test("schema should match baseline", () => {
      const schema = getSchema(conn);
      expect(schema).toContain("CREATE TABLE projects");
      expect(schema).toContain("CREATE TABLE ai_usage_events");
      expect(schema).toContain("CREATE TABLE voice_conversation_messages");
      expect(schema).toContain("CREATE TABLE ai_logs");
    });
  });

  describe("Foreign key constraints", () => {
    test("should enforce foreign key on ai_usage_events.project_id", () => {
      const repo = new ProjectRepository(conn);
      const project = repo.create({ name: "fk-test", path: "/path" });

      const aiUsageRepo = new AiUsageRepository(conn);
      const event = aiUsageRepo.insert({
        project_id: project.id,
        provider: "test",
        model: "test",
        target_name: "test",
        session_name: "test",
      });
      expect(event.project_id).toBe(project.id);

      // Delete the project - should set project_id to NULL due to ON DELETE SET NULL
      repo.delete(project.id);
      const fetched = aiUsageRepo.getById(event.id);
      expect(fetched?.project_id).toBeNull();
    });
  });

  describe("Busy timeout", () => {
    test("busy_timeout PRAGMA should be set to 5000", () => {
      const busyTimeout = conn.db.pragma("busy_timeout", { simple: true });
      expect(busyTimeout).toBe(5000);
    });
  });

  describe("Existing DB migration", () => {
    test("should add missing columns to existing tables", () => {
      // Create a new database and add only base columns
      const conn2 = openDatabase(path.join(tempDir, "migration-test.db"));
      
      // Manually create tables with only base columns (simulating old schema)
      conn2.db.exec(`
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
          created_at TEXT NOT NULL
        );
      `);
      
      // Run migrations
      runMigrations(conn2);
      
      // Verify new columns exist
      const projectsColumns = conn2.db
        .prepare("SELECT name FROM pragma_table_info('projects')")
        .all()
        .map((r: unknown) => (r as { name: string }).name);
      
      expect(projectsColumns).toContain("session_name");
      expect(projectsColumns).toContain("status");
      expect(projectsColumns).toContain("workdir");
      expect(projectsColumns).toContain("layout_json");
      expect(projectsColumns).toContain("ai_html");
      expect(projectsColumns).toContain("ai_status");
      expect(projectsColumns).toContain("last_synced_at");
      expect(projectsColumns).toContain("schema_version");
      
      const aiUsageColumns = conn2.db
        .prepare("SELECT name FROM pragma_table_info('ai_usage_events')")
        .all()
        .map((r: unknown) => (r as { name: string }).name);
      
      expect(aiUsageColumns).toContain("window_number");
      expect(aiUsageColumns).toContain("response_json");
      
      closeDatabase(conn2);
    });
  });

  describe("Projects CRUD", () => {
    test("should create, list, get, update, delete projects", () => {
      const repo = new ProjectRepository(conn);
      
      // Create
      const created = repo.create({ name: "test-project", path: "/path/to/project", description: "Test" });
      expect(created.id).toBeDefined();
      expect(created.name).toBe("test-project");
      expect(created.session_name).toBe("test-project");
      expect(created.status).toBe("stopped");
      expect(created.ai_status).toBe("idle");
      
      // List
      const list = repo.list();
      expect(list.length).toBe(1);
      expect(list[0].id).toBe(created.id);
      
      // Get by ID
      const fetched = repo.getById(created.id);
      expect(fetched?.name).toBe("test-project");
      
      // Update
      const updated = repo.update(created.id, { name: "updated-name", path: "/new/path" });
      expect(updated?.name).toBe("updated-name");
      expect(updated?.path).toBe("/new/path");
      
      // Delete
      repo.delete(created.id);
      const listAfter = repo.list();
      expect(listAfter.length).toBe(0);
    });

    test("should throw on duplicate name", () => {
      const repo = new ProjectRepository(conn);
      repo.create({ name: "duplicate-test" });
      
      expect(() => repo.create({ name: "duplicate-test" })).toThrow("project name already exists");
    });

    test("should update snapshot", () => {
      const repo = new ProjectRepository(conn);
      const created = repo.create({ name: "snapshot-test", path: "/path" });
      
      const updated = repo.updateSnapshot(
        created.id,
        '{"schemaVersion":2,"windows":[]}',
        "running",
        "2026-05-22T12:00:00Z",
        created
      );
      
      expect(updated.layout_json).toBe('{"schemaVersion":2,"windows":[]}');
      expect(updated.status).toBe("running");
      expect(updated.last_synced_at).toBe("2026-05-22T12:00:00Z");
    });

    test("should update AI result", () => {
      const repo = new ProjectRepository(conn);
      const created = repo.create({ name: "ai-test", path: "/path" });
      
      const updated = repo.updateAiResult(created.id, "<html>AI result</html>", "completed", "", created);
      
      expect(updated.ai_html).toBe("<html>AI result</html>");
      expect(updated.ai_status).toBe("completed");
      expect(updated.ai_error).toBe("");
    });
  });

  describe("AI Usage CRUD", () => {
    test("should insert and get AI usage events", () => {
      const repo = new ProjectRepository(conn);
      const project = repo.create({ name: "usage-test", path: "/path" });
      
      const aiUsageRepo = new AiUsageRepository(conn);
      const event = aiUsageRepo.insert({
        project_id: project.id,
        provider: "openai",
        model: "gpt-4",
        target_name: "test",
        session_name: "test",
        status: "success",
        duration_ms: 100,
        prompt_tokens: 100,
        completion_tokens: 50,
        total_tokens: 150,
        estimated_cost: 0.01,
      });
      
      expect(event.id).toBeDefined();
      expect(event.project_id).toBe(project.id);
      expect(event.provider).toBe("openai");
      
      const fetched = aiUsageRepo.getById(event.id);
      expect(fetched?.model).toBe("gpt-4");
    });

    test("should list with filters", () => {
      const repo = new ProjectRepository(conn);
      const project1 = repo.create({ name: "proj1", path: "/path1" });
      const project2 = repo.create({ name: "proj2", path: "/path2" });
      
      const aiUsageRepo = new AiUsageRepository(conn);
      aiUsageRepo.insert({ project_id: project1.id, provider: "openai", model: "gpt-4", target_name: "test", session_name: "test" });
      aiUsageRepo.insert({ project_id: project2.id, provider: "anthropic", model: "claude", target_name: "test", session_name: "test" });
      
      const all = aiUsageRepo.list(10);
      expect(all.length).toBe(2);
      
      const byProject = aiUsageRepo.list(10, project1.id);
      expect(byProject.length).toBe(1);
      expect(byProject[0].project_id).toBe(project1.id);
    });

    test("should get summary", () => {
      const aiUsageRepo = new AiUsageRepository(conn);
      aiUsageRepo.insert({ provider: "openai", model: "gpt-4", target_name: "test", session_name: "test", status: "success" });
      aiUsageRepo.insert({ provider: "openai", model: "gpt-4", target_name: "test", session_name: "test", status: "success" });
      aiUsageRepo.insert({ provider: "openai", model: "gpt-4", target_name: "test", session_name: "test", status: "error" });
      
      const summary = aiUsageRepo.summary();
      expect(summary.total_events).toBe(3);
      expect(summary.total_success).toBe(2);
      expect(summary.total_error).toBe(1);
    });
  });

  describe("AI Logs CRUD", () => {
    test("should insert and list AI logs", () => {
      const repo = new AiLogRepository(conn);
      
      const entry1: NewAiLogEntry = {
        conversation_id: "conv-a",
        event_kind: "request",
        model: "qwen-omni",
        status: "success",
        prompt_text: "test prompt",
        metrics_json: "{}",
        raw_event_json: "{}",
        created_at: "2026-05-28T10:00:00Z",
      };
      
      const entry2: NewAiLogEntry = {
        conversation_id: "conv-a",
        event_kind: "response",
        model: "qwen-omni",
        status: "success",
        metrics_json: "{}",
        raw_event_json: "{}",
        created_at: "2026-05-28T10:01:00Z",
      };
      
      repo.insert(entry1);
      repo.insert(entry2);
      
      const result = repo.list(10);
      expect(result.data.length).toBe(2);
      expect(result.data[0].event_kind).toBe("response"); // Newest first
    });

    test("should support pagination with cursor", () => {
      const repo = new AiLogRepository(conn);
      
      for (let i = 0; i < 15; i++) {
        repo.insert({
          conversation_id: "conv-a",
          event_kind: "request",
          model: "qwen-omni",
          status: "success",
          metrics_json: "{}",
          raw_event_json: "{}",
          created_at: `2026-05-28T10:${i.toString().padStart(2, "0")}:00Z`,
        });
      }
      
      const result = repo.list(10);
      expect(result.data.length).toBe(10);
      expect(result.next_cursor).toBeDefined();
      
      const page2 = repo.list(10, result.next_cursor);
      expect(page2.data.length).toBe(5);
      expect(page2.next_cursor).toBeNull();
    });

    test("should clear all logs", () => {
      const repo = new AiLogRepository(conn);
      
      repo.insert({
        conversation_id: "conv-a",
        event_kind: "request",
        model: "qwen-omni",
        status: "success",
        metrics_json: "{}",
        raw_event_json: "{}",
      });
      
      repo.clear();
      
      const result = repo.list(10);
      expect(result.data.length).toBe(0);
    });

    test("should update tool call status", () => {
      const repo = new AiLogRepository(conn);
      
      repo.insert({
        conversation_id: "conv-a",
        event_kind: "tool_call",
        model: "qwen-omni",
        status: "pending",
        tool_call_id: "call-123",
        tool_name: "execute_command",
        metrics_json: "{}",
        raw_event_json: "{}",
      });
      
      repo.updateToolCallStatus("conv-a", "call-123", "success", 250, '{"output":"ls"}', null);
      
      const result = repo.list(10);
      expect(result.data[0].status).toBe("success");
      expect(result.data[0].duration_ms).toBe(250);
    });
  });

  describe("Voice History CRUD", () => {
    test("should insert and list messages", () => {
      const repo = new OmniHistoryRepository(conn);
      
      const msg1: OmniConversationMessage = {
        id: "msg-1",
        conversation_id: "conv-a",
        role: "user",
        kind: "transcript",
        text: "Hello",
        event_json: null,
        target_name: null,
        session_name: null,
        window_name: null,
        pane_index: null,
        created_at: "2026-05-28T10:00:00Z",
      };
      
      const msg2: OmniConversationMessage = {
        id: "msg-2",
        conversation_id: "conv-a",
        role: "assistant",
        kind: "transcript",
        text: "Hi there",
        event_json: null,
        target_name: null,
        session_name: null,
        window_name: null,
        pane_index: null,
        created_at: "2026-05-28T10:01:00Z",
      };
      
      repo.insert(msg1);
      repo.insert(msg2);
      
      const messages = repo.list("conv-a", 50);
      expect(messages.length).toBe(2);
      expect(messages[0].text).toBe("Hi there"); // Newest first
    });

    test("should clear all messages", () => {
      const repo = new OmniHistoryRepository(conn);
      
repo.insert({
        id: "msg-1",
        conversation_id: "conv-a",
        role: "user",
        kind: "transcript",
        text: "Hello",
        event_json: null,
        target_name: null,
        session_name: null,
        window_name: null,
        pane_index: null,
        created_at: "2026-05-28T10:00:00Z",
      });
      
      repo.insert({
        id: "msg-2",
        conversation_id: "conv-a",
        role: "assistant",
        kind: "transcript",
        text: "Hi there",
        event_json: null,
        target_name: null,
        session_name: null,
        window_name: null,
        pane_index: null,
        created_at: "2026-05-28T10:01:00Z",
      });
      
      repo.clear();
      
      const messages = repo.list("conv-a", 50);
      expect(messages.length).toBe(0);
    });

    test("should respect limit clamp", () => {
      const repo = new OmniHistoryRepository(conn);
      
      const messages = repo.list("conv-a", 0);
      expect(messages.length).toBe(0); // No data, returns empty
      
      const many = repo.list("conv-a", 1000);
      expect(many.length).toBe(0); // No data, returns empty
    });
  });

  describe("Cleanup", () => {
    test("should delete expired records", () => {
      const aiUsageRepo = new AiUsageRepository(conn);
      const aiLogsRepo = new AiLogRepository(conn);
      const voiceHistoryRepo = new OmniHistoryRepository(conn);
      
      // Insert old records (more than 31 days ago)
      const oldDate = new Date(Date.now() - 32 * 24 * 60 * 60 * 1000).toISOString();
      
      aiUsageRepo.insert({ provider: "old", model: "old", target_name: "old", session_name: "old", created_at: oldDate });
      aiLogsRepo.insert({ conversation_id: "old", event_kind: "old", model: "old", status: "old", created_at: oldDate, metrics_json: "{}", raw_event_json: "{}" });
      voiceHistoryRepo.insert({ id: "old-id", conversation_id: "old", role: "old", kind: "old", text: "old", event_json: null, target_name: null, session_name: null, window_name: null, pane_index: null, created_at: oldDate });
      
      // Insert new records
      aiUsageRepo.insert({ provider: "new", model: "new", target_name: "new", session_name: "new" });
      aiLogsRepo.insert({ conversation_id: "new", event_kind: "new", model: "new", status: "new", metrics_json: "{}", raw_event_json: "{}" });
      voiceHistoryRepo.insert({ conversation_id: "new", role: "new", kind: "new", text: "new", id: "new-id", event_json: null, target_name: null, session_name: null, window_name: null, pane_index: null, created_at: "2026-06-01T00:00:00Z" });
      
      // Run cleanup
      const result = runCleanupOnce(conn);
      
      expect(result.aiUsageDeleted).toBe(1);
      expect(result.aiLogsDeleted).toBe(1);
      expect(result.voiceHistoryDeleted).toBe(1);
      
      // Verify new records remain
      expect(aiUsageRepo.list(10).length).toBe(1);
      expect(aiLogsRepo.list(10).data.length).toBe(1);
      expect(voiceHistoryRepo.list("new", 10).length).toBe(1);
    });

    test("cutoff31DaysAgo should produce valid ISO string", () => {
      const cutoff = cutoff31DaysAgo();
      const date = new Date(cutoff);
      expect(date.getTime()).toBeGreaterThan(0);
    });
  });
});
import type { DatabaseConnection } from "./db.js";
import { randomHex } from "./utils.js";

export interface Project {
  id: string;
  name: string;
  path: string;
  description: string;
  session_name: string;
  status: string;
  workdir: string;
  layout_json: string;
  details_json: string;
  progress_json: string;
  ai_html: string;
  ai_status: string;
  ai_error: string;
  last_synced_at: string | null;
  schema_version: number;
  created_at: string;
  updated_at: string;
}

export interface NewProject {
  name: string;
  path?: string;
  description?: string;
  session_name?: string;
  workdir?: string;
  layout_json?: string;
  details_json?: string;
  progress_json?: string;
}

export interface UpdateProject {
  name?: string;
  path?: string;
  description?: string;
  session_name?: string;
  workdir?: string;
  layout_json?: string;
  details_json?: string;
  progress_json?: string;
}

export class ProjectRepository {
  constructor(private conn: DatabaseConnection) {}

  list(): Project[] {
    const stmt = this.conn.db.prepare(`
      SELECT id, name, path, description, session_name, status, workdir, layout_json, details_json, progress_json, ai_html, ai_status, ai_error, last_synced_at, schema_version, created_at, updated_at 
      FROM projects 
      ORDER BY updated_at DESC
    `);
    return stmt.all() as Project[];
  }

  getById(id: string): Project | undefined {
    const stmt = this.conn.db.prepare(`
      SELECT id, name, path, description, session_name, status, workdir, layout_json, details_json, progress_json, ai_html, ai_status, ai_error, last_synced_at, schema_version, created_at, updated_at 
      FROM projects 
      WHERE id = ?
    `);
    return stmt.get(id) as Project | undefined;
  }

  create(newProject: NewProject): Project {
    const id = randomHex(16);
    const now = new Date().toISOString();
    const sessionName = newProject.session_name || newProject.name;
    const workdir = newProject.workdir || "";
    const layoutJson = newProject.layout_json || "{\"schemaVersion\":1,\"windows\":[]}";
    const detailsJson = newProject.details_json || "{}";
    const progressJson = newProject.progress_json || "{}";

    const stmt = this.conn.db.prepare(`
      INSERT INTO projects (id, name, path, description, session_name, status, workdir, layout_json, details_json, progress_json, ai_html, ai_status, ai_error, schema_version, created_at, updated_at) 
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    try {
      stmt.run(
        id,
        newProject.name,
        newProject.path || "",
        newProject.description || "",
        sessionName,
        "stopped",
        workdir,
        layoutJson,
        detailsJson,
        progressJson,
        "",
        "idle",
        "",
        1,
        now,
        now
      );
    } catch (err: unknown) {
      const dbErr = err as { code?: string };
      if (dbErr.code === "SQLITE_CONSTRAINT_UNIQUE") {
        throw new Error(`project name already exists: ${newProject.name}`);
      }
      throw err;
    }

    return {
      id,
      name: newProject.name,
      path: newProject.path || "",
      description: newProject.description || "",
      session_name: sessionName,
      status: "stopped",
      workdir,
      layout_json: layoutJson,
      details_json: detailsJson,
      progress_json: progressJson,
      ai_html: "",
      ai_status: "idle",
      ai_error: "",
      last_synced_at: null,
      schema_version: 1,
      created_at: now,
      updated_at: now,
    };
  }

  update(id: string, update: UpdateProject): Project | undefined {
    const current = this.getById(id);
    if (!current) {
      throw new Error(`project not found: ${id}`);
    }

    const now = new Date().toISOString();
    const newName = update.name !== undefined ? update.name : current.name;
    const newPath = update.path !== undefined ? update.path : current.path;
    const newDescription = update.description !== undefined ? update.description : current.description;
    const newSessionName = update.session_name !== undefined ? update.session_name : current.session_name;
    const newWorkdir = update.workdir !== undefined ? update.workdir : current.workdir;
    const newLayoutJson = update.layout_json !== undefined ? update.layout_json : current.layout_json;
    const newDetailsJson = update.details_json !== undefined ? update.details_json : current.details_json;
    const newProgressJson = update.progress_json !== undefined ? update.progress_json : current.progress_json;

    const stmt = this.conn.db.prepare(`
      UPDATE projects 
      SET name = ?, path = ?, description = ?, session_name = ?, workdir = ?, layout_json = ?, details_json = ?, progress_json = ?, updated_at = ? 
      WHERE id = ?
    `);

    try {
      stmt.run(
        newName,
        newPath,
        newDescription,
        newSessionName,
        newWorkdir,
        newLayoutJson,
        newDetailsJson,
        newProgressJson,
        now,
        id
      );
    } catch (err: unknown) {
      const dbErr = err as { code?: string };
      if (dbErr.code === "SQLITE_CONSTRAINT_UNIQUE") {
        throw new Error(`project name already exists: ${newName}`);
      }
      throw err;
    }

    return this.getById(id);
  }

  updateSnapshot(
    id: string,
    layoutJson: string,
    status: string,
    lastSyncedAt: string,
    current: Project
  ): Project {
    const now = new Date().toISOString();

    const stmt = this.conn.db.prepare(`
      UPDATE projects 
      SET layout_json = ?, status = ?, last_synced_at = ?, updated_at = ? 
      WHERE id = ?
    `);

    const result = stmt.run(layoutJson, status, lastSyncedAt, now, id);
    if (result.changes === 0) {
      throw new Error(`project not found: ${id}`);
    }

    return {
      ...current,
      layout_json: layoutJson,
      status,
      last_synced_at: lastSyncedAt,
      updated_at: now,
    };
  }

  updateAiResult(
    id: string,
    aiHtml: string,
    aiStatus: string,
    aiError: string,
    current: Project
  ): Project {
    const now = new Date().toISOString();

    const stmt = this.conn.db.prepare(`
      UPDATE projects 
      SET ai_html = ?, ai_status = ?, ai_error = ?, updated_at = ? 
      WHERE id = ?
    `);

    const result = stmt.run(aiHtml, aiStatus, aiError, now, id);
    if (result.changes === 0) {
      throw new Error(`project not found: ${id}`);
    }

    return {
      ...current,
      ai_html: aiHtml,
      ai_status: aiStatus,
      ai_error: aiError,
      updated_at: now,
    };
  }

  delete(id: string): void {
    const stmt = this.conn.db.prepare("DELETE FROM projects WHERE id = ?");
    const result = stmt.run(id);
    if (result.changes === 0) {
      throw new Error(`project not found: ${id}`);
    }
  }
}
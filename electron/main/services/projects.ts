import type { Project } from "../../shared/types.js";
import type { ProjectRepository, NewProject, UpdateProject } from "../storage/projects.js";
import type { TmuxAdapter } from "../tmux/adapter.js";

export class ProjectService {
  constructor(
    private readonly projectRepo: ProjectRepository,
    private readonly tmux: TmuxAdapter
  ) {}

  list(): Project[] {
    const projects = this.projectRepo.list();
    return projects.map(this.toProjectResponse);
  }

  getById(id: string): Project | undefined {
    const project = this.projectRepo.getById(id);
    return project ? this.toProjectResponse(project) : undefined;
  }

  create(data: { name: string; path: string; description?: string }): Project {
    const newProject: NewProject = {
      name: data.name,
      path: data.path,
      description: data.description || "",
    };
    const created = this.projectRepo.create(newProject);
    return this.toProjectResponse(created);
  }

  update(id: string, data: { name?: string; path?: string; description?: string }): Project {
    const update: UpdateProject = {
      name: data.name,
      path: data.path,
      description: data.description,
    };
    const updated = this.projectRepo.update(id, update);
    if (!updated) {
      throw new Error(`project not found: ${id}`);
    }
    return this.toProjectResponse(updated);
  }

  delete(id: string): void {
    this.projectRepo.delete(id);
  }

  async launch(id: string): Promise<{ targetName: string; operation: string; status: string; mode: string }> {
    const project = this.projectRepo.getById(id);
    if (!project) {
      throw new Error(`project not found: ${id}`);
    }

    const sessionName = project.session_name || project.name;
    const hasSession = await this.tmux.hasSession(sessionName);

    if (!hasSession) {
      await this.tmux.newSession(sessionName);
    }

    return {
      targetName: id,
      operation: "launch",
      status: "success",
      mode: "local",
    };
  }

  async syncFromTmux(id: string): Promise<{ targetName: string; operation: string; status: string; mode: string }> {
    const project = this.projectRepo.getById(id);
    if (!project) {
      throw new Error(`project not found: ${id}`);
    }

    const sessionName = project.session_name || project.name;
    const allSessions = await this.tmux.listSessions();

    const matchingSessions = allSessions.filter((s) => s.name?.startsWith(sessionName));

    if (matchingSessions.length > 0) {
      const firstSession = matchingSessions[0];
      if (!firstSession?.name) {
        return {
          targetName: id,
          operation: "sync",
          status: "success",
          mode: "local",
        };
      }
      const windows = await this.tmux.listWindows(firstSession.name);

      const layoutJson = JSON.stringify({
        schemaVersion: 1,
        windows: windows.map((w) => ({
          name: w.Name,
          number: w.Index,
        })),
      });

      const now = new Date().toISOString();
      this.projectRepo.updateSnapshot(id, layoutJson, "running", now, project);
    }

    return {
      targetName: id,
      operation: "sync",
      status: "success",
      mode: "local",
    };
  }

  generateAiHtml(_id: string): { targetName: string; operation: string; status: string; mode: string } {
    return {
      targetName: _id,
      operation: "generateAiHtml",
      status: "pending",
      mode: "local",
    };
  }

  private toProjectResponse(project: {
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
  }): Project {
    return {
      id: project.id,
      name: project.name,
      path: project.path,
      description: project.description,
      sessionName: project.session_name,
      status: project.status,
      workdir: project.workdir,
      layoutJson: project.layout_json,
      detailsJson: project.details_json,
      progressJson: project.progress_json,
      aiHtml: project.ai_html,
      aiStatus: project.ai_status,
      aiError: project.ai_error,
      lastSyncedAt: project.last_synced_at,
      schemaVersion: project.schema_version,
      createdAt: project.created_at,
      updatedAt: project.updated_at,
    };
  }
}

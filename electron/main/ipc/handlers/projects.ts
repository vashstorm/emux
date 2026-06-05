import type { IpcResult } from "../../../shared/ipc.js";
import type { Project } from "../../../shared/types.js";
import type { ProjectService } from "../../services/projects.js";

export function createProjectHandlers(projectService: ProjectService) {
  return {
    list: async (): Promise<IpcResult<{ data: Project[] }>> => {
      try {
        const projects = projectService.list();
        return { ok: true, data: { data: projects } };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { ok: false, error: { code: "bad_request", message } };
      }
    },

    create: async (payload: { name: string; path: string; description?: string }): Promise<IpcResult<Project>> => {
      try {
        const project = projectService.create(payload);
        return { ok: true, data: project };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes("already exists")) {
          return { ok: false, error: { code: "conflict", message } };
        }
        return { ok: false, error: { code: "bad_request", message } };
      }
    },

    get: async (payload: { id: string }): Promise<IpcResult<Project>> => {
      try {
        const project = projectService.getById(payload.id);
        if (!project) {
          return { ok: false, error: { code: "not_found", message: `Project ${payload.id} not found` } };
        }
        return { ok: true, data: project };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { ok: false, error: { code: "bad_request", message } };
      }
    },

    update: async (payload: { id: string; name?: string; path?: string; description?: string }): Promise<IpcResult<Project>> => {
      try {
        const project = projectService.update(payload.id, payload);
        return { ok: true, data: project };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes("not found")) {
          return { ok: false, error: { code: "not_found", message } };
        }
        if (message.includes("already exists")) {
          return { ok: false, error: { code: "conflict", message } };
        }
        return { ok: false, error: { code: "bad_request", message } };
      }
    },

    delete: async (payload: { id: string }): Promise<IpcResult<void>> => {
      try {
        projectService.delete(payload.id);
        return { ok: true, data: undefined };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes("not found")) {
          return { ok: false, error: { code: "not_found", message } };
        }
        return { ok: false, error: { code: "bad_request", message } };
      }
    },

    launch: async (payload: { id: string }): Promise<IpcResult<{ targetName: string; operation: string; status: string; mode: string }>> => {
      try {
        const result = await projectService.launch(payload.id);
        return { ok: true, data: result };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes("not found")) {
          return { ok: false, error: { code: "not_found", message } };
        }
        return { ok: false, error: { code: "bad_request", message } };
      }
    },

    syncFromTmux: async (payload: { id: string }): Promise<IpcResult<{ targetName: string; operation: string; status: string; mode: string }>> => {
      try {
        const result = await projectService.syncFromTmux(payload.id);
        return { ok: true, data: result };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes("not found")) {
          return { ok: false, error: { code: "not_found", message } };
        }
        return { ok: false, error: { code: "bad_request", message } };
      }
    },

    generateAiHtml: async (payload: { id: string }): Promise<IpcResult<{ targetName: string; operation: string; status: string; mode: string }>> => {
      try {
        const result = await projectService.generateAiHtml(payload.id);
        return { ok: true, data: result };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { ok: false, error: { code: "bad_request", message } };
      }
    },
  };
}

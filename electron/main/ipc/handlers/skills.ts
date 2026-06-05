import type { IpcResult } from "../../../shared/ipc.js";
import type { Skill } from "../../../shared/types.js";
import type { SkillService } from "../../services/skills.js";

export function createSkillHandlers(skillService: SkillService) {
  return {
    list: async (): Promise<IpcResult<{ data: Skill[] }>> => {
      try {
        const skills = skillService.list();
        return { ok: true, data: { data: skills } };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { ok: false, error: { code: "bad_request", message } };
      }
    },

    create: async (payload: { id?: string; name: string; enabled?: boolean; description?: string; fullPrompt?: string; script?: string }): Promise<IpcResult<Skill>> => {
      try {
        const skill = skillService.create(payload);
        return { ok: true, data: skill };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { ok: false, error: { code: "bad_request", message } };
      }
    },

    get: async (payload: { id: string }): Promise<IpcResult<Skill>> => {
      try {
        const skill = skillService.getById(payload.id);
        if (!skill) {
          return { ok: false, error: { code: "not_found", message: `Skill ${payload.id} not found` } };
        }
        return { ok: true, data: skill };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { ok: false, error: { code: "bad_request", message } };
      }
    },

    update: async (payload: { id: string; name?: string; enabled?: boolean; description?: string; fullPrompt?: string; sourceFile?: string; sourceOrder?: number; script?: string }): Promise<IpcResult<Skill>> => {
      try {
        const skill = skillService.update(payload.id, payload);
        return { ok: true, data: skill };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes("not found")) {
          return { ok: false, error: { code: "not_found", message } };
        }
        return { ok: false, error: { code: "bad_request", message } };
      }
    },

    delete: async (payload: { id: string }): Promise<IpcResult<void>> => {
      try {
        skillService.delete(payload.id);
        return { ok: true, data: undefined };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes("not found")) {
          return { ok: false, error: { code: "not_found", message } };
        }
        return { ok: false, error: { code: "bad_request", message } };
      }
    },
  };
}

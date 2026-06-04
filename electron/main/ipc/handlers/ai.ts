import type { IpcResult } from "../../../shared/ipc.js";
import type { AiStatsResponse } from "../../../shared/types.js";
import type { AiStatsService, AiStatsResponseFormatted } from "../../services/ai-stats.js";

export function createAiStatsHandlers(aiStatsService: AiStatsService) {
  return {
    stats: async (payload: { limit?: number; status?: string }): Promise<IpcResult<AiStatsResponseFormatted>> => {
      try {
        const stats = aiStatsService.getStats(payload);
        return { ok: true, data: stats };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { ok: false, error: { code: "bad_request", message } };
      }
    },

    statsCleanup: async (): Promise<IpcResult<{ deleted: number }>> => {
      try {
        const result = aiStatsService.cleanupExpired();
        return { ok: true, data: result };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { ok: false, error: { code: "bad_request", message } };
      }
    },
  };
}

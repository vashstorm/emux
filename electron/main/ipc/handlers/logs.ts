import type { IpcResult } from "../../../shared/ipc.js";
import type { ErrorLogLines, AiLogEntry } from "../../../shared/types.js";
import type { LogService } from "../../services/logs.js";
import type { AiLogsResponseFormatted } from "../../services/logs.js";

export function createLogHandlers(logService: LogService) {
  return {
    errorsGet: async (): Promise<IpcResult<ErrorLogLines>> => {
      try {
        const logs = logService.getErrorLogs();
        return { ok: true, data: logs };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { ok: false, error: { code: "bad_request", message } };
      }
    },

    errorsClear: async (): Promise<IpcResult<void>> => {
      try {
        logService.clearErrorLogs();
        return { ok: true, data: undefined };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { ok: false, error: { code: "bad_request", message } };
      }
    },

    aiGet: async (payload: { limit?: number; before?: string; status?: string }): Promise<IpcResult<AiLogsResponseFormatted>> => {
      try {
        const logs = logService.getAiLogs(payload);
        return { ok: true, data: logs };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { ok: false, error: { code: "bad_request", message } };
      }
    },

    aiClear: async (): Promise<IpcResult<void>> => {
      try {
        logService.clearAiLogs();
        return { ok: true, data: undefined };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { ok: false, error: { code: "bad_request", message } };
      }
    },
  };
}

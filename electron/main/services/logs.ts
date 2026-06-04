import * as fs from "fs";
import log from "electron-log/main";
import type { ErrorLogLines, AiLogEntry } from "../../shared/types.js";
import type { AiLogRepository, AiLogListResponse } from "../storage/ai-logs.js";

export class LogService {
  constructor(private readonly aiLogRepo: AiLogRepository) {}

  getErrorLogs(): ErrorLogLines {
    try {
      const logPath = log.transports.file.getFile()?.path;

      if (!logPath || !fs.existsSync(logPath)) {
        return {
          enabled: true,
          path: logPath || null,
          maxLines: 1000,
          lines: [],
          truncated: false,
        };
      }

      const content = fs.readFileSync(logPath, { encoding: "utf-8" });
      const allLines = content.split("\n");
      const maxLines = 1000;
      const lines = allLines.slice(-maxLines);
      const truncated = allLines.length > maxLines;

      return {
        enabled: true,
        path: logPath,
        maxLines,
        lines,
        truncated,
      };
    } catch (err) {
      log.error("Failed to read error logs:", err);
      return {
        enabled: true,
        path: null,
        maxLines: 1000,
        lines: [`Failed to read logs: ${err}`],
        truncated: false,
      };
    }
  }

  clearErrorLogs(): void {
    try {
      const logPath = log.transports.file.getFile()?.path;
      if (logPath && fs.existsSync(logPath)) {
        fs.writeFileSync(logPath, "", { encoding: "utf-8" });
        log.info("Error logs cleared");
      }
    } catch (err) {
      log.error("Failed to clear error logs:", err);
      throw err;
    }
  }

  getAiLogs(options?: { limit?: number; before?: string; status?: string }): AiLogsResponseFormatted {
    const limit = options?.limit || 50;
    const before = options?.before || null;

    let response: AiLogListResponse;

    if (options?.status) {
      const allLogs = this.aiLogRepo.list(200, before);
      const filtered = allLogs.data.filter((l) => l.status === options.status);
      const paginated = filtered.slice(0, limit);
      const nextCursor = paginated.length === limit ? paginated[paginated.length - 1]?.created_at || null : null;

      response = {
        data: paginated,
        next_cursor: nextCursor,
      };
    } else {
      response = this.aiLogRepo.list(limit, before);
    }

    return {
      data: response.data.map(this.toAiLogEntry),
      nextCursor: response.next_cursor,
    };
  }

  clearAiLogs(): void {
    this.aiLogRepo.clear();
    log.info("AI logs cleared");
  }

  private toAiLogEntry(entry: {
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
  }): AiLogEntry {
    return {
      id: entry.id,
      conversationId: entry.conversation_id,
      eventKind: entry.event_kind,
      model: entry.model,
      status: entry.status,
      promptText: entry.prompt_text || undefined,
      toolName: entry.tool_name || undefined,
      toolCallId: entry.tool_call_id || undefined,
      toolArgumentsJson: entry.tool_arguments_json || undefined,
      toolResultJson: entry.tool_result_json || undefined,
      metricsJson: entry.metrics_json,
      durationMs: entry.duration_ms || undefined,
      rawEventJson: entry.raw_event_json,
      errorMessage: entry.error_message || undefined,
      createdAt: entry.created_at,
    };
  }
}

export interface AiLogsResponseFormatted {
  data: AiLogEntry[];
  nextCursor: string | null;
}
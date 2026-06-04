import log from "electron-log/main";
import type { AiUsageEvent } from "../../shared/types.js";
import type { AiUsageRepository } from "../storage/ai-usage.js";

export class AiStatsService {
  constructor(private readonly usageRepo: AiUsageRepository) {}

  getStats(options?: { limit?: number; status?: string }): AiStatsResponseFormatted {
    const limit = options?.limit || 100;
    const status = options?.status;

    const events = this.usageRepo.list(limit, null, status || null);
    const summary = this.usageRepo.summary(null);

    return {
      data: events.map(this.toAiUsageEvent),
      summary: {
        totalEvents: summary.total_events,
        totalSuccess: summary.total_success,
        totalError: summary.total_error,
        totalTokens: summary.total_tokens,
        estimatedCost: summary.total_estimated_cost,
      },
    };
  }

  cleanupExpired(): { deleted: number } {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const deleted = this.usageRepo.deleteExpired(thirtyDaysAgo);
    log.info(`Cleaned up ${deleted} expired AI usage events`);
    return { deleted };
  }

  private toAiUsageEvent(event: {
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
  }): AiUsageEvent {
    return {
      id: event.id,
      projectId: event.project_id || undefined,
      provider: event.provider,
      model: event.model,
      targetName: event.target_name,
      sessionName: event.session_name,
      status: event.status as "success" | "error",
      durationMs: event.duration_ms,
      promptTokens: event.prompt_tokens || undefined,
      completionTokens: event.completion_tokens || undefined,
      totalTokens: event.total_tokens || undefined,
      estimatedCost: event.estimated_cost || undefined,
      errorMessage: event.error_message || undefined,
      windowNumber: event.window_number || undefined,
      responseJson: event.response_json || undefined,
      createdAt: event.created_at,
    };
  }
}

export interface AiStatsResponseFormatted {
  data: AiUsageEvent[];
  summary: {
    totalEvents: number;
    totalSuccess: number;
    totalError: number;
    totalTokens: number;
    estimatedCost: number;
  };
}
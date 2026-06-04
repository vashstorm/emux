import { describe, it, expect, beforeEach, vi } from "vitest"
import { AiStatsService } from "./ai-stats.js"
import type { AiUsageRepository, AiUsageSummary } from "../storage/ai-usage.js"

describe("AiStatsService", () => {
  let mockUsageRepo: AiUsageRepository
  let service: AiStatsService

  beforeEach(() => {
    mockUsageRepo = {
      insert: vi.fn(),
      getById: vi.fn(),
      list: vi.fn(),
      summary: vi.fn(),
      deleteExpired: vi.fn(),
      deleteStaleWindowEvents: vi.fn(),
    } as unknown as AiUsageRepository

    service = new AiStatsService(mockUsageRepo)
  })

  describe("getStats", () => {
    it("should return stats with summary", () => {
      vi.mocked(mockUsageRepo.list).mockReturnValue([
        {
          id: "1",
          project_id: "proj1",
          provider: "openai",
          model: "gpt-4",
          target_name: "local",
          session_name: "test",
          status: "success",
          duration_ms: 100,
          prompt_tokens: 50,
          completion_tokens: 100,
          total_tokens: 150,
          estimated_cost: 0.01,
          error_message: null,
          window_number: 1,
          response_json: null,
          created_at: "2024-01-01T00:00:00.000Z",
        },
      ] as never)

      vi.mocked(mockUsageRepo.summary).mockReturnValue({
        total_events: 1,
        total_success: 1,
        total_error: 0,
        total_duration_ms: 100,
        total_prompt_tokens: 50,
        total_completion_tokens: 100,
        total_tokens: 150,
        total_estimated_cost: 0.01,
      } as AiUsageSummary)

      const result = service.getStats()

      expect(result.data).toHaveLength(1)
      expect(result.summary.totalEvents).toBe(1)
      expect(result.summary.totalSuccess).toBe(1)
      expect(result.summary.totalTokens).toBe(150)
    })

    it("should filter by status", () => {
      vi.mocked(mockUsageRepo.list).mockReturnValue([
        {
          id: "1",
          project_id: null,
          provider: "openai",
          model: "gpt-4",
          target_name: "local",
          session_name: "test",
          status: "success",
          duration_ms: 100,
          prompt_tokens: 50,
          completion_tokens: 100,
          total_tokens: 150,
          estimated_cost: 0.01,
          error_message: null,
          window_number: null,
          response_json: null,
          created_at: "2024-01-01T00:00:00.000Z",
        },
      ] as never)

      vi.mocked(mockUsageRepo.summary).mockReturnValue({
        total_events: 1,
        total_success: 1,
        total_error: 0,
        total_duration_ms: 100,
        total_prompt_tokens: 50,
        total_completion_tokens: 100,
        total_tokens: 150,
        total_estimated_cost: 0.01,
      } as AiUsageSummary)

      const result = service.getStats({ status: "success" })

      expect(mockUsageRepo.list).toHaveBeenCalledWith(100, null, "success")
      expect(result.summary.totalSuccess).toBe(1)
    })
  })

  describe("cleanupExpired", () => {
    it("should delete expired events and return count", () => {
      vi.mocked(mockUsageRepo.deleteExpired).mockReturnValue(5)

      const result = service.cleanupExpired()

      expect(result.deleted).toBe(5)
      expect(mockUsageRepo.deleteExpired).toHaveBeenCalled()
    })
  })
})
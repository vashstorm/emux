import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { LogService } from "./logs.js"
import type { AiLogRepository } from "../storage/ai-logs.js"
import * as fs from "fs"
import log from "electron-log/main"

vi.mock("electron", () => ({
  app: {
    isPackaged: false,
  },
}))

vi.mock("electron-log/main", () => ({
  default: {
    transports: {
      file: {
        getFile: vi.fn(() => ({ path: "/tmp/test-error.log" })),
      },
    },
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}))

describe("LogService", () => {
  let mockAiLogRepo: AiLogRepository
  let service: LogService
  let tempLogFile: string

  beforeEach(() => {
    mockAiLogRepo = {
      insert: vi.fn(),
      list: vi.fn(),
      clear: vi.fn(),
      updateToolCallStatus: vi.fn(),
      deleteExpired: vi.fn(),
    } as unknown as AiLogRepository

    tempLogFile = `/tmp/test-emux-error-${Date.now()}.log`
    fs.writeFileSync(tempLogFile, "Line 1\nLine 2\nLine 3\n", { encoding: "utf-8" })

    vi.mocked(log.transports.file.getFile).mockReturnValue({ path: tempLogFile } as never)

    service = new LogService(mockAiLogRepo)
  })

  afterEach(() => {
    if (fs.existsSync(tempLogFile)) {
      fs.unlinkSync(tempLogFile)
    }
  })

  describe("getErrorLogs", () => {
    it("should return log lines from file", () => {
      const result = service.getErrorLogs()

      expect(result.enabled).toBe(true)
      expect(result.path).toBe(tempLogFile)
      expect(result.lines.length).toBeGreaterThan(0)
    })

    it("should handle missing log file", () => {
      vi.mocked(log.transports.file.getFile).mockReturnValue({ path: "/nonexistent/file.log" } as never)

      const result = service.getErrorLogs()

      expect(result.enabled).toBe(true)
      expect(result.lines).toEqual([])
    })
  })

  describe("clearErrorLogs", () => {
    it("should clear the log file", () => {
      service.clearErrorLogs()

      const content = fs.readFileSync(tempLogFile, { encoding: "utf-8" })
      expect(content).toBe("")
    })
  })

  describe("getAiLogs", () => {
    it("should return paginated logs", () => {
      vi.mocked(mockAiLogRepo.list).mockReturnValue({
        data: [
          {
            id: "1",
            conversation_id: "conv1",
            event_kind: "tool_call",
            model: "gpt-4",
            status: "success",
            prompt_text: null,
            tool_name: "test_tool",
            tool_call_id: "call1",
            tool_arguments_json: "{}",
            tool_result_json: "{}",
            metrics_json: "{}",
            duration_ms: 100,
            raw_event_json: "{}",
            error_message: null,
            created_at: "2024-01-01T00:00:00.000Z",
          },
        ],
        next_cursor: null,
      })

      const result = service.getAiLogs({ limit: 10 })

      expect(result.data).toHaveLength(1)
      expect(result.data[0].id).toBe("1")
    })

    it("should filter by status", () => {
      vi.mocked(mockAiLogRepo.list).mockReturnValue({
        data: [
          {
            id: "1",
            conversation_id: "conv1",
            event_kind: "tool_call",
            model: "gpt-4",
            status: "success",
            prompt_text: null,
            tool_name: null,
            tool_call_id: null,
            tool_arguments_json: null,
            tool_result_json: null,
            metrics_json: "{}",
            duration_ms: null,
            raw_event_json: "{}",
            error_message: null,
            created_at: "2024-01-01T00:00:00.000Z",
          },
          {
            id: "2",
            conversation_id: "conv2",
            event_kind: "tool_call",
            model: "gpt-4",
            status: "error",
            prompt_text: null,
            tool_name: null,
            tool_call_id: null,
            tool_arguments_json: null,
            tool_result_json: null,
            metrics_json: "{}",
            duration_ms: null,
            raw_event_json: "{}",
            error_message: null,
            created_at: "2024-01-01T00:00:00.000Z",
          },
        ],
        next_cursor: null,
      })

      const result = service.getAiLogs({ status: "error" })

      expect(result.data).toHaveLength(1)
      expect(result.data[0].status).toBe("error")
    })
  })

  describe("clearAiLogs", () => {
    it("should call clear on repository", () => {
      service.clearAiLogs()
      expect(mockAiLogRepo.clear).toHaveBeenCalled()
    })
  })
})
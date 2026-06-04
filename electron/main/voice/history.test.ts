import { describe, it, expect, vi, beforeEach } from "vitest";
import { VoiceHistoryService, voiceHistoryService, type VoiceHistoryQuery } from "./history.js";
import type { OmniConversationMessage } from "../storage/voice-history.js";

const createMockRepository = () => ({
  insert: vi.fn(),
  list: vi.fn().mockReturnValue([]),
  clear: vi.fn(),
  deleteExpired: vi.fn().mockReturnValue(0),
});

describe("history.ts", () => {
  describe("VoiceHistoryService", () => {
    let mockRepo: ReturnType<typeof createMockRepository>;

    beforeEach(() => {
      mockRepo = createMockRepository();
      voiceHistoryService.setRepository(mockRepo as never);
    });

    it("should export voiceHistoryService singleton", () => {
      expect(voiceHistoryService).toBeDefined();
    });

    it("should have setRepository method", () => {
      expect(typeof voiceHistoryService.setRepository).toBe("function");
    });

    it("should have getHistory method", () => {
      expect(typeof voiceHistoryService.getHistory).toBe("function");
    });

    it("should have addMessage method", () => {
      expect(typeof voiceHistoryService.addMessage).toBe("function");
    });

    it("should have clearHistory method", () => {
      expect(typeof voiceHistoryService.clearHistory).toBe("function");
    });

    it("should have cleanupExpired method", () => {
      expect(typeof voiceHistoryService.cleanupExpired).toBe("function");
    });

    it("should return empty data when no repository configured", () => {
      const service = new VoiceHistoryService();
      const result = service.getHistory({});
      expect(result.data).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });

    it("should get history from repository", () => {
      const mockMessages: OmniConversationMessage[] = [
        {
          id: "msg-1",
          conversation_id: "conv-1",
          role: "user",
          kind: "audio",
          text: "",
          event_json: null,
          target_name: null,
          session_name: null,
          window_name: null,
          pane_index: null,
          created_at: "2024-01-01T00:00:00Z",
        },
      ];
      mockRepo.list.mockReturnValue(mockMessages);

      const result = voiceHistoryService.getHistory({ conversationId: "conv-1", limit: 10 });

      expect(mockRepo.list).toHaveBeenCalledWith("conv-1", 10, null);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].id).toBe("msg-1");
    });

    it("should add message to repository", () => {
      const message = voiceHistoryService.addMessage("conv-1", "user", "audio", "test text");

      expect(mockRepo.insert).toHaveBeenCalled();
      expect(message.conversation_id).toBe("conv-1");
      expect(message.role).toBe("user");
      expect(message.kind).toBe("audio");
      expect(message.text).toBe("test text");
    });

    it("should add message with options", () => {
      const message = voiceHistoryService.addMessage(
        "conv-1",
        "assistant",
        "transcript",
        "response text",
        {
          targetName: "test-target",
          sessionName: "test-session",
          windowName: "test-window",
          paneIndex: 0,
        }
      );

      expect(message.target_name).toBe("test-target");
      expect(message.session_name).toBe("test-session");
      expect(message.window_name).toBe("test-window");
      expect(message.pane_index).toBe(0);
    });

    it("should clear history", () => {
      voiceHistoryService.clearHistory();
      expect(mockRepo.clear).toHaveBeenCalled();
    });

    it("should cleanup expired messages", () => {
      const deleted = voiceHistoryService.cleanupExpired(30);
      expect(mockRepo.deleteExpired).toHaveBeenCalled();
      expect(deleted).toBe(0);
    });

    it("should enforce limit bounds", () => {
      voiceHistoryService.getHistory({ limit: 500 });
      expect(mockRepo.list).toHaveBeenCalledWith(expect.any(String), 200, null);

      voiceHistoryService.getHistory({ limit: 0 });
      expect(mockRepo.list).toHaveBeenCalledWith(expect.any(String), 1, null);

      voiceHistoryService.getHistory({ limit: -5 });
      expect(mockRepo.list).toHaveBeenCalledWith(expect.any(String), 1, null);
    });
  });
});
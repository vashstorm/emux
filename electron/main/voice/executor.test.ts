import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { VoiceExecutor } from "./executor.js";

const dashScopeClientMocks = vi.hoisted(() => ({
  instances: [] as Array<ReturnType<typeof createMockDashScopeClient>>,
}));

const createMockConfigStore = () => ({
  snapshot: vi.fn().mockReturnValue({
    omni: {
      enabled: true,
      dashscope_api_key: "test-api-key",
      microphone_disabled: false,
      voice: "alex",
      model: "qwen3.5-omni-flash-realtime",
      endpoint: "wss://dashscope.aliyuncs.com/api-ws/v1/realtime",
      continuous_listening: true,
      store_raw_audio: false,
      audit_log_path: null,
      vad_enabled: true,
      vad_threshold: 0.5,
    },
  }),
});

const createMockDashScopeClient = () => {
  const handlers = new Map<string, Array<(...args: unknown[]) => void>>();
  return {
    connect: vi.fn().mockResolvedValue(undefined),
    send: vi.fn(),
    sendAudio: vi.fn(),
    sendText: vi.fn(),
    createResponse: vi.fn(),
    close: vi.fn(),
    removeAllListeners: vi.fn(),
    on: vi.fn((event: string, callback: (...args: unknown[]) => void) => {
      handlers.set(event, [...(handlers.get(event) ?? []), callback]);
      return undefined;
    }),
    off: vi.fn(),
    connected: true,
    readyState: 0,
    _emit: (event: string, ...args: unknown[]) => {
      for (const callback of handlers.get(event) ?? []) {
        callback(...args);
      }
    },
  };
};

vi.mock("./client.js", () => ({
  DashScopeClient: function MockDashScopeClient() {
    const client = createMockDashScopeClient();
    dashScopeClientMocks.instances.push(client);
    return client;
  },
}));

vi.mock("./audit.js", () => ({
  voiceAuditLogger: {
    configure: vi.fn(),
    logSessionStart: vi.fn(),
    logSessionStop: vi.fn(),
    logSessionError: vi.fn(),
    logAudioSent: vi.fn(),
    logApiError: vi.fn(),
    logPolicyRejected: vi.fn(),
  },
}));

vi.mock("./history.js", () => ({
  voiceHistoryService: {
    setRepository: vi.fn(),
    getHistory: vi.fn().mockReturnValue({ data: [], nextCursor: null }),
    addMessage: vi.fn(),
    correctLatestTranscript: vi.fn(),
    clearHistory: vi.fn(),
  },
}));

vi.mock("../storage/utils.js", () => ({
  randomHex: vi.fn().mockReturnValue("random16hex"),
}));

describe("executor.ts", () => {
  let executor: VoiceExecutor;
  let mockConfigStore: ReturnType<typeof createMockConfigStore>;
  let mockClient: ReturnType<typeof createMockDashScopeClient>;

  beforeEach(() => {
    vi.clearAllMocks();
    dashScopeClientMocks.instances = [];
    executor = new VoiceExecutor();
    mockConfigStore = createMockConfigStore();
    mockClient = createMockDashScopeClient();
  });

  afterEach(() => {
    vi.resetModules();
  });

  describe("VoiceExecutor", () => {
    it("should export VoiceExecutor class", () => {
      expect(VoiceExecutor).toBeDefined();
      expect(typeof VoiceExecutor).toBe("function");
    });

    it("should export voiceExecutor singleton", async () => {
      const { voiceExecutor } = await import("./executor.js");
      expect(voiceExecutor).toBeDefined();
    });

    it("should have configure method", () => {
      expect(typeof executor.configure).toBe("function");
    });

    it("should have startSession method", () => {
      expect(typeof executor.startSession).toBe("function");
    });

    it("should have sendAudio method", () => {
      expect(typeof executor.sendAudio).toBe("function");
    });

    it("should have sendText method", () => {
      expect(typeof executor.sendText).toBe("function");
    });

    it("should have sendMessage method", () => {
      expect(typeof executor.sendMessage).toBe("function");
    });

    it("should have stopSession method", () => {
      expect(typeof executor.stopSession).toBe("function");
    });

    it("should have getHistory method", () => {
      expect(typeof executor.getHistory).toBe("function");
    });

    it("should have clearHistory method", () => {
      expect(typeof executor.clearHistory).toBe("function");
    });

    it("should have getActiveSession method", () => {
      expect(typeof executor.getActiveSession).toBe("function");
    });

    it("should have isSessionActive method", () => {
      expect(typeof executor.isSessionActive).toBe("function");
    });

    it("should have checkActionConfirmation method", () => {
      expect(typeof executor.checkActionConfirmation).toBe("function");
    });

    it("should have getConfig method", () => {
      expect(typeof executor.getConfig).toBe("function");
    });

    it("should throw when not configured", async () => {
      const unconfiguredExecutor = new VoiceExecutor();
      await expect(unconfiguredExecutor.startSession()).rejects.toThrow("not configured");
    });

    it("should configure with configStore", () => {
      executor.configure(mockConfigStore as never);
      expect(mockConfigStore.snapshot).toHaveBeenCalled();
    });

    it("should get config with dashscopeApiKeyConfigured flag", () => {
      executor.configure(mockConfigStore as never);
      const config = executor.getConfig();
      expect(config).toEqual({ dashscopeApiKeyConfigured: true });
    });

    it("should return false for dashscopeApiKeyConfigured when key missing", () => {
      const mockStore = {
        snapshot: vi.fn().mockReturnValue({
          omni: {
            enabled: true,
            dashscope_api_key: "",
            microphone_disabled: false,
            voice: "alex",
            model: "qwen3.5-omni-flash-realtime",
            endpoint: "wss://dashscope.aliyuncs.com/api-ws/v1/realtime",
            continuous_listening: true,
            store_raw_audio: false,
            audit_log_path: null,
            vad_enabled: true,
            vad_threshold: 0.5,
          },
        }),
      };
      executor.configure(mockStore as never);
      const config = executor.getConfig();
      expect(config).toEqual({ dashscopeApiKeyConfigured: false });
    });

    it("should extend EventEmitter", () => {
      expect(executor.on).toBeDefined();
      expect(executor.emit).toBeDefined();
      expect(executor.off).toBeDefined();
    });

    it("should not throw when client emits error without executor error listener", async () => {
      executor.configure(mockConfigStore as never);
      await executor.startSession();

      const client = dashScopeClientMocks.instances[0]!;
      expect(() => client._emit("error", new Error("network failed"))).not.toThrow();
    });

    it("should forward DashScope realtime output events in renderer format", async () => {
      executor.configure(mockConfigStore as never);
      const output = vi.fn();
      executor.on("output", output);

      await executor.startSession();
      const client = dashScopeClientMocks.instances[0]!;

      client._emit("message", { type: "response.audio.delta", delta: "AAAA" });
      client._emit("message", { type: "response.audio_transcript.delta", delta: "Hel" });
      client._emit("message", {
        type: "conversation.item.input_audio_transcription.completed",
        transcript: "show sessions",
      });
      client._emit("message", {
        type: "response.done",
        response: { usage: { input_tokens: 3, output_tokens: 4, total_tokens: 7 } },
      });

      expect(output).toHaveBeenCalledWith({
        type: "audio_delta",
        pcm16Base64: "AAAA",
        sampleRate: 24000,
      });
      expect(output).toHaveBeenCalledWith({ type: "assistant_delta", text: "Hel" });
      expect(output).toHaveBeenCalledWith({ type: "transcript_done", text: "show sessions" });
      expect(output).toHaveBeenCalledWith({
        type: "token_usage",
        usage: {
          inputTokens: 3,
          outputTokens: 4,
          totalTokens: 7,
          skillTokens: 0,
          cacheReadTokens: 0,
        },
      });
    });

    it("should instruct Omni to keep spoken replies concise", async () => {
      executor.configure(mockConfigStore as never);

      await executor.startSession();
      const client = dashScopeClientMocks.instances[0]!;

      expect(client.connect).toHaveBeenCalledWith(
        expect.objectContaining({
          instructions: expect.stringContaining("Keep spoken replies brief and direct."),
        }),
      );
      const instructions = client.connect.mock.calls[0]?.[0]?.instructions;
      expect(instructions).toContain("Default to one short sentence");
      expect(instructions).toContain("Do not explain internal reasoning");
    });

    it("should load enabled skills once when a new session starts", async () => {
      executor.configure(mockConfigStore as never, {
        list: () => [
          {
            id: "list_sessions",
            name: "List Sessions",
            enabled: true,
            description: "List tmux sessions",
            fullPrompt: [
              "# List Sessions",
              "List tmux sessions.",
              "```json",
              "{\"type\":\"object\",\"properties\":{}}",
              "```",
            ].join("\n"),
            sourceFile: "tmux/sessions.md",
            sourceOrder: 1,
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-01T00:00:00Z",
          },
          {
            id: "disabled_skill",
            name: "Disabled Skill",
            enabled: false,
            description: "Disabled",
            fullPrompt: "Disabled",
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-01T00:00:00Z",
          },
        ],
      });
      const output = vi.fn();
      executor.on("output", output);

      await executor.startSession();
      const client = dashScopeClientMocks.instances[0]!;

      expect(client.connect).toHaveBeenCalledWith(
        expect.objectContaining({
          instructions: expect.stringContaining("Skill: list_sessions"),
          tools: [
            expect.objectContaining({
              type: "function",
              function: expect.objectContaining({
                name: "list_sessions",
                parameters: { type: "object", properties: {} },
              }),
            }),
          ],
        }),
      );
      expect(JSON.stringify(client.connect.mock.calls[0]?.[0])).not.toContain("disabled_skill");

      client._emit("message", {
        type: "response.done",
        response: {
          usage: {
            input_tokens: 100,
            output_tokens: 20,
            total_tokens: 120,
            input_tokens_details: { cached_tokens: 30 },
          },
        },
      });
      client._emit("message", {
        type: "response.done",
        response: {
          usage: {
            input_tokens: 40,
            output_tokens: 10,
            total_tokens: 50,
            input_tokens_details: { cached_tokens: 5 },
          },
        },
      });

      const usageEvents = output.mock.calls
        .map((call) => call[0])
        .filter((event) => event.type === "token_usage");
      expect(usageEvents[0]!.usage.skillTokens).toBeGreaterThan(0);
      expect(usageEvents[0]!.usage.cacheReadTokens).toBe(30);
      expect(usageEvents[1]!.usage.skillTokens).toBe(0);
      expect(usageEvents[1]!.usage.cacheReadTokens).toBe(5);
    });

    it("should convert DashScope function calls into voice intents", async () => {
      executor.configure(mockConfigStore as never);
      const output = vi.fn();
      executor.on("output", output);

      await executor.startSession();
      const client = dashScopeClientMocks.instances[0]!;

      client._emit("message", {
        type: "response.done",
        response: {
          output: [
            {
              type: "function_call",
              name: "delete_session",
              arguments: "{\"target_name\":\"local\",\"session\":\"old\"}",
            },
          ],
          usage: { input_tokens: 8, output_tokens: 3, total_tokens: 11 },
        },
      });

      expect(output).toHaveBeenCalledWith({
        type: "intent_received",
        skill: "delete_session",
        params: { target_name: "local", session: "old" },
        confirmationRequired: true,
        confirmationId: "random16hex",
      });
      expect(output).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: "transcript_corrected" }),
      );
    });

    it("should require confirmation for agent prompt execution skills", async () => {
      executor.configure(mockConfigStore as never);
      const output = vi.fn();
      executor.on("output", output);

      await executor.startSession();
      const client = dashScopeClientMocks.instances[0]!;

      client._emit("message", {
        type: "response.function_call_arguments.done",
        name: "run_codex_prompt",
        call_id: "call-codex",
        arguments: "{\"prompt\":\"fix the failing test\"}",
      });

      expect(output).toHaveBeenCalledWith({
        type: "intent_received",
        skill: "run_codex_prompt",
        params: { prompt: "fix the failing test" },
        confirmationRequired: true,
        callId: "call-codex",
        confirmationId: "random16hex",
      });
    });

    it("should include function call ids in intents and dedupe repeated events", async () => {
      executor.configure(mockConfigStore as never);
      const output = vi.fn();
      executor.on("output", output);

      await executor.startSession();
      const client = dashScopeClientMocks.instances[0]!;

      client._emit("message", {
        type: "response.function_call_arguments.done",
        name: "list_sessions",
        call_id: "call-1",
        arguments: "{\"target_name\":\"local\"}",
      });
      client._emit("message", {
        type: "response.done",
        response: {
          output: [
            {
              type: "function_call",
              name: "list_sessions",
              call_id: "call-1",
              arguments: "{\"target_name\":\"local\"}",
            },
          ],
        },
      });

      expect(output).toHaveBeenCalledTimes(1);
      expect(output).toHaveBeenCalledWith({
        type: "intent_received",
        skill: "list_sessions",
        params: { target_name: "local" },
        confirmationRequired: false,
        callId: "call-1",
      });
      expect(output).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: "transcript_corrected" }),
      );
    });

    it("should send tool results back as function call output and request a response", async () => {
      executor.configure(mockConfigStore as never);

      await executor.startSession();
      const client = dashScopeClientMocks.instances[0]!;

      executor.sendMessage({
        type: "tool_result",
        skill: "list_sessions",
        callId: "call-1",
        output: {
          targetName: "local",
          count: 2,
          sessions: [
            { name: "emux", attached: false, windowCount: 1 },
            { name: "toa", attached: true, windowCount: 2 },
          ],
        },
      });

      expect(client.send).toHaveBeenCalledWith({
        type: "conversation.item.create",
        item: {
          type: "function_call_output",
          call_id: "call-1",
          output: JSON.stringify({
            skill: "list_sessions",
            success: true,
            data: {
              targetName: "local",
              count: 2,
              sessions: [
                { name: "emux", attached: false, windowCount: 1 },
                { name: "toa", attached: true, windowCount: 2 },
              ],
            },
          }),
        },
      });
      expect(client.createResponse).toHaveBeenCalledOnce();
    });
  });

  describe("secret-safe IPC", () => {
    it("should never expose raw API key", () => {
      executor.configure(mockConfigStore as never);
      const config = executor.getConfig();
      expect(config).not.toHaveProperty("dashscopeApiKey");
      expect(config).toHaveProperty("dashscopeApiKeyConfigured");
    });

    it("should return boolean flag, not key value", () => {
      executor.configure(mockConfigStore as never);
      const config = executor.getConfig();
      expect(config).not.toBeNull();
      expect(typeof config!.dashscopeApiKeyConfigured).toBe("boolean");
    });
  });

  describe("listener cleanup", () => {
    it("should clear client reference after stopSession", async () => {
      executor.configure(mockConfigStore as never);
      await executor.startSession();

      const clientBeforeStop = (executor as unknown as { client: unknown }).client;
      expect(clientBeforeStop).not.toBeNull();

      await executor.stopSession();

      const clientAfterStop = (executor as unknown as { client: unknown }).client;
      expect(clientAfterStop).toBeNull();
    });

    it("should have zero listener count on executor after stopSession", async () => {
      executor.configure(mockConfigStore as never);
      executor.on("output", vi.fn());
      executor.on("error", vi.fn());

      await executor.startSession();
      await executor.stopSession();

      expect(executor.listenerCount("output")).toBe(0);
      expect(executor.listenerCount("error")).toBe(0);
    });
  });
});

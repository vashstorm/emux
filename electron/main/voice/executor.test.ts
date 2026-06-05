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
    close: vi.fn(),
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
        usage: { inputTokens: 3, outputTokens: 4, totalTokens: 7 },
      });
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
});

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const MockWebSocket = vi.hoisted(() => vi.fn());

vi.mock("ws", () => ({
  default: MockWebSocket,
}));

const createMockWebSocket = () => {
  const listeners: Record<string, ((...args: unknown[]) => void)[]> = {
    open: [],
    close: [],
    error: [],
    message: [],
  };

  const mockWs = {
    readyState: 0,
    binaryType: "arraybuffer" as string,
    OPEN: 0,
    CLOSED: 3,
    addEventListener: vi.fn((event: string, callback: (...args: unknown[]) => void) => {
      if (!listeners[event]) {
        listeners[event] = [];
      }
      listeners[event].push(callback);
    }),
    removeEventListener: vi.fn(),
    send: vi.fn(),
    close: vi.fn(),
    _trigger: (event: string, data?: unknown) => {
      listeners[event]?.forEach((cb) => cb(data));
    },
    _setReadyState: (state: number) => {
      mockWs.readyState = state;
    },
  };

  return mockWs;
};

describe("client.ts", () => {
  let mockWs: ReturnType<typeof createMockWebSocket>;

  beforeEach(() => {
    mockWs = createMockWebSocket();
    mockWs.OPEN = 1;
    mockWs._setReadyState(1);
    (MockWebSocket as ReturnType<typeof vi.fn> & { OPEN?: number }).OPEN = 1;
    MockWebSocket.mockImplementation(() => mockWs);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("DashScopeClient", () => {
    it("should export DashScopeClient class", async () => {
      const { DashScopeClient } = await import("./client.js");
      expect(DashScopeClient).toBeDefined();
      expect(typeof DashScopeClient).toBe("function");
    });

    it("should have connect, send, sendAudio, sendText, and close methods", async () => {
      const { DashScopeClient } = await import("./client.js");
      const client = new DashScopeClient();
      expect(client.connect).toBeDefined();
      expect(typeof client.connect).toBe("function");
      expect(client.send).toBeDefined();
      expect(typeof client.send).toBe("function");
      expect(client.sendAudio).toBeDefined();
      expect(typeof client.sendAudio).toBe("function");
      expect(client.sendText).toBeDefined();
      expect(typeof client.sendText).toBe("function");
      expect(client.close).toBeDefined();
      expect(typeof client.close).toBe("function");
    });

    it("should have connected and readyState properties", async () => {
      const { DashScopeClient } = await import("./client.js");
      const client = new DashScopeClient();
      expect(client.connected).toBe(false);
      expect(client.readyState).toBeDefined();
    });

    it("should emit events from EventEmitter", async () => {
      const { DashScopeClient } = await import("./client.js");
      const client = new DashScopeClient();
      const callback = vi.fn();
      client.on("test", callback);
      client.emit("test", "data");
      expect(callback).toHaveBeenCalledWith("data");
    });

    it("should reject websocket errors without requiring an error listener", async () => {
      const { DashScopeClient } = await import("./client.js");
      const client = new DashScopeClient();
      const promise = client.connect({
        apiKey: "test-key",
        endpoint: "wss://dashscope.aliyuncs.com/api-ws/v1/realtime",
        model: "qwen3.5-omni-flash-realtime",
      });

      expect(() => {
        (mockWs as unknown as { onerror: (event: { message: string }) => void }).onerror({
          message: "network failed",
        });
      }).not.toThrow();
      await expect(promise).rejects.toThrow("network failed");
    });

    it("should not reconnect after initial handshake errors", async () => {
      const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
      const { DashScopeClient } = await import("./client.js");
      const client = new DashScopeClient();
      const promise = client.connect({
        apiKey: "test-key",
        endpoint: "wss://dashscope.aliyuncs.com/api-ws/v1/realtime",
        model: "qwen3.5-omni-flash-realtime",
      });

      (mockWs as unknown as { onerror: (event: { message: string }) => void }).onerror({
        message: "Connection was closed before it was established.",
      });
      (mockWs as unknown as { onclose: (event: { code: number }) => void }).onclose({
        code: 1006,
      });

      await expect(promise).rejects.toThrow("DashScope connection failed");
      expect(setTimeoutSpy).not.toHaveBeenCalled();
      setTimeoutSpy.mockRestore();
    });

    it("should authenticate during websocket handshake and configure realtime session", async () => {
      const { DashScopeClient } = await import("./client.js");
      const client = new DashScopeClient();
      const promise = client.connect({
        apiKey: "test-key",
        endpoint: "wss://dashscope.aliyuncs.com/api-ws/v1/realtime",
        model: "qwen3.5-omni-flash-realtime",
        voice: "Cherry",
        vadEnabled: true,
        vadThreshold: 0.4,
      });

      (mockWs as unknown as { onopen: () => void }).onopen();
      await promise;

      expect(MockWebSocket).toHaveBeenCalledWith(
        "wss://dashscope.aliyuncs.com/api-ws/v1/realtime?model=qwen3.5-omni-flash-realtime",
        { headers: { Authorization: "Bearer test-key" } },
      );
      expect(mockWs.send).toHaveBeenCalledWith(
        expect.stringContaining('"type":"session.update"'),
      );
      expect(mockWs.send).toHaveBeenCalledWith(
        expect.stringContaining('"input_audio_transcription"'),
      );
    });

    it("should include instructions and tools in the initial session update", async () => {
      const { DashScopeClient } = await import("./client.js");
      const client = new DashScopeClient();
      const promise = client.connect({
        apiKey: "test-key",
        endpoint: "wss://dashscope.aliyuncs.com/api-ws/v1/realtime",
        model: "qwen3.5-omni-flash-realtime",
        instructions: "Use Emux skills.",
        tools: [
          {
            type: "function",
            function: {
              name: "list_sessions",
              description: "List tmux sessions",
              parameters: { type: "object", properties: {} },
            },
          },
        ],
      });

      (mockWs as unknown as { onopen: () => void }).onopen();
      await promise;

      expect(mockWs.send).toHaveBeenCalledWith(
        expect.stringContaining('"instructions":"Use Emux skills."'),
      );
      expect(mockWs.send).toHaveBeenCalledWith(
        expect.stringContaining('"name":"list_sessions"'),
      );
    });

    it("should send audio and typed text using DashScope realtime events", async () => {
      const { DashScopeClient } = await import("./client.js");
      const client = new DashScopeClient();
      const promise = client.connect({
        apiKey: "test-key",
        endpoint: "wss://dashscope.aliyuncs.com/api-ws/v1/realtime",
        model: "qwen3.5-omni-flash-realtime",
      });
      (mockWs as unknown as { onopen: () => void }).onopen();
      await promise;
      mockWs.send.mockClear();

      client.sendAudio(new Uint8Array([1, 2, 3]));
      client.sendText("show sessions");

      expect(mockWs.send).toHaveBeenNthCalledWith(
        1,
        JSON.stringify({ type: "input_audio_buffer.append", audio: "AQID" }),
      );
      expect(mockWs.send).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining('"type":"conversation.item.create"'),
      );
      expect(mockWs.send).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining('"text":"show sessions"'),
      );
      expect(mockWs.send).toHaveBeenNthCalledWith(
        3,
        JSON.stringify({ type: "response.create" }),
      );
    });
  });

  describe("DashScopeConfig", () => {
    it("should have correct type definition", async () => {
      const { DashScopeConfig } = await import("./client.js");
      const config = {
        apiKey: "test-key",
        endpoint: "wss://dashscope.aliyuncs.com/api-ws/v1/realtime",
        model: "qwen3.5-omni-flash-realtime",
      } as DashScopeConfig;
      expect(config.apiKey).toBe("test-key");
      expect(config.endpoint).toContain("wss://");
      expect(config.model).toBe("qwen3.5-omni-flash-realtime");
    });
  });

  describe("listener cleanup", () => {
    it("should clear messageQueue on close", async () => {
      const { DashScopeClient } = await import("./client.js");
      const client = new DashScopeClient();

      (client as unknown as { messageQueue: unknown[] }).messageQueue.push({ type: "test" });

      client.close();

      expect((client as unknown as { messageQueue: unknown[] }).messageQueue.length).toBe(0);
    });

    it("should have zero EventEmitter listeners after close", async () => {
      const { DashScopeClient } = await import("./client.js");
      const client = new DashScopeClient();

      client.on("test", vi.fn());
      client.on("another", vi.fn());

      expect(client.listenerCount("test")).toBe(1);
      expect(client.listenerCount("another")).toBe(1);

      client.close();

      expect(client.listenerCount("test")).toBe(0);
      expect(client.listenerCount("another")).toBe(0);
    });
  });
});

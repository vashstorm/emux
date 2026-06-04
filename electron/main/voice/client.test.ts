import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.stubGlobal("WebSocket", vi.fn());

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
    (WebSocket as ReturnType<typeof vi.fn>).mockImplementation(() => mockWs as unknown as WebSocket & { readyState: number; close: () => void; addEventListener: () => void; send: () => void; binaryType: string });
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
});
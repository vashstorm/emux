import { describe, test, expect, vi, beforeEach, afterEach } from "vitest"
import { OmniWebSocket } from "./voiceClient.js"

const mockEmuxVoiceApi = () => {
  const handlers: Map<string, (msg: unknown) => void> = new Map()
  return {
    start: vi.fn().mockResolvedValue({ ok: true, data: { sessionId: "voice-session-1", conversationId: "conv-1" } }),
    stop: vi.fn().mockResolvedValue({ ok: true }),
    sendAudioChunk: vi.fn().mockResolvedValue({ ok: true }),
    onOutput: vi.fn((callback: (msg: unknown) => void) => {
      handlers.set("main", callback)
    }),
    offOutput: vi.fn((callback: (msg: unknown) => void) => {
      const handler = handlers.get("main")
      if (handler === callback) {
        handlers.delete("main")
      }
    }),
    _triggerOutput: (msg: unknown) => {
      const handler = handlers.get("main")
      if (handler) handler(msg)
    },
    _handlers: handlers,
  }
}

describe("OmniWebSocket", () => {
  let mockEmux: ReturnType<typeof mockEmuxVoiceApi>

  beforeEach(() => {
    mockEmux = mockEmuxVoiceApi()
    window.emux = {
      voice: mockEmux,
    } as unknown as Window["emux"]
  })

  afterEach(() => {
    Object.defineProperty(window, "emux", {
      writable: true,
      configurable: true,
      value: undefined,
    })
  })

  test("starts voice session via IPC", () => {
    const client = new OmniWebSocket({
      token: "test-token",
      onMessage: vi.fn(),
    })
    client.connect()

    expect(mockEmux.start).toHaveBeenCalled()
  })

  test("calls onOpen when voice session connects", async () => {
    const onOpen = vi.fn()
    const client = new OmniWebSocket({
      token: "test-token",
      onMessage: vi.fn(),
      onOpen,
    })
    client.connect()

    await mockEmux.start.mock.results[0]?.value

    expect(onOpen).toHaveBeenCalled()
  })

  test("dispatches server events to onMessage", async () => {
    const onMessage = vi.fn()
    const client = new OmniWebSocket({
      token: "test-token",
      onMessage,
    })
    client.connect()

    await mockEmux.start.mock.results[0]?.value

    mockEmux._triggerOutput({ type: "transcript_delta", text: "hello" })

    expect(onMessage).toHaveBeenCalledWith({ type: "transcript_delta", text: "hello" })
  })

  test("calls onOpen when connected event received", async () => {
    const onOpen = vi.fn()
    const client = new OmniWebSocket({
      token: "test-token",
      onMessage: vi.fn(),
      onOpen,
    })
    client.connect()

    await mockEmux.start.mock.results[0]?.value

    mockEmux._triggerOutput({ type: "connected" })

    expect(onOpen).toHaveBeenCalled()
  })

  test("sends audio frame via IPC", async () => {
    const client = new OmniWebSocket({
      token: "test-token",
      onMessage: vi.fn(),
    })
    client.connect()

    await mockEmux.start.mock.results[0]?.value

    client.send({ type: "audio_frame", pcm16Base64: "abc123", sampleRate: 16000 })

    expect(mockEmux.sendAudioChunk).toHaveBeenCalled()
  })

  test("queues messages when not connected", () => {
    const client = new OmniWebSocket({
      token: "test-token",
      onMessage: vi.fn(),
    })

    client.send({ type: "audio_frame", pcm16Base64: "xyz", sampleRate: 16000 })
    client.connect()

    expect(mockEmux.sendAudioChunk).not.toHaveBeenCalled()
  })

  test("does not send after close", async () => {
    const client = new OmniWebSocket({
      token: "test-token",
      onMessage: vi.fn(),
    })
    client.connect()

    await mockEmux.start.mock.results[0]?.value

    client.close()

    client.send({ type: "audio_frame", pcm16Base64: "xyz", sampleRate: 16000 })
    expect(mockEmux.sendAudioChunk).not.toHaveBeenCalled()
  })

  test("isConnected returns false before connect", () => {
    const client = new OmniWebSocket({
      token: "test-token",
      onMessage: vi.fn(),
    })

    expect(client.isConnected()).toBe(false)
  })

  test("isConnected returns true after connect", async () => {
    const client = new OmniWebSocket({
      token: "test-token",
      onMessage: vi.fn(),
    })
    client.connect()

    await mockEmux.start.mock.results[0]?.value

    expect(client.isConnected()).toBe(true)
  })

  test("stops voice session on close", async () => {
    const client = new OmniWebSocket({
      token: "test-token",
      onMessage: vi.fn(),
    })
    client.connect()

    await mockEmux.start.mock.results[0]?.value

    client.close()
    expect(mockEmux.stop).toHaveBeenCalled()
  })

  test("calls onError when start fails", async () => {
    mockEmux.start.mockResolvedValueOnce({ ok: false, error: { code: "unauthorized", message: "No API key" } })
    const onError = vi.fn()
    const client = new OmniWebSocket({
      token: "test-token",
      onMessage: vi.fn(),
      onError,
    })
    client.connect()

    await mockEmux.start.mock.results[0]?.value

    expect(onError).toHaveBeenCalled()
  })
})

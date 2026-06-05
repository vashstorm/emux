import { describe, test, expect, vi, beforeEach, afterEach } from "vitest"
import { TerminalIpcClient, TerminalWebSocket } from "./websocket.js"

const mockEmuxTerminalApi = () => {
  const handlers = new Set<(msg: unknown) => void>()
  return {
    attach: vi.fn().mockResolvedValue({ ok: true, data: { sessionId: "session-1", target: "pane:%1" } }),
    input: vi.fn().mockResolvedValue({ ok: true }),
    resize: vi.fn().mockResolvedValue({ ok: true }),
    close: vi.fn().mockResolvedValue({ ok: true }),
    onOutput: vi.fn((callback: (msg: unknown) => void) => {
      handlers.add(callback)
    }),
    offOutput: vi.fn((callback: (msg: unknown) => void) => {
      handlers.delete(callback)
    }),
    _triggerOutput: (msg: unknown) => {
      for (const handler of handlers) handler(msg)
    },
    _handlers: handlers,
  }
}

describe("TerminalIpcClient", () => {
  let mockEmux: ReturnType<typeof mockEmuxTerminalApi>

  beforeEach(() => {
    mockEmux = mockEmuxTerminalApi()
    window.emux = {
      terminal: mockEmux,
    } as unknown as Window["emux"]
  })

  afterEach(() => {
    Object.defineProperty(window, "emux", {
      writable: true,
      configurable: true,
      value: undefined,
    })
  })

  function createClient(overrides?: Partial<ConstructorParameters<typeof TerminalIpcClient>[0]>) {
    return new TerminalIpcClient({
      targetName: "conn-1",
      session: "dev",
      window: "win-1",
      pane: "%1",
      token: "secret",
      onMessage: vi.fn(),
      ...overrides,
    })
  }

  test("attaches to terminal session via IPC", () => {
    const client = createClient()
    client.connect()

    expect(mockEmux.attach).toHaveBeenCalledWith("conn-1", "dev:win-1.%1", undefined, undefined)
  })

  test("attaches with terminal dimensions", () => {
    const client = createClient({ rows: 40, cols: 120 })
    client.connect()

    expect(mockEmux.attach).toHaveBeenCalledWith("conn-1", "dev:win-1.%1", 120, 40)
  })

  test("constructs window target correctly", () => {
    const client = new TerminalIpcClient({
      targetName: "conn-1",
      session: "dev",
      window: "@1",
      token: "secret",
      onMessage: vi.fn(),
    })
    client.connect()

    expect(mockEmux.attach).toHaveBeenCalledWith("conn-1", "dev:@1", undefined, undefined)
  })

  test("constructs pane target with the session when no window is selected", () => {
    const client = new TerminalIpcClient({
      targetName: "conn-1",
      session: "dev",
      pane: "%2",
      token: "secret",
      onMessage: vi.fn(),
    })
    client.connect()

    expect(mockEmux.attach).toHaveBeenCalledWith("conn-1", "dev.%2", undefined, undefined)
  })

  test("constructs session target correctly when no window/pane", () => {
    const client = new TerminalIpcClient({
      targetName: "conn-1",
      session: "dev",
      token: "secret",
      onMessage: vi.fn(),
    })
    client.connect()

    expect(mockEmux.attach).toHaveBeenCalledWith("conn-1", "session:dev", undefined, undefined)
  })

  test("calls onOpen when connection succeeds", async () => {
    const onOpen = vi.fn()
    const client = createClient({ onOpen })
    client.connect()

    await mockEmux.attach.mock.results[0]?.value

    expect(onOpen).toHaveBeenCalled()
  })

  test("registers onOutput handler", async () => {
    const onMessage = vi.fn()
    const client = createClient({ onMessage })
    client.connect()

    await mockEmux.attach.mock.results[0]?.value

    mockEmux._triggerOutput({ type: "output", data: "hello" })

    expect(onMessage).toHaveBeenCalledWith({ type: "output", data: "hello" })
  })

  test("ignores output for a different terminal session", async () => {
    const onMessage = vi.fn()
    const client = createClient({ onMessage })
    client.connect()

    await mockEmux.attach.mock.results[0]?.value

    mockEmux._triggerOutput({ type: "output", data: "other", sessionId: "session-2" })
    mockEmux._triggerOutput({ type: "output", data: "mine", sessionId: "session-1" })

    expect(onMessage).toHaveBeenCalledTimes(1)
    expect(onMessage).toHaveBeenCalledWith({
      type: "output",
      data: "mine",
      sessionId: "session-1",
    })
  })

  test("queues pre-attach output and only flushes messages for the attached session", async () => {
    let resolveAttach:
      | ((result: { ok: true; data: { sessionId: string; target: string } }) => void)
      | null = null
    mockEmux.attach.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveAttach = resolve
      }),
    )
    const onMessage = vi.fn()
    const client = createClient({ onMessage })

    client.connect()
    mockEmux._triggerOutput({ type: "output", data: "old", sessionId: "old-session" })
    mockEmux._triggerOutput({ type: "output", data: "ready", sessionId: "session-1" })

    expect(onMessage).not.toHaveBeenCalled()

    resolveAttach!({ ok: true, data: { sessionId: "session-1", target: "pane:%1" } })
    await mockEmux.attach.mock.results[0]?.value

    expect(onMessage).toHaveBeenCalledTimes(1)
    expect(onMessage).toHaveBeenCalledWith({
      type: "output",
      data: "ready",
      sessionId: "session-1",
    })
  })

  test("sends input via IPC", async () => {
    const client = createClient()
    client.connect()

    await mockEmux.attach.mock.results[0]?.value

    client.send({ type: "input", data: "ls\n" })

    expect(mockEmux.input).toHaveBeenCalledWith("session-1", "ls\n")
  })

  test("sends resize via IPC", async () => {
    const client = createClient()
    client.connect()

    await mockEmux.attach.mock.results[0]?.value

    client.send({ type: "resize", cols: 80, rows: 24 })

    expect(mockEmux.resize).toHaveBeenCalledWith("session-1", 80, 24)
  })

  test("does not send when not connected", () => {
    const client = createClient()
    client.send({ type: "input", data: "ls\n" })

    expect(mockEmux.input).not.toHaveBeenCalled()
  })

  test("close sends close IPC without reporting an unexpected close", async () => {
    const onClose = vi.fn()
    const client = createClient({ onClose })
    client.connect()

    await mockEmux.attach.mock.results[0]?.value

    client.close()

    expect(mockEmux.close).toHaveBeenCalledWith("session-1")
    expect(onClose).not.toHaveBeenCalled()
  })

  test("close removes output listener", async () => {
    const client = createClient()
    client.connect()

    await mockEmux.attach.mock.results[0]?.value

    client.close()

    expect(mockEmux.offOutput).toHaveBeenCalled()
  })

  test("reports remote terminal close", async () => {
    const onClose = vi.fn()
    const client = createClient({ onClose })
    client.connect()

    await mockEmux.attach.mock.results[0]?.value

    mockEmux._triggerOutput({ type: "close", sessionId: "session-1" })

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(client.isConnected()).toBe(false)
  })

  test("isConnected returns false before connect", () => {
    const client = createClient()

    expect(client.isConnected()).toBe(false)
  })

  test("isConnected returns true after connect", async () => {
    const client = createClient()
    client.connect()

    await mockEmux.attach.mock.results[0]?.value

    expect(client.isConnected()).toBe(true)
  })

  test("isConnected returns false after close", async () => {
    const client = createClient()
    client.connect()

    await mockEmux.attach.mock.results[0]?.value

    client.close()

    expect(client.isConnected()).toBe(false)
  })

  test("calls onError when attach fails", async () => {
    mockEmux.attach.mockResolvedValueOnce({ ok: false, error: { code: "not_found", message: "Session not found" } })
    const onError = vi.fn()
    const client = createClient({ onError })
    client.connect()

    await mockEmux.attach.mock.results[0]?.value

    expect(onError).toHaveBeenCalled()
    const errorArg = onError.mock.calls[0]![0]
    expect(errorArg.target).toBe("ipc")
  })

  test("does nothing when connect called after close", () => {
    const client = createClient()
    client.close()
    client.connect()

    expect(mockEmux.attach).not.toHaveBeenCalled()
  })

  test("closes remote session when attach resolves after client close", async () => {
    let resolveAttach:
      | ((result: { ok: true; data: { sessionId: string; target: string } }) => void)
      | null = null
    mockEmux.attach.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveAttach = resolve
      }),
    )
    const onOpen = vi.fn()
    const onClose = vi.fn()
    const client = createClient({ onOpen, onClose })

    client.connect()
    client.close()
    resolveAttach!({ ok: true, data: { sessionId: "late-session", target: "pane:%1" } })
    await mockEmux.attach.mock.results[0]?.value

    expect(mockEmux.close).toHaveBeenCalledWith("late-session")
    expect(onOpen).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe("TerminalWebSocket alias", () => {
  test("TerminalWebSocket is an alias for TerminalIpcClient", () => {
    expect(TerminalWebSocket).toBe(TerminalIpcClient)
  })
})

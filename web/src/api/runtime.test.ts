import { describe, test, expect, beforeEach, afterEach, vi } from "vitest"
import { getAuthToken, getBaseUrl, getRuntimeFlags, getWebSocketUrl } from "./runtime.js"

const originalMediaDevicesDescriptor = Object.getOwnPropertyDescriptor(navigator, "mediaDevices")

function restoreMediaDevices(): void {
  if (originalMediaDevicesDescriptor) {
    Object.defineProperty(navigator, "mediaDevices", originalMediaDevicesDescriptor)
    return
  }

  Reflect.deleteProperty(navigator, "mediaDevices")
}

describe("runtime", () => {
  beforeEach(() => {
    delete window.emux
    restoreMediaDevices()
    sessionStorage.clear()
  })

  afterEach(() => {
    delete window.emux
    restoreMediaDevices()
    sessionStorage.clear()
  })

  test("returns empty baseUrl in web mode", () => {
    expect(getBaseUrl()).toBe("")
  })

  test("returns null auth token in web mode", () => {
    sessionStorage.clear()
    expect(getAuthToken()).toBeNull()
  })

  test("uses same-origin defaults for WebSocket URL in web mode", () => {
    const query = new URLSearchParams({ token: "web-token" })

    expect(getWebSocketUrl("/api/terminal", query)).toBe(
      `ws://${window.location.host}/api/terminal?token=web-token`,
    )
  })

test("detects window.emux as Electron runtime", () => {
    window.emux = {
      config: { get: async () => ({ ok: true, data: {} }), update: async () => ({ ok: true, data: {} }) },
      connections: {
        list: async () => ({ ok: true, data: { data: [] } }),
        create: async () => ({ ok: true, data: {} }),
        get: async () => ({ ok: true, data: {} }),
        update: async () => ({ ok: true, data: {} }),
        delete: async () => ({ ok: true, data: undefined }),
        health: async () => ({ ok: true, data: {} }),
        listHealth: async () => ({ ok: true, data: [] }),
      },
      sessions: {
        list: async () => ({ ok: true, data: { data: [] } }),
        create: async () => ({ ok: true, data: {} }),
        delete: async () => ({ ok: true, data: undefined }),
        rename: async () => ({ ok: true, data: {} }),
        analyze: async () => ({ ok: true, data: {} }),
      },
      windows: {
        list: async () => ({ ok: true, data: { data: [] } }),
        create: async () => ({ ok: true, data: {} }),
        delete: async () => ({ ok: true, data: undefined }),
        rename: async () => ({ ok: true, data: undefined }),
      },
      panes: {
        list: async () => ({ ok: true, data: { data: [] } }),
        split: async () => ({ ok: true, data: {} }),
        delete: async () => ({ ok: true, data: undefined }),
        sendKeys: async () => ({ ok: true, data: undefined }),
        capture: async () => ({ ok: true, data: { output: "" } }),
        clear: async () => ({ ok: true, data: undefined }),
      },
      projects: {
        list: async () => ({ ok: true, data: { data: [] } }),
        create: async () => ({ ok: true, data: {} }),
        get: async () => ({ ok: true, data: {} }),
        update: async () => ({ ok: true, data: {} }),
        delete: async () => ({ ok: true, data: undefined }),
        launch: async () => ({ ok: true, data: {} }),
        syncFromTmux: async () => ({ ok: true, data: {} }),
        generateAiHtml: async () => ({ ok: true, data: {} }),
      },
      skills: {
        list: async () => ({ ok: true, data: { data: [] } }),
        create: async () => ({ ok: true, data: {} }),
        get: async () => ({ ok: true, data: {} }),
        update: async () => ({ ok: true, data: {} }),
        delete: async () => ({ ok: true, data: undefined }),
      },
      logs: {
        errors: { get: async () => ({ ok: true, data: { lines: [] } }), clear: async () => ({ ok: true, data: undefined }) },
        ai: { get: async () => ({ ok: true, data: { data: [], nextCursor: null } }), clear: async () => ({ ok: true, data: undefined }), stats: async () => ({ ok: true, data: { data: [], summary: {} } }), statsCleanup: async () => ({ ok: true, data: { deleted: 0 } }) },
      },
      voice: {
        history: async () => ({ ok: true, data: { data: [] } }),
        historyClear: async () => ({ ok: true, data: { data: [] } }),
        start: async () => ({ ok: true, data: { sessionId: "sess1", conversationId: "conv1" } }),
        stop: async () => ({ ok: true }),
        sendAudioChunk: async () => ({ ok: true }),
        sendText: async () => ({ ok: true }),
        sendMessage: async () => ({ ok: true }),
        requestMicrophoneAccess: async () => ({ ok: true, data: { granted: true } }),
        openMicrophoneSettings: async () => ({ ok: true, data: { opened: true } }),
        onOutput: () => {},
        offOutput: () => {},
      },
      terminal: {
        attach: async () => ({ ok: true, data: { sessionId: "term1", target: "local" } }),
        input: async () => ({ ok: true }),
        resize: async () => ({ ok: true }),
        close: async () => ({ ok: true }),
        onOutput: () => {},
        offOutput: () => {},
      },
      app: { ready: async () => ({ ok: true, data: undefined }), quit: async () => ({ ok: true, data: undefined }), getVersion: async () => ({ ok: true, data: { version: "1.0.0" } }) },
    }

    expect(getRuntimeFlags().isElectron).toBe(true)
  })

  test("reports runtime and voice availability flags", () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: undefined,
    })

    expect(getRuntimeFlags()).toEqual({ isElectron: false, omniAvailable: false })

    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn() } as unknown as MediaDevices,
    })

    expect(getRuntimeFlags()).toEqual({ isElectron: false, omniAvailable: true })
  })

  test("detects both Electron and voice when available", () => {
    window.emux = {
      config: { get: async () => ({ ok: true, data: {} }), update: async () => ({ ok: true, data: {} }) },
      connections: {
        list: async () => ({ ok: true, data: { data: [] } }),
        create: async () => ({ ok: true, data: {} }),
        get: async () => ({ ok: true, data: {} }),
        update: async () => ({ ok: true, data: {} }),
        delete: async () => ({ ok: true, data: undefined }),
        health: async () => ({ ok: true, data: {} }),
        listHealth: async () => ({ ok: true, data: [] }),
      },
      sessions: {
        list: async () => ({ ok: true, data: { data: [] } }),
        create: async () => ({ ok: true, data: {} }),
        delete: async () => ({ ok: true, data: undefined }),
        rename: async () => ({ ok: true, data: {} }),
        analyze: async () => ({ ok: true, data: {} }),
      },
      windows: {
        list: async () => ({ ok: true, data: { data: [] } }),
        create: async () => ({ ok: true, data: {} }),
        delete: async () => ({ ok: true, data: undefined }),
        rename: async () => ({ ok: true, data: undefined }),
      },
      panes: {
        list: async () => ({ ok: true, data: { data: [] } }),
        split: async () => ({ ok: true, data: {} }),
        delete: async () => ({ ok: true, data: undefined }),
        sendKeys: async () => ({ ok: true, data: undefined }),
        capture: async () => ({ ok: true, data: { output: "" } }),
        clear: async () => ({ ok: true, data: undefined }),
      },
      projects: {
        list: async () => ({ ok: true, data: { data: [] } }),
        create: async () => ({ ok: true, data: {} }),
        get: async () => ({ ok: true, data: {} }),
        update: async () => ({ ok: true, data: {} }),
        delete: async () => ({ ok: true, data: undefined }),
        launch: async () => ({ ok: true, data: {} }),
        syncFromTmux: async () => ({ ok: true, data: {} }),
        generateAiHtml: async () => ({ ok: true, data: {} }),
      },
      skills: {
        list: async () => ({ ok: true, data: { data: [] } }),
        create: async () => ({ ok: true, data: {} }),
        get: async () => ({ ok: true, data: {} }),
        update: async () => ({ ok: true, data: {} }),
        delete: async () => ({ ok: true, data: undefined }),
      },
      logs: {
        errors: { get: async () => ({ ok: true, data: { lines: [] } }), clear: async () => ({ ok: true, data: undefined }) },
        ai: { get: async () => ({ ok: true, data: { data: [], nextCursor: null } }), clear: async () => ({ ok: true, data: undefined }), stats: async () => ({ ok: true, data: { data: [], summary: {} } }), statsCleanup: async () => ({ ok: true, data: { deleted: 0 } }) },
      },
      voice: {
        history: async () => ({ ok: true, data: { data: [] } }),
        historyClear: async () => ({ ok: true, data: { data: [] } }),
        start: async () => ({ ok: true, data: { sessionId: "sess1", conversationId: "conv1" } }),
        stop: async () => ({ ok: true }),
        sendAudioChunk: async () => ({ ok: true }),
        sendText: async () => ({ ok: true }),
        sendMessage: async () => ({ ok: true }),
        requestMicrophoneAccess: async () => ({ ok: true, data: { granted: true } }),
        openMicrophoneSettings: async () => ({ ok: true, data: { opened: true } }),
        onOutput: () => {},
        offOutput: () => {},
      },
      terminal: {
        attach: async () => ({ ok: true, data: { sessionId: "term1", target: "local" } }),
        input: async () => ({ ok: true }),
        resize: async () => ({ ok: true }),
        close: async () => ({ ok: true }),
        onOutput: () => {},
        offOutput: () => {},
      },
      app: { ready: async () => ({ ok: true, data: undefined }), quit: async () => ({ ok: true, data: undefined }), getVersion: async () => ({ ok: true, data: { version: "1.0.0" } }) },
    }
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn() } as unknown as MediaDevices,
    })

    expect(getRuntimeFlags()).toEqual({ isElectron: true, omniAvailable: true })
  })

  test("derives secure WebSocket protocol from HTTPS page", () => {
    const originalProtocol = window.location.protocol
    try {
      Object.defineProperty(window.location, "protocol", { value: "https:", writable: true })
    } catch {
      return
    }

    const result = getWebSocketUrl("/api/terminal", new URLSearchParams())

    expect(result).toBe("wss://localhost/api/terminal?")

    Object.defineProperty(window.location, "protocol", { value: originalProtocol, writable: true })
  })
})

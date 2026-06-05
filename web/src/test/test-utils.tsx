import type { ReactElement } from "react"
import { render, type RenderOptions } from "@testing-library/react"
import { vi } from "vitest"
import { AppProvider } from "../state/store.js"

export function renderWithProviders(ui: ReactElement, options?: Omit<RenderOptions, "wrapper">) {
  return render(ui, {
    wrapper: ({ children }) => <AppProvider>{children}</AppProvider>,
    ...options,
  })
}

export function createEmuxApi() {
  const mockFn = vi.fn()
  return {
    config: {
      get: mockFn.mockResolvedValue({ ok: true, data: { schemaVersion: 1, path: ".", server: { bind: "127.0.0.1:7331" }, auth: { token: "" }, tmux: { path: "tmux" }, connections: [], ui: { theme: "dark", windowTheme: "dark", terminalFontSize: 17, terminalFontWeight: "normal" }, intelligence: { enabled: false, providers: [], maxBytes: 1048576, timeoutSec: 30, minSessionIntervalSec: 300, maxConcurrency: 2, cacheTTLSec: 3600 } } }),
      update: mockFn.mockResolvedValue({ ok: true, data: {} }),
    },
    connections: {
      list: mockFn.mockResolvedValue({ ok: true, data: { data: [] } }),
      create: mockFn.mockResolvedValue({ ok: true, data: {} }),
      get: mockFn.mockResolvedValue({ ok: true, data: {} }),
      update: mockFn.mockResolvedValue({ ok: true, data: {} }),
      delete: mockFn.mockResolvedValue({ ok: true }),
      health: mockFn.mockResolvedValue({ ok: true, data: { targetName: "local", status: "online", checkedAt: new Date().toISOString() } }),
      listHealth: mockFn.mockResolvedValue({ ok: true, data: { data: [] } }),
    },
    sessions: {
      list: mockFn.mockResolvedValue({ ok: true, data: { targetName: "local", mode: "local", data: [] } }),
      create: mockFn.mockResolvedValue({ ok: true, data: { targetName: "local", operation: "create_session", status: "ok" } }),
      delete: mockFn.mockResolvedValue({ ok: true, data: {} }),
      rename: mockFn.mockResolvedValue({ ok: true, data: {} }),
      analyze: mockFn.mockResolvedValue({ ok: true, data: {} }),
    },
    windows: {
      list: mockFn.mockResolvedValue({ ok: true, data: { targetName: "local", session: "test", mode: "local", data: [] } }),
      create: mockFn.mockResolvedValue({ ok: true, data: {} }),
      delete: mockFn.mockResolvedValue({ ok: true, data: {} }),
    },
    panes: {
      list: mockFn.mockResolvedValue({ ok: true, data: { targetName: "local", session: "test", window: "@1", mode: "local", data: [] } }),
      split: mockFn.mockResolvedValue({ ok: true, data: {} }),
      delete: mockFn.mockResolvedValue({ ok: true, data: {} }),
    },
    projects: {
      list: mockFn.mockResolvedValue({ ok: true, data: { data: [] } }),
      create: mockFn.mockResolvedValue({ ok: true, data: { id: "p1", name: "test", path: "/tmp", description: "", createdAt: "", updatedAt: "", sessionName: "", status: "stopped", workdir: "", layoutJson: "{}", detailsJson: "{}", progressJson: "{}", aiHtml: "", aiStatus: "idle", aiError: "", lastSyncedAt: null, schemaVersion: 1 } }),
      get: mockFn.mockResolvedValue({ ok: true, data: {} }),
      update: mockFn.mockResolvedValue({ ok: true, data: {} }),
      delete: mockFn.mockResolvedValue({ ok: true }),
      launch: mockFn.mockResolvedValue({ ok: true, data: {} }),
      syncFromTmux: mockFn.mockResolvedValue({ ok: true, data: {} }),
      generateAiHtml: mockFn.mockResolvedValue({ ok: true, data: {} }),
    },
    skills: {
      list: mockFn.mockResolvedValue({ ok: true, data: { data: [] } }),
      create: mockFn.mockResolvedValue({ ok: true, data: {} }),
      get: mockFn.mockResolvedValue({ ok: true, data: {} }),
      update: mockFn.mockResolvedValue({ ok: true, data: {} }),
      delete: mockFn.mockResolvedValue({ ok: true }),
    },
    logs: {
      errors: {
        get: mockFn.mockResolvedValue({ ok: true, data: { enabled: false, path: null, lines: [], truncated: false, maxLines: 1000 } }),
        clear: mockFn.mockResolvedValue({ ok: true }),
      },
      ai: {
        get: mockFn.mockResolvedValue({ ok: true, data: { data: [], nextCursor: null } }),
        clear: mockFn.mockResolvedValue({ ok: true }),
        stats: mockFn.mockResolvedValue({ ok: true, data: { data: [], summary: { totalEvents: 0, totalSuccess: 0, totalError: 0, totalDurationMs: 0, totalPromptTokens: 0, totalCompletionTokens: 0, totalTokens: 0, totalEstimatedCost: 0 } } }),
        statsCleanup: mockFn.mockResolvedValue({ ok: true, data: { deleted: 0 } }),
      },
    },
    voice: {
      history: mockFn.mockResolvedValue({ ok: true, data: { data: [] } }),
      historyClear: mockFn.mockResolvedValue({ ok: true }),
      start: mockFn.mockResolvedValue({ ok: true, data: { sessionId: "sess1", conversationId: "conv1" } }),
      stop: mockFn.mockResolvedValue({ ok: true }),
      sendAudioChunk: mockFn.mockResolvedValue({ ok: true }),
      sendText: mockFn.mockResolvedValue({ ok: true }),
      sendMessage: mockFn.mockResolvedValue({ ok: true }),
      openMicrophoneSettings: mockFn.mockResolvedValue({ ok: true, data: { opened: true } }),
      requestMicrophoneAccess: mockFn.mockResolvedValue({ ok: true, data: { granted: true } }),
      onOutput: vi.fn(),
      offOutput: vi.fn(),
    },
    terminal: {
      attach: mockFn.mockResolvedValue({ ok: true, data: { sessionId: "term1", target: "local" } }),
      input: mockFn.mockResolvedValue({ ok: true }),
      resize: mockFn.mockResolvedValue({ ok: true }),
      close: mockFn.mockResolvedValue({ ok: true }),
      onOutput: vi.fn(),
      offOutput: vi.fn(),
    },
    app: {
      ready: mockFn.mockResolvedValue({ ok: true }),
      quit: mockFn.mockResolvedValue({ ok: true }),
      getVersion: mockFn.mockResolvedValue({ ok: true, data: "1.0.0" }),
    },
  }
}

export interface MockEmuxApi {
  config: {
    get: ReturnType<typeof vi.fn>
    update: ReturnType<typeof vi.fn>
  }
  connections: {
    list: ReturnType<typeof vi.fn>
    create: ReturnType<typeof vi.fn>
    get: ReturnType<typeof vi.fn>
    update: ReturnType<typeof vi.fn>
    delete: ReturnType<typeof vi.fn>
    health: ReturnType<typeof vi.fn>
    listHealth: ReturnType<typeof vi.fn>
  }
  sessions: {
    list: ReturnType<typeof vi.fn>
    create: ReturnType<typeof vi.fn>
    delete: ReturnType<typeof vi.fn>
    rename: ReturnType<typeof vi.fn>
    analyze: ReturnType<typeof vi.fn>
  }
  windows: {
    list: ReturnType<typeof vi.fn>
    create: ReturnType<typeof vi.fn>
    delete: ReturnType<typeof vi.fn>
  }
  panes: {
    list: ReturnType<typeof vi.fn>
    split: ReturnType<typeof vi.fn>
    delete: ReturnType<typeof vi.fn>
  }
  projects: {
    list: ReturnType<typeof vi.fn>
    create: ReturnType<typeof vi.fn>
    get: ReturnType<typeof vi.fn>
    update: ReturnType<typeof vi.fn>
    delete: ReturnType<typeof vi.fn>
    launch: ReturnType<typeof vi.fn>
    syncFromTmux: ReturnType<typeof vi.fn>
    generateAiHtml: ReturnType<typeof vi.fn>
  }
  skills: {
    list: ReturnType<typeof vi.fn>
    create: ReturnType<typeof vi.fn>
    get: ReturnType<typeof vi.fn>
    update: ReturnType<typeof vi.fn>
    delete: ReturnType<typeof vi.fn>
  }
  logs: {
    errors: {
      get: ReturnType<typeof vi.fn>
      clear: ReturnType<typeof vi.fn>
    }
    ai: {
      get: ReturnType<typeof vi.fn>
      clear: ReturnType<typeof vi.fn>
      stats: ReturnType<typeof vi.fn>
      statsCleanup: ReturnType<typeof vi.fn>
    }
  }
  voice: {
    history: ReturnType<typeof vi.fn>
    historyClear: ReturnType<typeof vi.fn>
    start: ReturnType<typeof vi.fn>
    stop: ReturnType<typeof vi.fn>
    sendAudioChunk: ReturnType<typeof vi.fn>
    sendText: ReturnType<typeof vi.fn>
    sendMessage: ReturnType<typeof vi.fn>
    openMicrophoneSettings: ReturnType<typeof vi.fn>
    requestMicrophoneAccess: ReturnType<typeof vi.fn>
    onOutput: ReturnType<typeof vi.fn>
    offOutput: ReturnType<typeof vi.fn>
  }
  terminal: {
    attach: ReturnType<typeof vi.fn>
    input: ReturnType<typeof vi.fn>
    resize: ReturnType<typeof vi.fn>
    close: ReturnType<typeof vi.fn>
    onOutput: ReturnType<typeof vi.fn>
    offOutput: ReturnType<typeof vi.fn>
  }
  app: {
    ready: ReturnType<typeof vi.fn>
    quit: ReturnType<typeof vi.fn>
    getVersion: ReturnType<typeof vi.fn>
  }
}

export function mockEmuxApi(): MockEmuxApi {
  const mockApi = createEmuxApi()
  Object.defineProperty(window, "emux", {
    writable: true,
    configurable: true,
    value: mockApi,
  })
  return mockApi as unknown as MockEmuxApi
}

export * from "@testing-library/react"

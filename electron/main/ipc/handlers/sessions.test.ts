import { describe, it, expect, beforeEach, vi } from "vitest"
import { createSessionsHandlers } from "./sessions.js"
import type { AppState } from "../../app-state.js"
import type { TmuxAdapter } from "../../tmux/adapter.js"
import { TmuxError } from "../../tmux/errors.js"
import { ConfigStore } from "../../config/store.js"

const mockTmuxAdapter = {
  listSessions: vi.fn(),
  newSession: vi.fn(),
  killSession: vi.fn(),
  renameSession: vi.fn(),
  listWindows: vi.fn(),
  capturePane: vi.fn(),
}

const mockConfigStore = {
  snapshot: vi.fn().mockReturnValue({
    connections: [{ targetName: "local", type: "local" }],
  }),
}

describe("Sessions Handlers", () => {
  let appState: AppState

  beforeEach(() => {
    appState = {
      configStore: mockConfigStore as unknown as ConfigStore,
      tmuxAdapter: mockTmuxAdapter as unknown as TmuxAdapter,
      storage: null,
      activeTerminals: new Map(),
      config: null,
      authToken: null,
      serverPort: null,
      isReady: false,
    }
    vi.clearAllMocks()
  })

  describe("sessions:list", () => {
    it("should return sessions list for local connection", async () => {
      const mockSessions = [
        { name: "session1", attached: true },
        { name: "session2", attached: false },
      ]
      mockTmuxAdapter.listSessions.mockResolvedValue(mockSessions)

      const handlers = createSessionsHandlers(appState)
      const result = await handlers["sessions:list"]({ targetName: "local" })

      expect(result.ok).toBe(true)
      expect(result.data.data).toEqual(mockSessions)
      expect(result.data.mode).toBe("local")
    })

    it("should return error for non-local connection", async () => {
      const handlers = createSessionsHandlers(appState)
      const result = await handlers["sessions:list"]({ targetName: "ssh" })

      expect(result.ok).toBe(false)
      expect(result.error.code).toBe("bad_request")
    })

    it("should return error when tmux adapter is null", async () => {
      appState.tmuxAdapter = null

      const handlers = createSessionsHandlers(appState)
      const result = await handlers["sessions:list"]({ targetName: "local" })

      expect(result.ok).toBe(false)
      expect(result.error.code).toBe("tmux_not_found")
    })
  })

  describe("sessions:create", () => {
    it("should create new session", async () => {
      const mockSession = { name: "new-session", attached: false }
      mockTmuxAdapter.newSession.mockResolvedValue(mockSession)

      const handlers = createSessionsHandlers(appState)
      const result = await handlers["sessions:create"]({ targetName: "local", name: "new-session" })

      expect(result.ok).toBe(true)
      expect(result.data.operation).toBe("create")
      expect(result.data.status).toBe("success")
    })

    it("should return error for non-local connection", async () => {
      const handlers = createSessionsHandlers(appState)
      const result = await handlers["sessions:create"]({ targetName: "ssh", name: "test" })

      expect(result.ok).toBe(false)
      expect(result.error.code).toBe("bad_request")
    })
  })

  describe("sessions:delete", () => {
    it("should delete session", async () => {
      mockTmuxAdapter.killSession.mockResolvedValue()

      const handlers = createSessionsHandlers(appState)
      const result = await handlers["sessions:delete"]({ targetName: "local", session: "test-session" })

      expect(result.ok).toBe(true)
      expect(mockTmuxAdapter.killSession).toHaveBeenCalledWith("test-session")
    })

    it("should return not_found error when session not found", async () => {
      mockTmuxAdapter.killSession.mockRejectedValue(new TmuxError("session not found", "not_found" as never))

      const handlers = createSessionsHandlers(appState)
      const result = await handlers["sessions:delete"]({ targetName: "local", session: "missing" })

      expect(result.ok).toBe(false)
      expect(result.error.code).toBe("not_found")
    })
  })

  describe("sessions:rename", () => {
    it("should rename session", async () => {
      mockTmuxAdapter.renameSession.mockResolvedValue()

      const handlers = createSessionsHandlers(appState)
      const result = await handlers["sessions:rename"]({
        targetName: "local",
        session: "old-name",
        newName: "new-name",
      })

      expect(result.ok).toBe(true)
      expect(result.data.operation).toBe("rename")
      expect(mockTmuxAdapter.renameSession).toHaveBeenCalledWith("old-name", "new-name")
    })
  })

  describe("sessions:analyze", () => {
    it("should require storage", async () => {
      const handlers = createSessionsHandlers(appState)
      const result = await handlers["sessions:analyze"]({
        targetName: "local",
        session: "test-session",
      })

      expect(result.ok).toBe(false)
      expect(result.error.code).toBe("bad_request")
      expect(result.error.message).toBe("Storage not initialized")
    })
  })
})

import { describe, it, expect, beforeEach, vi } from "vitest"
import { createConnectionsHandlers } from "./connections.js"
import type { AppState } from "../../app-state.js"
import type { TmuxAdapter } from "../../tmux/adapter.js"
import { TmuxError } from "../../tmux/errors.js"
import { ConfigStore } from "../../config/store.js"

const mockTmuxAdapter = {
  listSessions: vi.fn(),
}

const mockConfigStore = {
  snapshot: vi.fn(),
  update: vi.fn(),
}

describe("Connections Handlers", () => {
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

  describe("connections:list", () => {
    it("should return list of connections", async () => {
      const connections = [
        { targetName: "local", type: "local" },
        { targetName: "dev", type: "local" },
      ]
      mockConfigStore.snapshot.mockReturnValue({ connections })

      const handlers = createConnectionsHandlers(appState)
      const result = await handlers["connections:list"](undefined)

      expect(result.ok).toBe(true)
      expect(result.data.data).toEqual(connections)
    })

    it("should return empty array when no connections", async () => {
      mockConfigStore.snapshot.mockReturnValue({ connections: [] })

      const handlers = createConnectionsHandlers(appState)
      const result = await handlers["connections:list"](undefined)

      expect(result.ok).toBe(true)
      expect(result.data.data).toEqual([])
    })

    it("should return error when config store is null", async () => {
      appState.configStore = null

      const handlers = createConnectionsHandlers(appState)
      const result = await handlers["connections:list"](undefined)

      expect(result.ok).toBe(false)
      expect(result.error.code).toBe("not_found")
    })
  })

  describe("connections:get", () => {
    it("should return connection by name", async () => {
      const connections = [{ targetName: "local", type: "local" }]
      mockConfigStore.snapshot.mockReturnValue({ connections })

      const handlers = createConnectionsHandlers(appState)
      const result = await handlers["connections:get"]({ targetName: "local" })

      expect(result.ok).toBe(true)
      expect(result.data.targetName).toBe("local")
    })

    it("should return not_found when connection not found", async () => {
      mockConfigStore.snapshot.mockReturnValue({ connections: [] })

      const handlers = createConnectionsHandlers(appState)
      const result = await handlers["connections:get"]({ targetName: "missing" })

      expect(result.ok).toBe(false)
      expect(result.error.code).toBe("not_found")
    })
  })

  describe("connections:create", () => {
    it("should create new local connection", async () => {
      mockConfigStore.snapshot.mockReturnValue({ connections: [] })

      const handlers = createConnectionsHandlers(appState)
      const result = await handlers["connections:create"]({ targetName: "new-conn", type: "local" })

      expect(result.ok).toBe(true)
      expect(result.data.targetName).toBe("new-conn")
      expect(result.data.type).toBe("local")
    })

    it("should return error for non-local connection", async () => {
      const handlers = createConnectionsHandlers(appState)
      const result = await handlers["connections:create"]({ targetName: "ssh-conn", type: "ssh" })

      expect(result.ok).toBe(false)
      expect(result.error.code).toBe("bad_request")
    })

    it("should return conflict when connection exists", async () => {
      mockConfigStore.snapshot.mockReturnValue({ connections: [{ targetName: "existing", type: "local" }] })

      const handlers = createConnectionsHandlers(appState)
      const result = await handlers["connections:create"]({ targetName: "existing", type: "local" })

      expect(result.ok).toBe(false)
      expect(result.error.code).toBe("conflict")
    })
  })

  describe("connections:update", () => {
    it("should update existing connection", async () => {
      const connections = [{ targetName: "local", type: "local" }]
      mockConfigStore.snapshot.mockReturnValue({ connections })

      const handlers = createConnectionsHandlers(appState)
      const result = await handlers["connections:update"]({ targetName: "local", type: "local" })

      expect(result.ok).toBe(true)
    })

    it("should return not_found when connection not found", async () => {
      mockConfigStore.snapshot.mockReturnValue({ connections: [] })

      const handlers = createConnectionsHandlers(appState)
      const result = await handlers["connections:update"]({ targetName: "missing", type: "local" })

      expect(result.ok).toBe(false)
      expect(result.error.code).toBe("not_found")
    })
  })

  describe("connections:delete", () => {
    it("should delete connection", async () => {
      const connections = [{ targetName: "to-delete", type: "local" }]
      mockConfigStore.snapshot.mockReturnValue({ connections })

      const handlers = createConnectionsHandlers(appState)
      const result = await handlers["connections:delete"]({ targetName: "to-delete" })

      expect(result.ok).toBe(true)
    })

    it("should return not_found when connection not found", async () => {
      mockConfigStore.snapshot.mockReturnValue({ connections: [] })

      const handlers = createConnectionsHandlers(appState)
      const result = await handlers["connections:delete"]({ targetName: "missing" })

      expect(result.ok).toBe(false)
      expect(result.error.code).toBe("not_found")
    })
  })

  describe("connections:health", () => {
    beforeEach(() => {
      mockConfigStore.snapshot.mockReturnValue({
        connections: [{ targetName: "local", type: "local" }],
      })
    })

    it("should return alive true when tmux is available", async () => {
      mockTmuxAdapter.listSessions.mockResolvedValue([{ name: "test" }])

      const handlers = createConnectionsHandlers(appState)
      const result = await handlers["connections:health"]({ targetName: "local" })

      expect(result.ok).toBe(true)
      expect(result.data.alive).toBe(true)
      expect(mockTmuxAdapter.listSessions).toHaveBeenCalled()
    })

    it("should return error for non-local connection", async () => {
      const handlers = createConnectionsHandlers(appState)
      const result = await handlers["connections:health"]({ targetName: "ssh" })

      expect(result.ok).toBe(false)
      expect(result.error.code).toBe("bad_request")
    })
  })

  describe("connections:listHealth", () => {
    it("should return health for all connections", async () => {
      mockConfigStore.snapshot.mockReturnValue({
        connections: [
          { targetName: "local1", type: "local" },
          { targetName: "local2", type: "local" },
        ],
      })
      mockTmuxAdapter.listSessions.mockResolvedValue([{ name: "test" }])

      const handlers = createConnectionsHandlers(appState)
      const result = await handlers["connections:listHealth"](undefined)

      expect(result.ok).toBe(true)
      expect(result.data).toHaveLength(2)
      expect(result.data[0].alive).toBe(true)
    })
  })
})
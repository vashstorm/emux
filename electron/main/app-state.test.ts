import { describe, it, expect, beforeEach, vi } from "vitest"
import {
  createAppState,
  getAppState,
  setConfigStore,
  setTmuxAdapter,
  setStorage,
  setAppConfig,
} from "./app-state.js"
import { ConfigStore } from "../config/store.js"
import { TmuxAdapter } from "../tmux/adapter.js"

vi.mock("../config/store.js", () => ({
  ConfigStore: vi.fn().mockImplementation(() => ({
    snapshot: vi.fn().mockReturnValue({}),
    getSanitized: vi.fn().mockReturnValue({}),
    getPath: vi.fn().mockReturnValue("/mock/config.jsonc"),
  })),
}))

vi.mock("../tmux/adapter.js", () => ({
  TmuxAdapter: vi.fn().mockImplementation(() => ({
    getPath: vi.fn().mockReturnValue("tmux"),
  })),
}))

describe("AppState", () => {
  beforeEach(() => {
    const state = getAppState()
    state.configStore = null
    state.tmuxAdapter = null
    state.storage = null
    state.activeTerminals.clear()
    state.config = null
    state.authToken = null
    state.serverPort = null
    state.isReady = false
  })

  describe("createAppState", () => {
    it("should create app state with null values", () => {
      const state = createAppState()
      expect(state.config).toBeNull()
      expect(state.configStore).toBeNull()
      expect(state.tmuxAdapter).toBeNull()
      expect(state.storage).toBeNull()
      expect(state.authToken).toBeNull()
      expect(state.serverPort).toBeNull()
      expect(state.isReady).toBe(false)
      expect(state.activeTerminals).toBeInstanceOf(Map)
    })
  })

  describe("getAppState", () => {
    it("should return singleton instance", () => {
      const state1 = getAppState()
      const state2 = getAppState()
      expect(state1).toBe(state2)
    })
  })

  describe("setConfigStore", () => {
    it("should set config store and update config snapshot", () => {
      const state = getAppState()
      const mockStore = {
        snapshot: vi.fn().mockReturnValue({ schemaVersion: 1, path: "/test" }),
        getSanitized: vi.fn().mockReturnValue({ schemaVersion: 1 }),
        getPath: vi.fn().mockReturnValue("/test/config.jsonc"),
      } as unknown as ConfigStore

      setConfigStore(mockStore)

      expect(state.configStore).toBe(mockStore)
      expect(state.config).toEqual({ schemaVersion: 1, path: "/test" })
    })
  })

  describe("setTmuxAdapter", () => {
    it("should set tmux adapter", () => {
      const state = getAppState()
      const mockAdapter = new TmuxAdapter()

      setTmuxAdapter(mockAdapter)

      expect(state.tmuxAdapter).toBe(mockAdapter)
    })
  })

  describe("setStorage", () => {
    it("should set storage connection", () => {
      const state = getAppState()
      const mockDb = {
        close: vi.fn(),
        transaction: vi.fn((fn) => fn()),
      }

      setStorage(mockDb as never)

      expect(state.storage).toBe(mockDb)
    })
  })

  describe("setAppConfig", () => {
    it("should set app config", () => {
      const state = getAppState()
      const config = { schemaVersion: 1, path: "/test" } as never

      setAppConfig(config)

      expect(state.config).toEqual(config)
    })
  })
})
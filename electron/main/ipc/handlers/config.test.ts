import { describe, it, expect, beforeEach, vi } from "vitest"
import { createConfigHandlers } from "./config.js"
import type { AppState } from "../../app-state.js"
import { ConfigStore } from "../../config/store.js"
import { ConfigError, ConfigErrorCode } from "../../config/validation.js"

const mockConfigStore = {
  snapshot: vi.fn(),
  getSanitized: vi.fn(),
  getPath: vi.fn().mockReturnValue("/test/config.jsonc"),
  replace: vi.fn(),
  update: vi.fn(),
  getModTime: vi.fn().mockReturnValue(new Date()),
}

describe("Config Handlers", () => {
  let appState: AppState

  beforeEach(() => {
    appState = {
      configStore: mockConfigStore as unknown as ConfigStore,
      tmuxAdapter: null,
      storage: null,
      activeTerminals: new Map(),
      config: null,
      authToken: null,
      serverPort: null,
      isReady: false,
    }
    vi.clearAllMocks()
  })

  describe("config:get", () => {
    it("should return sanitized config", async () => {
      const mockConfig = {
        schemaVersion: 1,
        path: "/test",
        server: { bind: "127.0.0.1:7331" },
        auth: { token: "", tokenConfigured: true },
        tmux: { path: "tmux" },
        connections: [],
        ui: { theme: "dark", windowTheme: "dark", uiScaleStep: 0.1, terminalFontSize: 14, terminalFontWeight: "normal" },
      }
      mockConfigStore.getSanitized.mockReturnValue(mockConfig)

      const handlers = createConfigHandlers(appState)
      const result = await handlers["config:get"]()

      expect(result.ok).toBe(true)
      expect(result.data).toEqual(mockConfig)
    })

    it("should return error when config store is null", async () => {
      appState.configStore = null

      const handlers = createConfigHandlers(appState)
      const result = await handlers["config:get"]()

      expect(result.ok).toBe(false)
      expect(result.error.code).toBe("not_found")
    })
  })

  describe("config:update", () => {
    it("should update config and return sanitized result", async () => {
      const originalConfig = {
        schemaVersion: 1,
        path: "/test",
        server: { bind: "127.0.0.1:7331" },
        auth: { token: "secret", tokenConfigured: true },
        tmux: { path: "tmux" },
        connections: [],
        ui: { theme: "dark", windowTheme: "dark", uiScaleStep: 0.1, terminalFontSize: 14, terminalFontWeight: "normal" },
        intelligence: { enabled: false, api_key: "", providers: [], maxBytes: 1000000, timeoutSec: 30, minSessionIntervalSec: 300, maxConcurrency: 5, cacheTTLSec: 3600 },
        omni: { enabled: false, dashscope_api_key: "", microphone_disabled: false, voice: "", model: "", endpoint: "", continuous_listening: false, store_raw_audio: false, audit_log_path: "", vad_enabled: false, vad_threshold: 0.5 },
      }
      const updatedConfig = { ...originalConfig, ui: { ...originalConfig.ui, theme: "light" } }
      mockConfigStore.snapshot.mockReturnValue(originalConfig)
      mockConfigStore.getSanitized.mockReturnValue(updatedConfig)
      mockConfigStore.replace.mockResolvedValue()

      const handlers = createConfigHandlers(appState)
      const result = await handlers["config:update"]({ ui: { theme: "light", windowTheme: "dark", uiScaleStep: 0.1, terminalFontSize: 14, terminalFontWeight: "normal" } } as never)

      expect(mockConfigStore.replace).toHaveBeenCalled()
      expect(result.ok).toBe(true)
    })

    it("should return conflict error when config modified externally", async () => {
      const originalConfig = {
        schemaVersion: 1,
        path: "/test",
        server: { bind: "127.0.0.1:7331" },
        auth: { token: "secret", tokenConfigured: true },
        tmux: { path: "tmux" },
        connections: [],
        ui: { theme: "dark", windowTheme: "dark", uiScaleStep: 0.1, terminalFontSize: 14, terminalFontWeight: "normal" },
        intelligence: { enabled: false, api_key: "", providers: [], maxBytes: 1000000, timeoutSec: 30, minSessionIntervalSec: 300, maxConcurrency: 5, cacheTTLSec: 3600 },
        omni: { enabled: false, dashscope_api_key: "", microphone_disabled: false, voice: "", model: "", endpoint: "", continuous_listening: false, store_raw_audio: false, audit_log_path: "", vad_enabled: false, vad_threshold: 0.5 },
      }
      mockConfigStore.snapshot.mockReturnValue(originalConfig)
      mockConfigStore.replace.mockRejectedValue(
        new ConfigError(ConfigErrorCode.ConfigModified, "config file changed on disk")
      )

      const handlers = createConfigHandlers(appState)
      const result = await handlers["config:update"]({ server: { bind: "0.0.0.0:7331" } } as never)

      expect(result.ok).toBe(false)
      expect(result.error.code).toBe("conflict")
    })
  })
})
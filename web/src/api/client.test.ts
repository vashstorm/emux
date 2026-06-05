import { describe, test, expect, vi, beforeEach, afterEach } from "vitest"
import {
  fetchHealth,
  listConnections,
  createConnection,
  getConnection,
  updateConnection,
  deleteConnection,
  listSessions,
  listWindows,
  listPanes,
  createSession,
  getConfig,
  updateConfig,
  listConnectionHealth,
  getConnectionHealth,
  fetchErrorLogs,
  clearErrorLogs,
  listProjects,
  createProject,
  getProject,
  updateProject,
  deleteProject,
  launchProject,
  syncProjectFromTmux,
  getOmniHistory,
  clearOmniHistory,
  listAiLogs,
  clearAiLogs,
} from "./client.js"
import { ApiError } from "./errors.js"

const mockEmux = () => {
  window.emux = {
    config: { get: vi.fn(), update: vi.fn() },
    connections: {
      list: vi.fn(),
      create: vi.fn(),
      get: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      health: vi.fn(),
      listHealth: vi.fn(),
    },
    sessions: { list: vi.fn(), create: vi.fn(), delete: vi.fn(), rename: vi.fn(), analyze: vi.fn() },
    windows: { list: vi.fn(), create: vi.fn(), delete: vi.fn() },
    panes: { list: vi.fn(), split: vi.fn(), delete: vi.fn() },
    projects: { list: vi.fn(), create: vi.fn(), get: vi.fn(), update: vi.fn(), delete: vi.fn(), launch: vi.fn(), syncFromTmux: vi.fn(), generateAiHtml: vi.fn() },
    skills: { list: vi.fn(), create: vi.fn(), get: vi.fn(), update: vi.fn(), delete: vi.fn() },
    logs: {
      errors: { get: vi.fn(), clear: vi.fn() },
      ai: { get: vi.fn(), clear: vi.fn(), stats: vi.fn(), statsCleanup: vi.fn() },
    },
    voice: { history: vi.fn(), historyClear: vi.fn(), start: vi.fn(), stop: vi.fn(), sendAudioChunk: vi.fn(), sendText: vi.fn(), sendMessage: vi.fn(), openMicrophoneSettings: vi.fn(), requestMicrophoneAccess: vi.fn(), onOutput: vi.fn(), offOutput: vi.fn() },
    terminal: { attach: vi.fn(), input: vi.fn(), resize: vi.fn(), close: vi.fn(), onOutput: vi.fn(), offOutput: vi.fn() },
    app: { ready: vi.fn(), quit: vi.fn(), getVersion: vi.fn() },
  } as unknown as typeof window.emux
}

describe("api client", () => {
  beforeEach(() => {
    mockEmux()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    Object.defineProperty(window, "emux", {
      writable: true,
      configurable: true,
      value: undefined,
    })
  })

  test("fetchHealth returns status", async () => {
    vi.mocked(window.emux!.config.get).mockResolvedValue({ ok: true, data: { status: "ok" } } as any)
    const result = await fetchHealth()
    expect(result.status).toBe("ok")
  })

  test("fetchHealth returns default when emux unavailable", async () => {
    delete window.emux
    const result = await fetchHealth()
    expect(result.status).toBe("ok")
  })

  test("listConnections returns data array", async () => {
    vi.mocked(window.emux!.connections.list).mockResolvedValue({ ok: true, data: { data: [{ targetName: "1", type: "local" }] } } as any)
    const result = await listConnections()
    expect(result).toHaveLength(1)
    expect(result[0]!.targetName).toBe("1")
    expect(result[0]!.type).toBe("local")
  })

  test("listConnections returns empty when emux unavailable", async () => {
    delete window.emux
    const result = await listConnections()
    expect(result).toEqual([])
  })

  test("listConnections normalizes config-style ids", async () => {
    vi.mocked(window.emux!.connections.list).mockResolvedValue({ ok: true, data: { data: [{ id: "local-dev", type: "local" }] } } as any)
    const result = await listConnections()
    expect(result[0]!.targetName).toBe("local-dev")
    expect(result[0]!.id).toBe("local-dev")
  })

  test("createConnection calls emux API", async () => {
    vi.mocked(window.emux!.connections.create).mockResolvedValue({ ok: true, data: { targetName: "2", type: "local" } } as any)
    const result = await createConnection({ type: "local" })
    expect(result.type).toBe("local")
    expect(window.emux!.connections.create).toHaveBeenCalledWith({ type: "local" })
  })

  test("getConnection fetches by id", async () => {
    vi.mocked(window.emux!.connections.get).mockResolvedValue({ ok: true, data: { targetName: "1", type: "local" } } as any)
    const result = await getConnection("1")
    expect(result.targetName).toBe("1")
    expect(window.emux!.connections.get).toHaveBeenCalledWith("1")
  })

  test("updateConnection calls emux API", async () => {
    vi.mocked(window.emux!.connections.update).mockResolvedValue({ ok: true, data: { targetName: "1", type: "local" } } as any)
    const result = await updateConnection("1", { targetName: "1", type: "local" })
    expect(result.type).toBe("local")
    expect(window.emux!.connections.update).toHaveBeenCalledWith({ targetName: "1", type: "local" })
  })

  test("deleteConnection calls emux API", async () => {
    vi.mocked(window.emux!.connections.delete).mockResolvedValue({ ok: true, data: undefined } as any)
    await deleteConnection("1")
    expect(window.emux!.connections.delete).toHaveBeenCalledWith("1")
  })

  test("listSessions normalizes mixed formats", async () => {
    vi.mocked(window.emux!.sessions.list).mockResolvedValue({
      ok: true,
      data: {
        targetName: "1",
        mode: "local",
        data: ["session1", { name: "session2" }, { Name: "session3" }],
      },
    } as any)
    const result = await listSessions("1")
    expect(result.data).toHaveLength(3)
    expect(result.data[0]!.name).toBe("session1")
    expect(result.data[1]!.name).toBe("session2")
    expect(result.data[2]!.name).toBe("session3")
  })

  test("listSessions throws when emux unavailable", async () => {
    delete window.emux
    await expect(listSessions("1")).rejects.toThrow("not available")
  })

  test("listWindows returns windows", async () => {
    vi.mocked(window.emux!.windows.list).mockResolvedValue({
      ok: true,
      data: {
        targetName: "1",
        session: "dev",
        mode: "local",
        data: [{ ID: "@1", Name: "editor", Index: 0, Active: true }],
      },
    } as any)
    const result = await listWindows("1", "dev")
    expect(result.data[0]!.Name).toBe("editor")
  })

  test("listWindows normalizes Electron IPC camelCase fields", async () => {
    vi.mocked(window.emux!.windows.list).mockResolvedValue({
      ok: true,
      data: {
        targetName: "1",
        session: "dev",
        mode: "local",
        data: [
          {
            id: "@1",
            name: "editor",
            index: 0,
            active: true,
            paneCount: 1,
            activePaneId: "%1",
            activePaneTitle: "shell",
            attentionState: "attention",
            attentionCount: 1,
            intelligenceSummary: "Window summary",
          },
        ],
      },
    } as any)
    const result = await listWindows("1", "dev")
    expect(result.data[0]!.ID).toBe("@1")
    expect(result.data[0]!.Active).toBe(true)
    expect(result.data[0]!.ActivePaneID).toBe("%1")
    expect(result.data[0]!.AttentionState).toBe("attention")
    expect(result.data[0]!.IntelligenceSummary).toBe("Window summary")
  })

  test("listPanes returns panes", async () => {
    vi.mocked(window.emux!.panes.list).mockResolvedValue({
      ok: true,
      data: {
        targetName: "1",
        session: "dev",
        window: "@1",
        mode: "local",
        data: [{ ID: "%1", Title: "shell", Index: 0, Active: true, Width: 80, Height: 24 }],
      },
    } as any)
    const result = await listPanes("1", "dev", "@1")
    expect(result.data[0]!.Title).toBe("shell")
  })

  test("listPanes normalizes Electron IPC camelCase fields", async () => {
    vi.mocked(window.emux!.panes.list).mockResolvedValue({
      ok: true,
      data: {
        targetName: "1",
        session: "dev",
        window: "@1",
        mode: "local",
        data: [
          {
            id: "%1",
            title: "shell",
            index: 0,
            active: true,
            width: 80,
            height: 24,
            left: 0,
            top: 0,
            attentionState: "none",
          },
        ],
      },
    } as any)
    const result = await listPanes("1", "dev", "@1")
    expect(result.data[0]!.ID).toBe("%1")
    expect(result.data[0]!.Active).toBe(true)
    expect(result.data[0]!.Width).toBe(80)
    expect(result.data[0]!.AttentionState).toBe("none")
  })

  test("createSession calls emux API", async () => {
    vi.mocked(window.emux!.sessions.create).mockResolvedValue({
      ok: true,
      data: { targetName: "1", operation: "create_session", mode: "local", status: "ok" },
    } as any)
    await createSession("1", "new-session")
    expect(window.emux!.sessions.create).toHaveBeenCalledWith("1", "new-session")
  })

  test("getConfig returns config", async () => {
    vi.mocked(window.emux!.config.get).mockResolvedValue({
      ok: true,
      data: {
        schemaVersion: 1,
        path: ".",
        server: { bind: "127.0.0.1:7331" },
        auth: { token: "" },
        tmux: { path: "tmux" },
        connections: [],
        ui: {
          theme: "dark",
          windowTheme: "dark",
          fontSize: 14,
          terminalFontSize: 14,
          terminalFontWeight: "normal",
        },
        intelligence: {
          enabled: false,
          providers: [],
          maxBytes: 12000,
          timeoutSec: 8,
          minSessionIntervalSec: 60,
          maxConcurrency: 3,
          cacheTTLSec: 300,
        },
      },
    } as any)
    const result = await getConfig()
    expect(result.schemaVersion).toBe(1)
  })

  test("getConfig returns default when emux unavailable", async () => {
    delete window.emux
    const result = await getConfig()
    expect(result.schemaVersion).toBe(1)
    expect(result.server.bind).toBe("127.0.0.1:7331")
  })

  test("getConfig normalizes config connection ids to targetName", async () => {
    vi.mocked(window.emux!.config.get).mockResolvedValue({
      ok: true,
      data: {
        schemaVersion: 1,
        path: ".",
        server: { bind: "127.0.0.1:7331" },
        auth: { token: "" },
        tmux: { path: "tmux" },
        connections: [{ id: "local-dev", type: "local" }],
        ui: {
          theme: "dark",
          windowTheme: "dark",
          fontSize: 14,
          terminalFontSize: 14,
          terminalFontWeight: "normal",
        },
        intelligence: {
          enabled: false,
          providers: [],
          maxBytes: 12000,
          timeoutSec: 8,
          minSessionIntervalSec: 60,
          maxConcurrency: 3,
          cacheTTLSec: 300,
        },
      },
    } as any)
    const result = await getConfig()
    expect(result.connections[0]!.targetName).toBe("local-dev")
    expect(result.connections[0]!.id).toBe("local-dev")
  })

  test("updateConfig calls emux API", async () => {
    vi.mocked(window.emux!.config.update).mockResolvedValue({
      ok: true,
      data: {
        schemaVersion: 1,
        path: ".",
        server: { bind: "127.0.0.1:7331" },
        auth: { token: "" },
        tmux: { path: "tmux" },
        connections: [],
        ui: {
          theme: "light",
          windowTheme: "light",
          fontSize: 14,
          terminalFontSize: 14,
          terminalFontWeight: "normal",
        },
        intelligence: {
          enabled: false,
          providers: [],
          maxBytes: 12000,
          timeoutSec: 8,
          minSessionIntervalSec: 60,
          maxConcurrency: 3,
          cacheTTLSec: 300,
        },
      },
    } as any)
    const result = await updateConfig({
      schemaVersion: 1,
      path: ".",
      server: { bind: "127.0.0.1:7331" },
      auth: { token: "" },
      tmux: { path: "tmux" },
      connections: [],
      ui: {
        theme: "light",
        windowTheme: "light",
        fontSize: 14,
        terminalFontSize: 14,
        terminalFontWeight: "normal",
      },
      intelligence: {
        enabled: false,
        providers: [],
        maxBytes: 12000,
        timeoutSec: 8,
        minSessionIntervalSec: 60,
        maxConcurrency: 3,
        cacheTTLSec: 300,
      },
    })
    expect(result.ui.theme).toBe("light")
  })

  test("updateConfig writes targetName connections as config ids", async () => {
    vi.mocked(window.emux!.config.update).mockResolvedValue({
      ok: true,
      data: {
        schemaVersion: 1,
        path: ".",
        server: { bind: "127.0.0.1:7331" },
        auth: { token: "" },
        tmux: { path: "tmux" },
        connections: [{ id: "local-dev", type: "local" }],
        ui: {
          theme: "dark",
          windowTheme: "dark",
          fontSize: 14,
          terminalFontSize: 14,
          terminalFontWeight: "normal",
        },
        intelligence: {
          enabled: false,
          providers: [],
          maxBytes: 12000,
          timeoutSec: 8,
          minSessionIntervalSec: 60,
          maxConcurrency: 3,
          cacheTTLSec: 300,
        },
      },
    } as any)
    await updateConfig({
      schemaVersion: 1,
      path: ".",
      server: { bind: "127.0.0.1:7331" },
      auth: { token: "" },
      tmux: { path: "tmux" },
      connections: [{ targetName: "local-dev", type: "local" }],
      ui: {
        theme: "dark",
        windowTheme: "dark",
        fontSize: 14,
        terminalFontSize: 14,
        terminalFontWeight: "normal",
      },
      intelligence: {
        enabled: false,
        providers: [],
        maxBytes: 12000,
        timeoutSec: 8,
        minSessionIntervalSec: 60,
        maxConcurrency: 3,
        cacheTTLSec: 300,
      },
    })
    const call = vi.mocked(window.emux!.config.update).mock.calls[0]!
    const body = call[0] as any
    expect(body.connections).toEqual([{ id: "local-dev", connection_type: "local" }])
  })

  test("listConnectionHealth returns health data", async () => {
    vi.mocked(window.emux!.connections.listHealth).mockResolvedValue({
      ok: true,
      data: { data: [{ targetName: "1", status: "online", checkedAt: "2024-01-01T00:00:00Z" }] },
    } as any)
    const result = await listConnectionHealth()
    expect(result[0]!.status).toBe("online")
  })

  test("listConnectionHealth returns empty when emux unavailable", async () => {
    delete window.emux
    const result = await listConnectionHealth()
    expect(result).toEqual([])
  })

  test("getConnectionHealth returns single health", async () => {
    vi.mocked(window.emux!.connections.health).mockResolvedValue({
      ok: true,
      data: { targetName: "1", status: "online", checkedAt: "2024-01-01T00:00:00Z" },
    } as any)
    const result = await getConnectionHealth("1")
    expect(result.status).toBe("online")
  })

  test("throws ApiError with parsed code and message from IPC error", async () => {
    vi.mocked(window.emux!.connections.list).mockResolvedValue({
      ok: false,
      error: { code: "unauthorized", message: "bad token" },
    } as any)
    await expect(listConnections()).rejects.toMatchObject({
      code: "unauthorized",
      message: "bad token",
    })
  })

  test("throws ApiError with not_implemented when emux unavailable", async () => {
    vi.mocked(window.emux!.sessions.list).mockResolvedValue(undefined as any)
    await expect(listSessions("1")).rejects.toThrow("not available")
  })

  test("fetchErrorLogs returns error log lines", async () => {
    vi.mocked(window.emux!.logs.errors.get).mockResolvedValue({
      ok: true,
      data: {
        enabled: true,
        path: "/tmp/emux-error.log",
        lines: ["ERROR test"],
        truncated: false,
        maxLines: 1000,
      },
    } as any)
    const result = await fetchErrorLogs()
    expect(result.enabled).toBe(true)
    expect(result.path).toBe("/tmp/emux-error.log")
    expect(result.lines).toEqual(["ERROR test"])
    expect(result.truncated).toBe(false)
    expect(result.maxLines).toBe(1000)
  })

  test("fetchErrorLogs returns default when emux unavailable", async () => {
    delete window.emux
    const result = await fetchErrorLogs()
    expect(result.enabled).toBe(false)
    expect(result.lines).toEqual([])
  })

  test("clearErrorLogs calls emux API", async () => {
    vi.mocked(window.emux!.logs.errors.clear).mockResolvedValue({ ok: true, data: undefined } as any)
    await clearErrorLogs()
    expect(window.emux!.logs.errors.clear).toHaveBeenCalled()
  })

  test("clearErrorLogs does not throw when emux unavailable", async () => {
    delete window.emux
    await expect(clearErrorLogs()).resolves.toBeUndefined()
  })

  test("fetchErrorLogs handles truncated response", async () => {
    vi.mocked(window.emux!.logs.errors.get).mockResolvedValue({
      ok: true,
      data: {
        enabled: true,
        path: "/tmp/emux-error.log",
        lines: ["ERROR line1", "ERROR line2"],
        truncated: true,
        maxLines: 1000,
      },
    } as any)
    const result = await fetchErrorLogs()
    expect(result.truncated).toBe(true)
    expect(result.lines).toHaveLength(2)
  })

  test("fetchErrorLogs returns disabled state", async () => {
    vi.mocked(window.emux!.logs.errors.get).mockResolvedValue({
      ok: true,
      data: {
        enabled: false,
        path: null,
        lines: [],
        truncated: false,
        maxLines: 1000,
      },
    } as any)
    const result = await fetchErrorLogs()
    expect(result.enabled).toBe(false)
    expect(result.path).toBeNull()
    expect(result.lines).toEqual([])
  })

  test("fetchErrorLogs filters out non-ERROR level lines but retains subsequent unparsed lines", async () => {
    vi.mocked(window.emux!.logs.errors.get).mockResolvedValue({
      ok: true,
      data: {
        enabled: true,
        path: "/tmp/emux-error.log",
        lines: [
          "2026-06-04T06:00:09.958865Z  INFO starting emux version=\"dev\"",
          "2026-06-04T06:01:00.123456Z ERROR emux_server: failed to bind to 127.0.0.1:7331",
          "  Error: Address already in use",
          "    at listen (net.js:12)",
          "[2026-06-05 14:14:42.123] [info] Emux Electron starting...",
          "ERROR test line",
          "[2026-06-05 14:14:43.000] [error] DB failure",
          "  db locked",
          "WARN some warning"
        ],
        truncated: false,
        maxLines: 1000,
      },
    } as any)
    const result = await fetchErrorLogs()
    expect(result.lines).toEqual([
      "2026-06-04T06:01:00.123456Z ERROR emux_server: failed to bind to 127.0.0.1:7331",
      "  Error: Address already in use",
      "    at listen (net.js:12)",
      "ERROR test line",
      "[2026-06-05 14:14:43.000] [error] DB failure",
      "  db locked"
    ])
  })

  describe("projects", () => {
    test("listProjects returns data array", async () => {
      vi.mocked(window.emux!.projects.list).mockResolvedValue({
        ok: true,
        data: {
          data: [
            {
              id: "a1",
              name: "proj",
              path: "/tmp",
              description: "",
              createdAt: "2024-01-01T00:00:00Z",
              updatedAt: "2024-01-01T00:00:00Z",
            },
          ],
        },
      } as any)
      const result = await listProjects()
      expect(result).toHaveLength(1)
      expect(result[0]!.name).toBe("proj")
    })

    test("listProjects returns empty when emux unavailable", async () => {
      delete window.emux
      const result = await listProjects()
      expect(result).toEqual([])
    })

    test("createProject calls emux API and returns project", async () => {
      vi.mocked(window.emux!.projects.create).mockResolvedValue({
        ok: true,
        data: {
          id: "a1",
          name: "proj",
          path: "/tmp",
          description: "",
          createdAt: "2024-01-01T00:00:00Z",
          updatedAt: "2024-01-01T00:00:00Z",
        },
      } as any)
      const result = await createProject({ name: "proj", path: "/tmp" })
      expect(result.name).toBe("proj")
      expect(window.emux!.projects.create).toHaveBeenCalledWith("proj", "/tmp", undefined)
    })

    test("getProject fetches by id", async () => {
      vi.mocked(window.emux!.projects.get).mockResolvedValue({
        ok: true,
        data: {
          id: "a1",
          name: "proj",
          path: "",
          description: "",
          createdAt: "",
          updatedAt: "",
        },
      } as any)
      const result = await getProject("a1")
      expect(result.id).toBe("a1")
      expect(result.name).toBe("proj")
    })

    test("updateProject calls emux API", async () => {
      vi.mocked(window.emux!.projects.update).mockResolvedValue({
        ok: true,
        data: {
          id: "a1",
          name: "updated",
          path: "/new",
          description: "",
          createdAt: "",
          updatedAt: "",
        },
      } as any)
      const result = await updateProject("a1", { name: "updated", path: "/new" })
      expect(result.name).toBe("updated")
      expect(window.emux!.projects.update).toHaveBeenCalledWith("a1", "updated", "/new", undefined)
    })

    test("deleteProject calls emux API", async () => {
      vi.mocked(window.emux!.projects.delete).mockResolvedValue({ ok: true, data: undefined } as any)
      await expect(deleteProject("a1")).resolves.toBeUndefined()
      expect(window.emux!.projects.delete).toHaveBeenCalledWith("a1")
    })

    test("project duplicate name throws ApiError with conflict", async () => {
      vi.mocked(window.emux!.projects.create).mockResolvedValue({
        ok: false,
        error: { code: "conflict", message: "project name already exists" },
      } as any)
      await expect(createProject({ name: "dup" })).rejects.toThrow(ApiError)
      try {
        await createProject({ name: "dup" })
      } catch (err) {
        expect(err).toBeInstanceOf(ApiError)
        expect((err as ApiError).code).toBe("conflict")
      }
    })

    test("launchProject calls emux API and returns ProjectActionResponse", async () => {
      vi.mocked(window.emux!.projects.launch).mockResolvedValue({
        ok: true,
        data: { targetName: "a1", operation: "launch", status: "ok" },
      } as any)
      vi.mocked(window.emux!.projects.get).mockResolvedValue({
        ok: true,
        data: {
          id: "a1",
          name: "proj",
          path: "/tmp",
          description: "",
          createdAt: "2024-01-01T00:00:00Z",
          updatedAt: "2024-01-01T00:00:00Z",
          sessionName: "proj",
          status: "active",
          workdir: "",
          layoutJson: "{}",
          detailsJson: "{}",
          progressJson: "{}",
          aiHtml: "",
          aiStatus: "idle",
          aiError: "",
          lastSyncedAt: "2024-01-01T00:00:00Z",
          schemaVersion: 1,
        },
      } as any)
      const result = await launchProject("a1")
      expect(result.project.id).toBe("a1")
      expect(result.operation).toBe("launch")
    })

    test("syncProjectFromTmux calls emux API and returns ProjectActionResponse", async () => {
      vi.mocked(window.emux!.projects.syncFromTmux).mockResolvedValue({
        ok: true,
        data: { targetName: "a1", operation: "sync", status: "ok" },
      } as any)
      vi.mocked(window.emux!.projects.get).mockResolvedValue({
        ok: true,
        data: {
          id: "a1",
          name: "proj",
          path: "/tmp",
          description: "",
          createdAt: "2024-01-01T00:00:00Z",
          updatedAt: "2024-01-01T00:00:00Z",
          sessionName: "proj",
          status: "active",
          workdir: "",
          layoutJson: '{"windows":[]}',
          detailsJson: "{}",
          progressJson: "{}",
          aiHtml: "",
          aiStatus: "idle",
          aiError: "",
          lastSyncedAt: "2024-01-01T00:00:00Z",
          schemaVersion: 1,
        },
      } as any)
      const result = await syncProjectFromTmux("a1")
      expect(result.project.id).toBe("a1")
      expect(result.operation).toBe("sync")
    })
  })

  describe("voice history", () => {
    test("getOmniHistory returns data array", async () => {
      vi.mocked(window.emux!.voice.history).mockResolvedValue({
        ok: true,
        data: {
          data: [
            {
              id: "msg1",
              conversationId: "conv1",
              role: "user",
              kind: "transcript",
              text: "Hello",
              createdAt: "2024-01-01T00:00:00Z",
            },
          ],
        },
      } as any)
      const result = await getOmniHistory({ conversationId: "conv1" })
      expect(result).toHaveLength(1)
      expect(result[0]!.id).toBe("msg1")
      expect(result[0]!.conversationId).toBe("conv1")
      expect(result[0]!.role).toBe("user")
      expect(result[0]!.kind).toBe("transcript")
      expect(result[0]!.text).toBe("Hello")
    })

    test("getOmniHistory returns empty when emux unavailable", async () => {
      delete window.emux
      const result = await getOmniHistory({ conversationId: "conv1" })
      expect(result).toEqual([])
    })

    test("getOmniHistory sends limit param", async () => {
      vi.mocked(window.emux!.voice.history).mockResolvedValue({ ok: true, data: { data: [] } } as any)
      await getOmniHistory({ conversationId: "conv1", limit: 50 })
      expect(window.emux!.voice.history).toHaveBeenCalledWith("conv1", 50)
    })

    test("getOmniHistory returns empty array when data is null", async () => {
      vi.mocked(window.emux!.voice.history).mockResolvedValue({ ok: true, data: { data: null } } as any)
      const result = await getOmniHistory({ conversationId: "conv1" })
      expect(result).toEqual([])
    })

    test("clearOmniHistory calls emux API", async () => {
      vi.mocked(window.emux!.voice.historyClear).mockResolvedValue({ ok: true, data: { data: [] } } as any)
      await clearOmniHistory()
      expect(window.emux!.voice.historyClear).toHaveBeenCalled()
    })

    test("clearOmniHistory does not throw when emux unavailable", async () => {
      delete window.emux
      await expect(clearOmniHistory()).resolves.toBeUndefined()
    })

    test("getConfig returns voice with dashscopeApiKeyConfigured", async () => {
      vi.mocked(window.emux!.config.get).mockResolvedValue({
        ok: true,
        data: {
          schemaVersion: 1,
          path: ".",
          server: { bind: "127.0.0.1:7331" },
          auth: { token: "" },
          tmux: { path: "tmux" },
          connections: [],
          ui: {
            theme: "dark",
            windowTheme: "dark",
            fontSize: 14,
            terminalFontSize: 14,
            terminalFontWeight: "normal",
          },
          intelligence: {
            enabled: false,
            providers: [],
            maxBytes: 12000,
            timeoutSec: 8,
            minSessionIntervalSec: 60,
            maxConcurrency: 3,
            cacheTTLSec: 300,
          },
          omni: {
            enabled: true,
            dashscopeApiKeyConfigured: true,
            microphoneDisabled: false,
            skillDefinitions: [],
            model: "qwen3.5-omni-flash-realtime",
            endpoint: "wss://dashscope.aliyuncs.com/api-ws/v1/realtime",
            continuousListening: false,
            storeRawAudio: false,
            vadEnabled: true,
            vadThreshold: 0.5,
          },
        },
      } as any)
      const result = await getConfig()
      expect(result.omni?.enabled).toBe(true)
      expect(result.omni?.dashscopeApiKeyConfigured).toBe(true)
      expect(result.omni?.microphoneDisabled).toBe(false)
      expect(result.omni?.model).toBe("qwen3.5-omni-flash-realtime")
      expect(result.omni?.endpoint).toBe("wss://dashscope.aliyuncs.com/api-ws/v1/realtime")
    })

    test("getConfig voice defaults to undefined if not present", async () => {
      vi.mocked(window.emux!.config.get).mockResolvedValue({
        ok: true,
        data: {
          schemaVersion: 1,
          path: ".",
          server: { bind: "127.0.0.1:7331" },
          auth: { token: "" },
          tmux: { path: "tmux" },
          connections: [],
          ui: {
            theme: "dark",
            windowTheme: "dark",
            fontSize: 14,
            terminalFontSize: 14,
            terminalFontWeight: "normal",
          },
          intelligence: {
            enabled: false,
            providers: [],
            maxBytes: 12000,
            timeoutSec: 8,
            minSessionIntervalSec: 60,
            maxConcurrency: 3,
            cacheTTLSec: 300,
          },
        },
      } as any)
      const result = await getConfig()
      expect(result.omni).toBeUndefined()
    })
  })

  describe("ai logs", () => {
    test("listAiLogs returns data array", async () => {
      vi.mocked(window.emux!.logs.ai.get).mockResolvedValue({
        ok: true,
        data: {
          data: [
            {
              id: "log1",
              conversationId: "conv1",
              eventKind: "tool_call",
              model: "gpt-4",
              status: "success",
              durationMs: 120,
              createdAt: "2024-01-01T00:00:00Z",
            },
          ],
          nextCursor: null,
        },
      } as any)
      const result = await listAiLogs()
      expect(result.data).toHaveLength(1)
      expect(result.data[0]!.id).toBe("log1")
      expect(result.data[0]!.conversationId).toBe("conv1")
      expect(result.nextCursor).toBeNull()
    })

    test("listAiLogs returns default when emux unavailable", async () => {
      delete window.emux
      const result = await listAiLogs()
      expect(result.data).toEqual([])
      expect(result.nextCursor).toBeNull()
    })

    test("listAiLogs sends limit param", async () => {
      vi.mocked(window.emux!.logs.ai.get).mockResolvedValue({ ok: true, data: { data: [], nextCursor: null } } as any)
      await listAiLogs({ limit: 50 })
      expect(window.emux!.logs.ai.get).toHaveBeenCalledWith(50, undefined)
    })

    test("listAiLogs sends before param", async () => {
      vi.mocked(window.emux!.logs.ai.get).mockResolvedValue({ ok: true, data: { data: [], nextCursor: null } } as any)
      await listAiLogs({ before: "2024-01-01T00:00:00Z" })
      expect(window.emux!.logs.ai.get).toHaveBeenCalledWith(undefined, "2024-01-01T00:00:00Z")
    })

    test("clearAiLogs calls emux API", async () => {
      vi.mocked(window.emux!.logs.ai.clear).mockResolvedValue({ ok: true, data: undefined } as any)
      await clearAiLogs()
      expect(window.emux!.logs.ai.clear).toHaveBeenCalled()
    })

    test("clearAiLogs does not throw when emux unavailable", async () => {
      delete window.emux
      await expect(clearAiLogs()).resolves.toBeUndefined()
    })
  })
})

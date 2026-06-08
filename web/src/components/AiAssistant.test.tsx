import { describe, test, expect, vi, beforeEach } from "vitest"
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react"
import { AiAssistant } from "./AiAssistant.js"
import { LAUNCHER_POS_CHANGE_EVENT } from "./AiAssistantUtils.js"
import { AppProvider, useAppState } from "../state/store.js"
import { useEffect } from "react"
import type { OmniStatus } from "../state/store.js"
import * as client from "../api/client.js"

const voiceClientMocks = vi.hoisted(() => ({
  send: vi.fn(),
  connect: vi.fn(),
  close: vi.fn(),
  onMessage: undefined as ((event: unknown) => void) | undefined,
  onOpen: undefined as (() => void) | undefined,
  onError: undefined as ((error: { code: string; message: string }) => void) | undefined,
}))

const audioPipelineMocks = vi.hoisted(() => ({
  constructor: vi.fn(),
  enqueuePlayback: vi.fn(),
  startCapture: vi.fn(),
  stopCapture: vi.fn(),
  stopPlayback: vi.fn(),
  setVolume: vi.fn(),
}))

vi.mock("../api/client.js", () => ({
  getConfig: vi.fn(),
  getOmniHistory: vi.fn(),
  clearOmniHistory: vi.fn().mockResolvedValue(undefined),
  createSession: vi.fn(),
  getProject: vi.fn(),
  killSession: vi.fn(),
  listPanes: vi.fn(),
  listProjects: vi.fn(),
  listSessions: vi.fn(),
  listWindows: vi.fn(),
  renameSession: vi.fn(),
  createWindow: vi.fn(),
  killWindow: vi.fn(),
  renameWindow: vi.fn(),
  splitPane: vi.fn(),
  killPane: vi.fn(),
  sendKeysToPane: vi.fn(),
  capturePane: vi.fn(),
  clearPane: vi.fn(),
  createProject: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
  launchProject: vi.fn(),
  syncProjectFromTmux: vi.fn(),
  generateProjectAiHtml: vi.fn(),
  analyzeSession: vi.fn(),
  listAiStats: vi.fn(),
  cleanupAiStats: vi.fn(),
  listAiLogs: vi.fn(),
  clearAiLogs: vi.fn(),
  fetchHealth: vi.fn(),
  getConnectionHealth: vi.fn(),
  updateConfig: vi.fn(),
}))

vi.mock("../api/voiceClient.js", () => ({
  OmniWebSocket: vi
    .fn()
    .mockImplementation(
      (options: { onMessage?: (event: unknown) => void; onOpen?: () => void }) => {
        voiceClientMocks.onMessage = options.onMessage
        voiceClientMocks.onOpen = options.onOpen
        voiceClientMocks.onError = (
          options as { onError?: (error: { code: string; message: string }) => void }
        ).onError
        return {
          connect: voiceClientMocks.connect,
          send: voiceClientMocks.send,
          close: voiceClientMocks.close,
          isConnected: () => true,
        }
      },
    ),
}))

vi.mock("../api/audioPipeline.js", () => ({
  AudioPipeline: vi.fn().mockImplementation((config: unknown) => {
    audioPipelineMocks.constructor(config)
    return {
      enqueuePlayback: audioPipelineMocks.enqueuePlayback,
      startCapture: audioPipelineMocks.startCapture,
      stopCapture: audioPipelineMocks.stopCapture,
      stopPlayback: audioPipelineMocks.stopPlayback,
      setVolume: audioPipelineMocks.setVolume,
    }
  }),
}))

beforeEach(() => {
  localStorage.removeItem("emux-ai-assistant-size")
  localStorage.removeItem("emux-launcher-pos")
  voiceClientMocks.send.mockClear()
  voiceClientMocks.connect.mockClear()
  voiceClientMocks.close.mockClear()
  voiceClientMocks.onMessage = undefined
  voiceClientMocks.onOpen = undefined
  voiceClientMocks.onError = undefined
  audioPipelineMocks.constructor.mockClear()
  audioPipelineMocks.enqueuePlayback.mockClear()
  audioPipelineMocks.startCapture.mockReset()
  audioPipelineMocks.startCapture.mockResolvedValue(undefined)
  audioPipelineMocks.stopCapture.mockClear()
  audioPipelineMocks.stopPlayback.mockClear()
  audioPipelineMocks.setVolume.mockClear()
  window.emux!.voice.openMicrophoneSettings = vi.fn().mockResolvedValue({
    ok: true,
    data: { opened: true },
  })
  window.emux!.voice.requestMicrophoneAccess = vi.fn().mockResolvedValue({
    ok: true,
    data: { granted: true },
  })
  vi.mocked(client.clearOmniHistory).mockClear()
  vi.mocked(client.createSession).mockClear()
  vi.mocked(client.killSession).mockClear()
  vi.mocked(client.renameSession).mockClear()
  vi.mocked(client.createSession).mockResolvedValue({
    targetName: "local",
    operation: "create_session",
    mode: "local",
    status: "ok",
  })
  vi.mocked(client.killSession).mockResolvedValue({
    targetName: "local",
    operation: "delete_session",
    mode: "local",
    status: "ok",
  })
  vi.mocked(client.renameSession).mockResolvedValue({
    targetName: "local",
    operation: "rename_session",
    mode: "local",
    status: "ok",
  })
  vi.mocked(client.createWindow).mockResolvedValue({
    targetName: "local",
    operation: "create_window",
    mode: "local",
    status: "ok",
  })
  vi.mocked(client.killWindow).mockResolvedValue({
    targetName: "local",
    operation: "delete_window",
    mode: "local",
    status: "ok",
  })
  vi.mocked(client.renameWindow).mockResolvedValue(undefined)
  vi.mocked(client.splitPane).mockResolvedValue({
    targetName: "local",
    operation: "split_pane",
    mode: "local",
    status: "ok",
  })
  vi.mocked(client.killPane).mockResolvedValue({
    targetName: "local",
    operation: "kill_pane",
    mode: "local",
    status: "ok",
  })
  vi.mocked(client.sendKeysToPane).mockResolvedValue(undefined)
  vi.mocked(client.capturePane).mockResolvedValue({ output: "" })
  vi.mocked(client.clearPane).mockResolvedValue(undefined)
  vi.mocked(client.createProject).mockResolvedValue({ id: "proj-new" } as never)
  vi.mocked(client.updateProject).mockResolvedValue({ id: "proj-1" } as never)
  vi.mocked(client.deleteProject).mockResolvedValue(undefined)
  vi.mocked(client.launchProject).mockResolvedValue({ status: "ok" } as never)
  vi.mocked(client.syncProjectFromTmux).mockResolvedValue({ status: "ok" } as never)
  vi.mocked(client.generateProjectAiHtml).mockResolvedValue({ status: "ok" } as never)
  vi.mocked(client.analyzeSession).mockResolvedValue({ status: "ok" } as never)
  vi.mocked(client.listAiStats).mockResolvedValue({ data: [] } as never)
  vi.mocked(client.cleanupAiStats).mockResolvedValue({ deleted: 0 } as never)
  vi.mocked(client.listAiLogs).mockResolvedValue({ data: [] } as never)
  vi.mocked(client.clearAiLogs).mockResolvedValue(undefined)
  vi.mocked(client.fetchHealth).mockResolvedValue({ ok: true } as never)
  vi.mocked(client.getConnectionHealth).mockResolvedValue({ ok: true } as never)
  vi.mocked(client.updateConfig).mockImplementation(async (data) => data)
  vi.mocked(client.getConfig).mockResolvedValue({
    schemaVersion: 1,
    path: ".",
    server: { bind: "127.0.0.1:7331" },
    auth: { token: "", tokenConfigured: false },
    tmux: { path: "tmux" },
    connections: [],
    ui: {
      theme: "dark",
      windowTheme: "dark",
      terminalFontSize: 14,
      terminalFontWeight: "normal",
    },
    intelligence: {
      enabled: false,
      providers: [],
      maxBytes: 4096,
      timeoutSec: 30,
      minSessionIntervalSec: 60,
      maxConcurrency: 2,
      cacheTTLSec: 300,
    },
    omni: {
      enabled: true,
      dashscopeApiKeyConfigured: false,
      microphoneDisabled: false,
      model: "qwen-omni",
      endpoint: "wss://example.com",
      continuousListening: false,
      storeRawAudio: false,
      vadEnabled: true,
      vadThreshold: 0.5,
    },
  })
  vi.mocked(client.getOmniHistory).mockResolvedValue([])
  vi.mocked(client.getProject).mockResolvedValue({
    id: "proj-1",
    name: "Project One",
    path: "/tmp/project-one",
    description: "",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    sessionName: "project-one",
    status: "idle",
    workdir: "",
    layoutJson: "",
    detailsJson: "",
    progressJson: "",
    aiHtml: "",
    aiStatus: "",
    aiError: "",
    lastSyncedAt: null,
    schemaVersion: 1,
  })
  vi.mocked(client.listProjects).mockResolvedValue([])
  vi.mocked(client.listSessions).mockResolvedValue({
    targetName: "local",
    mode: "local",
    data: [{ name: "dev" }],
  })
  vi.mocked(client.listWindows).mockResolvedValue({
    targetName: "local",
    session: "dev",
    mode: "local",
    data: [
      {
        ID: "@1",
        Name: "editor",
        Index: 0,
        Active: true,
        PaneCount: 1,
        ActivePaneID: "%1",
        ActivePaneTitle: "bash",
      },
    ],
  })
  vi.mocked(client.listPanes).mockResolvedValue({
    targetName: "local",
    session: "dev",
    window: "@1",
    mode: "local",
    data: [
      {
        ID: "%1",
        Title: "bash",
        Index: 0,
        Active: true,
        Width: 80,
        Height: 24,
        Left: 0,
        Top: 0,
      },
    ],
  })
})

function renderWithProvider() {
  return render(
    <AppProvider>
      <ShowAi />
      <AiAssistant />
    </AppProvider>,
  )
}

function ShowAi() {
  const { setShowAiAssistant } = useAppState()
  useEffect(() => {
    setShowAiAssistant(true)
  }, [setShowAiAssistant])
  return null
}

function setupStateSetup(effectFn: (ctx: ReturnType<typeof useAppState>) => void) {
  return function Component() {
    const ctx = useAppState()
    useEffect(() => {
      effectFn(ctx)
    }, [])
    return null
  }
}

function renderWithStateSetup(effectFn: (ctx: ReturnType<typeof useAppState>) => void) {
  const Setup = setupStateSetup(effectFn)
  return render(
    <AppProvider>
      <Setup />
      <AiAssistant />
    </AppProvider>,
  )
}

function StateProbe() {
  const { selectedPane, selectedProject, showSettingsPanel, sessions } = useAppState()
  return (
    <>
      <div data-testid="selected-pane">
        {selectedPane
          ? `${selectedPane.connectionName}/${selectedPane.session}/${selectedPane.window ?? ""}/${selectedPane.pane ?? ""}`
          : "none"}
      </div>
      <div data-testid="selected-project">{selectedProject?.id ?? "none"}</div>
      <div data-testid="show-settings">{showSettingsPanel ? "true" : "false"}</div>
      <div data-testid="local-sessions">
        {(sessions.local ?? []).map((session) => session.name).join(",")}
      </div>
    </>
  )
}

function renderWithStateSetupAndProbe(effectFn: (ctx: ReturnType<typeof useAppState>) => void) {
  const Setup = setupStateSetup(effectFn)
  return render(
    <AppProvider>
      <Setup />
      <StateProbe />
      <AiAssistant />
    </AppProvider>,
  )
}

describe("AiAssistant", () => {
  test("shows idle state when omni is enabled", async () => {
    renderWithProvider()
    await waitFor(() => {
      const el = document.querySelector("[data-ai-assistant-state]")
      expect(el?.getAttribute("data-ai-assistant-state")).toBe("idle")
    })
  })

  test("shows assistant output controls when idle", () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    const el = document.querySelector("[data-ai-assistant-state]")
    expect(el?.getAttribute("data-ai-assistant-state")).toBe("idle")
    const controls = document.querySelector(".ai-assistant-controls")
    expect(controls?.querySelectorAll("button")).toHaveLength(3)
    expect(screen.getByRole("button", { name: "Send message" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Adjust AI voice volume" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Start listening" })).toBeInTheDocument()
  })

  test("resizes dialog from the top-left drag handle", () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    const dialog = document.querySelector(".ai-assistant") as HTMLElement
    const handle = document.querySelector(".voice-resize-corner--top-left") as HTMLElement
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 40, clientY: 20 })
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 40, clientY: 20 })

    expect(dialog.style.getPropertyValue("--ai-assistant-width")).toBe("440px")
    expect(dialog.style.getPropertyValue("--ai-assistant-height")).toBe("600px")
    expect(JSON.parse(localStorage.getItem("emux-ai-assistant-size") ?? "{}")).toEqual({
      width: 440,
      height: 600,
    })
  })

  test("keeps launcher position anchored to dialog bottom-right after dragging", async () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    const dialog = document.querySelector(".ai-assistant") as HTMLElement
    const header = document.querySelector(".voice-header") as HTMLElement
    fireEvent.pointerDown(header, { button: 0, pointerId: 1, clientX: 500, clientY: 260 })
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 440, clientY: 230 })
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 440, clientY: 230 })

    await waitFor(() => {
      expect(localStorage.getItem("emux-launcher-pos")).not.toBeNull()
    })

    const dialogX = Number.parseInt(dialog.style.getPropertyValue("--ai-assistant-x"), 10)
    const dialogY = Number.parseInt(dialog.style.getPropertyValue("--ai-assistant-y"), 10)
    const dialogWidth = Number.parseInt(dialog.style.getPropertyValue("--ai-assistant-width"), 10)
    const dialogHeight = Number.parseInt(dialog.style.getPropertyValue("--ai-assistant-height"), 10)
    expect(JSON.parse(localStorage.getItem("emux-launcher-pos") ?? "{}")).toEqual({
      x: dialogX + dialogWidth - 42,
      y: dialogY + dialogHeight - 42,
    })
  })

  test("moves dialog when launcher position changes", async () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    const dialog = document.querySelector(".ai-assistant") as HTMLElement
    act(() => {
      window.dispatchEvent(
        new CustomEvent(LAUNCHER_POS_CHANGE_EVENT, {
          detail: { x: 900, y: 700 },
        }),
      )
    })

    await waitFor(() => {
      expect(dialog.style.getPropertyValue("--ai-assistant-x")).toBe("562px")
      expect(dialog.style.getPropertyValue("--ai-assistant-y")).toBe("222px")
    })
  })

  test("shows transcript when present", () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniTranscript("hello world")
    })

    expect(screen.getByText("hello world")).toBeInTheDocument()
  })

  test("replaces live voice transcript with one finalized user message", async () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "connect" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "transcript_delta",
        text: "hello world",
      })
    })

    expect(screen.getByText("Live")).toBeInTheDocument()
    expect(screen.getByText("hello world")).toBeInTheDocument()

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "transcript_done",
        text: "hello world",
      })
    })

    await waitFor(() => {
      expect(screen.queryByText("Live")).not.toBeInTheDocument()
      expect(screen.getAllByText("hello world")).toHaveLength(1)
    })
  })

  test("replaces finalized transcript when the model sends a correction", async () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "connect" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "transcript_done",
        text: "delete season old",
      })
    })

    expect(screen.getByText("delete season old")).toBeInTheDocument()

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "transcript_corrected",
        text: "delete session (target name: local, session: old)",
        source: "intent",
      })
    })

    await waitFor(() => {
      expect(screen.queryByText("delete season old")).not.toBeInTheDocument()
      expect(
        screen.getByText("delete session (target name: local, session: old)"),
      ).toBeInTheDocument()
    })
  })

  test("shows error message when omniError is set", () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("error")
      ctx.setOmniError("Microphone access denied")
    })

    expect(screen.getByText("Microphone access denied")).toBeInTheDocument()
  })

  test("shows confirmation prompt when omniPendingConfirmation is set", () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("confirming")
      ctx.setOmniConfirmation({ confirmationId: "c1", skill: "send_to_pane" })
    })

    expect(screen.getByText(/Confirm action:/)).toBeInTheDocument()
    expect(screen.getByText("send_to_pane")).toBeInTheDocument()
    expect(screen.getByText("Confirm")).toBeInTheDocument()
    expect(screen.getByText("Cancel")).toBeInTheDocument()
  })

  test("confirms and executes a pending action from final voice transcript", async () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "delete session dev" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))
    voiceClientMocks.send.mockClear()

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "intent_received",
        skill: "delete_session",
        params: { target_name: "local", session: "dev" },
        confirmationRequired: true,
        confirmationId: "confirm-1",
      })
    })
    expect(document.querySelector("[data-ai-assistant-state]")).toHaveAttribute(
      "data-ai-assistant-state",
      "confirming",
    )

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "transcript_done",
        text: "确认",
      })
    })

    expect(voiceClientMocks.send).toHaveBeenCalledWith({
      type: "confirm_action",
      confirmationId: "confirm-1",
    })
    await waitFor(() => {
      expect(client.killSession).toHaveBeenCalledWith("local", "dev")
      expect(screen.queryByText(/Confirm action:/)).not.toBeInTheDocument()
    })
  })

  test("confirms and executes a pending action from typed text", async () => {
    renderWithStateSetup((ctx) => {
      ctx.setConnections([{ name: "local", type: "local" }])
      ctx.setSelectedTargetName("local")
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "delete session ptp" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))
    voiceClientMocks.send.mockClear()

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "intent_received",
        skill: "delete_session",
        params: { target_name: "local", session_name: "ptp" },
        confirmationRequired: true,
        confirmationId: "confirm-typed",
        callId: "call-typed",
      })
    })

    expect(screen.getByText(/Confirm action:/)).toBeInTheDocument()
    expect(client.killSession).not.toHaveBeenCalledWith("local", "ptp")

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "确认删除。" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    expect(voiceClientMocks.send).toHaveBeenCalledWith({
      type: "confirm_action",
      confirmationId: "confirm-typed",
    })
    expect(voiceClientMocks.send).not.toHaveBeenCalledWith({
      type: "text_message",
      text: "确认删除。",
    })
    await waitFor(() => {
      expect(client.killSession).toHaveBeenCalledWith("local", "ptp")
      expect(screen.queryByText(/Confirm action:/)).not.toBeInTheDocument()
    })
  })

  test("keeps a successful confirmation from being overwritten by a generic realtime error", async () => {
    renderWithStateSetup((ctx) => {
      ctx.setConnections([{ name: "local", type: "local" }])
      ctx.setSelectedTargetName("local")
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "delete session ptp" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "intent_received",
        skill: "delete_session",
        params: { target_name: "local", session_name: "ptp" },
        confirmationRequired: true,
        confirmationId: "confirm-typed",
      })
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "确认删除。" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    await waitFor(() => {
      expect(client.killSession).toHaveBeenCalledWith("local", "ptp")
    })

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "action_result",
        skill: "delete_session",
        success: true,
      })
      voiceClientMocks.onMessage?.({
        type: "error",
        code: "dashscope_error",
        message: "Unknown error",
      })
    })

    expect(screen.queryByText("Unknown error")).not.toBeInTheDocument()
  })

  test("cancels a pending action from final voice transcript", () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "delete session dev" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))
    voiceClientMocks.send.mockClear()

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "intent_received",
        skill: "delete_session",
        params: { target_name: "local", session: "dev" },
        confirmationRequired: true,
        confirmationId: "confirm-2",
      })
    })

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "transcript_done",
        text: "取消吧",
      })
    })

    expect(voiceClientMocks.send).toHaveBeenCalledWith({
      type: "cancel_action",
      confirmationId: "confirm-2",
    })
    expect(screen.queryByText(/Confirm action:/)).not.toBeInTheDocument()
    expect(document.querySelector("[data-ai-assistant-state]")).toHaveAttribute(
      "data-ai-assistant-state",
      "listening",
    )
  })

  test("shows disabled indicator when voice is disabled", () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("disabled" as OmniStatus)
      ctx.setShowAiAssistant(true)
    })
    expect(screen.getByText("Voice is disabled")).toBeInTheDocument()
  })

  test("shows status label matching omniStatus", () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("listening")
    })

    expect(screen.getByText("listening")).toBeInTheDocument()
  })

  test("updates token usage totals from voice events", () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    expect(screen.getByTestId("ai-token-meter")).toHaveTextContent("Total 0")
    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "count this" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "token_usage",
        usage: { inputTokens: 120, outputTokens: 35, totalTokens: 155, skillTokens: 40, cacheReadTokens: 12 },
      })
      voiceClientMocks.onMessage?.({
        type: "token_usage",
        usage: { inputTokens: 1000, outputTokens: 250, totalTokens: 1250, skillTokens: 220, cacheReadTokens: 88 },
      })
    })

    expect(screen.getByTestId("ai-token-meter")).toHaveTextContent("Total 1,405")
    expect(screen.getByTestId("ai-token-meter")).toHaveTextContent("Last 1,250")

    fireEvent.click(screen.getByTestId("ai-token-meter"))
    expect(screen.getByText("Skills")).toBeInTheDocument()
    expect(screen.getByText("Cache Read")).toBeInTheDocument()
    expect(screen.getByText("260")).toBeInTheDocument()
    expect(screen.getByText("100")).toBeInTheDocument()
  })

  test("shows mic disabled message when microphoneDisabled is true", async () => {
    vi.mocked(client.getConfig).mockResolvedValueOnce({
      schemaVersion: 1,
      path: ".",
      server: { bind: "127.0.0.1:7331" },
      auth: { token: "", tokenConfigured: false },
      tmux: { path: "tmux" },
      connections: [],
      ui: {
        theme: "dark",
        windowTheme: "dark",
        terminalFontSize: 14,
        terminalFontWeight: "normal",
      },
      intelligence: {
        enabled: false,
        providers: [],
        maxBytes: 4096,
        timeoutSec: 30,
        minSessionIntervalSec: 60,
        maxConcurrency: 2,
        cacheTTLSec: 300,
      },
      omni: {
        enabled: true,
        dashscopeApiKeyConfigured: false,
        microphoneDisabled: true,
        model: "qwen-omni",
        endpoint: "wss://example.com",
        continuousListening: false,
        storeRawAudio: false,
        vadEnabled: true,
        vadThreshold: 0.5,
      },
    })
    renderWithProvider()
    const msg = await screen.findByText("Microphone disabled in Settings")
    expect(msg).toBeInTheDocument()
  })

  test("start button is disabled when microphone is disabled", async () => {
    vi.mocked(client.getConfig).mockResolvedValueOnce({
      schemaVersion: 1,
      path: ".",
      server: { bind: "127.0.0.1:7331" },
      auth: { token: "", tokenConfigured: false },
      tmux: { path: "tmux" },
      connections: [],
      ui: {
        theme: "dark",
        windowTheme: "dark",
        terminalFontSize: 14,
        terminalFontWeight: "normal",
      },
      intelligence: {
        enabled: false,
        providers: [],
        maxBytes: 4096,
        timeoutSec: 30,
        minSessionIntervalSec: 60,
        maxConcurrency: 2,
        cacheTTLSec: 300,
      },
      omni: {
        enabled: true,
        dashscopeApiKeyConfigured: false,
        microphoneDisabled: true,
        model: "qwen-omni",
        endpoint: "wss://example.com",
        continuousListening: false,
        storeRawAudio: false,
        vadEnabled: true,
        vadThreshold: 0.5,
      },
    })
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })
    const btn = await screen.findByRole("button", { name: /start listening/i })
    expect(btn).toBeDisabled()
  })

  test("shows history list when messages are loaded", async () => {
    vi.mocked(client.getOmniHistory).mockResolvedValueOnce([
      {
        id: "msg-1",
        conversationId: "default",
        role: "user",
        kind: "transcript",
        text: "hello there",
        createdAt: "2026-05-28T10:00:00Z",
      },
      {
        id: "msg-2",
        conversationId: "default",
        role: "assistant",
        kind: "action_result",
        text: "Executed: open_file",
        createdAt: "2026-05-28T10:00:05Z",
      },
    ])
    renderWithProvider()
    expect(await screen.findByText("hello there")).toBeInTheDocument()
    expect(screen.getByText("Executed: open_file")).toBeInTheDocument()
    expect(screen.getByText("You")).toBeInTheDocument()
    expect(screen.getByText("AI")).toBeInTheDocument()
  })

  test("sends typed text messages", () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "show sessions" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    expect(screen.getByText("show sessions")).toBeInTheDocument()
    expect(voiceClientMocks.send).toHaveBeenCalledWith({
      type: "text_message",
      text: "show sessions",
    })
  })

  test("keeps app settings closed when DashScope authorization fails", async () => {
    renderWithStateSetupAndProbe((ctx) => {
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "show sessions" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    act(() => {
      voiceClientMocks.onError?.({
        code: "unauthorized",
        message:
          "DashScope connection failed before it was established. Check the DashScope API key and endpoint region in AI Assistant settings.",
      })
    })

    await waitFor(() => {
      expect(screen.getByText(/DashScope connection failed before it was established/i)).toBeInTheDocument()
    })
    expect(screen.getByTestId("show-settings")).toHaveTextContent("false")
    expect(voiceClientMocks.close).toHaveBeenCalled()
  })

  test("opens macOS microphone permissions when capture is denied", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn() },
    })
    const openMicrophoneSettings = vi.fn().mockResolvedValue({
      ok: true,
      data: { opened: true },
    })
    const requestMicrophoneAccess = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        data: { granted: true },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: { granted: false },
      })
    window.emux!.voice.openMicrophoneSettings = openMicrophoneSettings
    window.emux!.voice.requestMicrophoneAccess = requestMicrophoneAccess
    audioPipelineMocks.startCapture.mockRejectedValueOnce(new Error("Permission denied"))

    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    fireEvent.click(screen.getByRole("button", { name: "Start listening" }))

    await waitFor(() => {
      expect(openMicrophoneSettings).toHaveBeenCalled()
    })
    expect(requestMicrophoneAccess).toHaveBeenCalled()
    expect(screen.getByText(/Microphone access denied/i)).toBeInTheDocument()
    expect(voiceClientMocks.connect).not.toHaveBeenCalled()
  })

  test("opens macOS microphone permissions before capture when system access is denied", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn() },
    })
    const openMicrophoneSettings = vi.fn().mockResolvedValue({
      ok: true,
      data: { opened: true },
    })
    const requestMicrophoneAccess = vi.fn().mockResolvedValue({
      ok: true,
      data: { granted: false },
    })
    window.emux!.voice.openMicrophoneSettings = openMicrophoneSettings
    window.emux!.voice.requestMicrophoneAccess = requestMicrophoneAccess

    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    fireEvent.click(screen.getByRole("button", { name: "Start listening" }))

    await waitFor(() => {
      expect(openMicrophoneSettings).toHaveBeenCalled()
    })
    expect(audioPipelineMocks.startCapture).not.toHaveBeenCalled()
    expect(voiceClientMocks.connect).not.toHaveBeenCalled()
  })

  test("keeps mic start available after sending typed text", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn() },
    })
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "show sessions" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))
    voiceClientMocks.onOpen?.()

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Start listening" })).toBeEnabled()
    })

    fireEvent.click(screen.getByRole("button", { name: "Start listening" }))

    await waitFor(() => {
      expect(audioPipelineMocks.startCapture).toHaveBeenCalledOnce()
    })
    expect(screen.getByRole("button", { name: "Stop listening" })).toBeInTheDocument()
  })

  test("leaves client VAD disabled so server VAD receives silence", async () => {
    vi.mocked(client.getConfig).mockResolvedValueOnce({
      schemaVersion: 1,
      path: ".",
      server: { bind: "127.0.0.1:7331" },
      auth: { token: "", tokenConfigured: false },
      tmux: { path: "tmux" },
      connections: [],
      ui: {
        theme: "dark",
        windowTheme: "dark",
        terminalFontSize: 14,
        terminalFontWeight: "normal",
      },
      intelligence: {
        enabled: false,
        providers: [],
        maxBytes: 4096,
        timeoutSec: 30,
        minSessionIntervalSec: 60,
        maxConcurrency: 2,
        cacheTTLSec: 300,
      },
      omni: {
        enabled: true,
        dashscopeApiKeyConfigured: false,
        microphoneDisabled: false,
        model: "qwen-omni",
        endpoint: "wss://example.com",
        continuousListening: false,
        storeRawAudio: false,
        vadEnabled: true,
        vadThreshold: 0.25,
      },
    })
    renderWithProvider()
    await waitFor(() => {
      expect(
        document
          .querySelector("[data-ai-assistant-state]")
          ?.getAttribute("data-ai-assistant-state"),
      ).toBe("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "show sessions" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    expect(audioPipelineMocks.constructor).toHaveBeenCalledWith(
      expect.objectContaining({
        vadEnabled: false,
        vadThreshold: 0,
      }),
    )
  })

  test("sends current connection context before typed text messages", () => {
    renderWithStateSetup((ctx) => {
      ctx.setConnections([{ name: "local", type: "local" }])
      ctx.setSelectedTargetName("local")
      ctx.setSelectedPane({ connectionName: "local", session: "main", window: "@1", pane: "%2" })
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "新建 Session, hana" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    expect(voiceClientMocks.send).toHaveBeenNthCalledWith(1, {
      type: "session_context",
      target: {
        targetName: "local",
        session: "main",
        window: "@1",
        pane: "%2",
      },
      connectionType: "local",
    })
    expect(voiceClientMocks.send).toHaveBeenNthCalledWith(2, {
      type: "text_message",
      text: "新建 Session, hana",
    })
  })

  test("navigates to a specific session from navigate_frontend intent", async () => {
    renderWithStateSetupAndProbe((ctx) => {
      ctx.setConnections([{ name: "local", type: "local" }])
      ctx.setSelectedTargetName("local")
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "open dev session" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "intent_received",
        skill: "navigate_frontend",
        params: { route: "session", target_name: "local", session_name: "dev" },
        confirmationRequired: false,
        callId: "call-navigate-session",
      })
    })

    await waitFor(() => {
      expect(screen.getByTestId("selected-pane")).toHaveTextContent("local/dev/@1/%1")
    })
    expect(client.listWindows).toHaveBeenCalledWith("local", "dev")
    expect(client.listPanes).toHaveBeenCalledWith("local", "dev", "@1")
    expect(voiceClientMocks.send).toHaveBeenCalledWith({
      type: "tool_result",
      skill: "navigate_frontend",
      callId: "call-navigate-session",
      output: {
        targetName: "local",
        session: "dev",
        window: "@1",
        pane: "%1",
      },
    })
  })

  test("switches to a window by 1-based voice ordinal", async () => {
    vi.mocked(client.listWindows).mockResolvedValueOnce({
      targetName: "local",
      session: "dev",
      mode: "local",
      data: [
        {
          ID: "@1",
          Name: "editor",
          Index: 0,
          Active: true,
          PaneCount: 1,
          ActivePaneID: "%1",
          ActivePaneTitle: "bash",
        },
        {
          ID: "@2",
          Name: "server",
          Index: 1,
          Active: false,
          PaneCount: 1,
          ActivePaneID: "%2",
          ActivePaneTitle: "node",
        },
      ],
    })
    vi.mocked(client.listPanes).mockResolvedValueOnce({
      targetName: "local",
      session: "dev",
      window: "@2",
      mode: "local",
      data: [
        {
          ID: "%2",
          Title: "node",
          Index: 0,
          Active: true,
          Width: 80,
          Height: 24,
          Left: 0,
          Top: 0,
        },
      ],
    })

    renderWithStateSetupAndProbe((ctx) => {
      ctx.setConnections([{ name: "local", type: "local" }])
      ctx.setSelectedTargetName("local")
      ctx.setSelectedPane({ connectionName: "local", session: "dev", window: "@1", pane: "%1" })
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "切换到第二个 window" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "intent_received",
        skill: "switch_window",
        params: { window_index: 2 },
        confirmationRequired: false,
      })
    })

    await waitFor(() => {
      expect(screen.getByTestId("selected-pane")).toHaveTextContent("local/dev/@2/%2")
    })
    expect(client.listPanes).toHaveBeenCalledWith("local", "dev", "@2")
  })

  test("deletes a numeric window voice target by resolving it to stable tmux window id", async () => {
    vi.mocked(client.listWindows)
      .mockResolvedValueOnce({
        targetName: "local",
        session: "dev",
        mode: "local",
        data: [
          {
            ID: "@1",
            Name: "editor",
            Index: 0,
            Active: true,
            PaneCount: 1,
            ActivePaneID: "%1",
            ActivePaneTitle: "bash",
          },
          {
            ID: "@2",
            Name: "server",
            Index: 1,
            Active: false,
            PaneCount: 1,
            ActivePaneID: "%2",
            ActivePaneTitle: "node",
          },
        ],
      })
      .mockResolvedValueOnce({
        targetName: "local",
        session: "dev",
        mode: "local",
        data: [
          {
            ID: "@1",
            Name: "editor",
            Index: 0,
            Active: true,
            PaneCount: 1,
            ActivePaneID: "%1",
            ActivePaneTitle: "bash",
          },
        ],
      })

    renderWithStateSetupAndProbe((ctx) => {
      ctx.setConnections([{ name: "local", type: "local" }])
      ctx.setSelectedTargetName("local")
      ctx.setSelectedPane({ connectionName: "local", session: "dev", window: "@1", pane: "%1" })
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "删除第二个 window" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))
    voiceClientMocks.send.mockClear()

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "intent_received",
        skill: "delete_window",
        params: { window_name: "2" },
        confirmationRequired: false,
        callId: "call-delete-window",
      })
    })

    await waitFor(() => {
      expect(client.killWindow).toHaveBeenCalledWith("local", "dev", "@2")
    })
    expect(voiceClientMocks.send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "tool_result",
        skill: "delete_window",
        callId: "call-delete-window",
      }),
    )
  })

  test("opens a specific project from navigate_frontend intent", async () => {
    renderWithStateSetupAndProbe((ctx) => {
      ctx.setConnections([{ name: "local", type: "local" }])
      ctx.setSelectedTargetName("local")
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "open project one" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "intent_received",
        skill: "navigate_frontend",
        params: { route: "projects", project_id: "proj-1" },
        confirmationRequired: false,
      })
    })

    await waitFor(() => {
      expect(screen.getByTestId("selected-project")).toHaveTextContent("proj-1")
    })
    expect(client.getProject).toHaveBeenCalledWith("proj-1")
  })

  test("sends context when get_current_focus intent arrives", () => {
    renderWithStateSetup((ctx) => {
      ctx.setConnections([{ name: "local", type: "local" }])
      ctx.setSelectedTargetName("local")
      ctx.setSelectedPane({ connectionName: "local", session: "main", window: "@1", pane: "%2" })
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "where am I" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))
    voiceClientMocks.send.mockClear()

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "intent_received",
        skill: "get_current_focus",
        params: {},
        confirmationRequired: false,
      })
    })

    expect(voiceClientMocks.send).toHaveBeenCalledWith({
      type: "session_context",
      target: {
        targetName: "local",
        session: "main",
        window: "@1",
        pane: "%2",
      },
      connectionType: "local",
    })
    expect(voiceClientMocks.send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "tool_result",
        skill: "get_current_focus",
        output: {
          type: "session_context",
          target: {
            targetName: "local",
            session: "main",
            window: "@1",
            pane: "%2",
          },
          connectionType: "local",
        },
      }),
    )
  })

  test("executes claude prompt in the current pane after confirmation", async () => {
    renderWithStateSetup((ctx) => {
      ctx.setConnections([{ name: "local", type: "local" }])
      ctx.setSelectedTargetName("local")
      ctx.setSelectedPane({ connectionName: "local", session: "dev", window: "@1", pane: "%1" })
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "claude fix Bob's test" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))
    voiceClientMocks.send.mockClear()

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "intent_received",
        skill: "run_claude_prompt",
        params: { prompt: "fix Bob's test\nnow" },
        confirmationRequired: true,
        confirmationId: "confirm-claude",
        callId: "call-claude",
      })
    })

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }))

    expect(voiceClientMocks.send).toHaveBeenCalledWith({
      type: "confirm_action",
      confirmationId: "confirm-claude",
    })
    await waitFor(() => {
      expect(client.sendKeysToPane).toHaveBeenCalledWith(
        "local",
        "dev",
        "@1",
        "%1",
        ["claude -p \"fix Bob's test now\"", "Enter"],
      )
    })
    expect(voiceClientMocks.send).toHaveBeenCalledWith({
      type: "tool_result",
      skill: "run_claude_prompt",
      callId: "call-claude",
      output: {
        targetName: "local",
        session: "dev",
        window: "@1",
        pane: "%1",
        agent: "claude",
        command: "claude -p \"fix Bob's test now\"",
      },
    })
  })

  test("returns run_project command errors to Omni", async () => {
    vi.mocked(client.sendKeysToPane).mockRejectedValueOnce(new Error("tmux failed"))

    renderWithStateSetup((ctx) => {
      ctx.setConnections([{ name: "local", type: "local" }])
      ctx.setSelectedTargetName("local")
      ctx.setSelectedPane({ connectionName: "local", session: "dev", window: "@1", pane: "%1" })
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "run project" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))
    voiceClientMocks.send.mockClear()

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "intent_received",
        skill: "run_project",
        params: {
          target_name: "local",
          session_name: "dev",
          window_name: "editor",
          pane_id: "%1",
          project_path: "/tmp/app",
          start_command: "bun dev",
        },
        confirmationRequired: false,
        callId: "call-run-project",
      })
    })

    await waitFor(() => {
      expect(client.sendKeysToPane).toHaveBeenCalledWith("local", "dev", "@1", "%1", [
        "cd \"/tmp/app\"",
        "Enter",
      ])
    })
    expect(voiceClientMocks.send).toHaveBeenCalledWith({
      type: "tool_result",
      skill: "run_project",
      callId: "call-run-project",
      error: "tmux failed",
    })
  })

  test("executes list_sessions intent with the real sessions API and returns tool result", async () => {
    vi.mocked(client.listSessions).mockResolvedValueOnce({
      targetName: "local",
      mode: "local",
      data: [
        { name: "emux", attached: false, windowCount: 1 },
        { name: "toa", attached: true, windowCount: 2 },
      ],
    })

    renderWithStateSetupAndProbe((ctx) => {
      ctx.setConnections([{ name: "local", type: "local" }])
      ctx.setSelectedTargetName("local")
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "show sessions" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))
    voiceClientMocks.send.mockClear()

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "intent_received",
        skill: "list_sessions",
        params: { target_name: "local" },
        confirmationRequired: false,
        callId: "call-1",
      })
    })

    await waitFor(() => {
      expect(screen.getByTestId("local-sessions")).toHaveTextContent("emux,toa")
    })
    expect(client.listSessions).toHaveBeenCalledWith("local")
    expect(voiceClientMocks.send).toHaveBeenCalledWith({
      type: "tool_result",
      skill: "list_sessions",
      callId: "call-1",
      output: {
        targetName: "local",
        count: 2,
        sessions: [
          { name: "emux", attached: false, windowCount: 1 },
          { name: "toa", attached: true, windowCount: 2 },
        ],
      },
    })
  })

  test("executes create_session intent immediately and returns tool result", async () => {
    vi.mocked(client.listSessions).mockResolvedValueOnce({
      targetName: "local",
      mode: "local",
      data: [{ name: "pp", attached: false, windowCount: 1 }],
    })

    renderWithStateSetupAndProbe((ctx) => {
      ctx.setConnections([{ name: "local", type: "local" }])
      ctx.setSelectedTargetName("local")
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "新建一个名叫 pp 的新 session" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))
    voiceClientMocks.send.mockClear()

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "intent_received",
        skill: "create_session",
        params: { target_name: "local", session_name: "pp" },
        confirmationRequired: false,
        callId: "call-create",
      })
    })

    await waitFor(() => {
      expect(screen.getByTestId("local-sessions")).toHaveTextContent("pp")
    })
    expect(client.createSession).toHaveBeenCalledWith("local", "pp")
    expect(client.listSessions).toHaveBeenCalledWith("local")
    expect(voiceClientMocks.send).toHaveBeenCalledWith({
      type: "tool_result",
      skill: "create_session",
      callId: "call-create",
      output: {
        targetName: "local",
        operation: {
          targetName: "local",
          operation: "create_session",
          mode: "local",
          status: "ok",
        },
        count: 1,
        sessions: [{ name: "pp", attached: false, windowCount: 1 }],
      },
    })
  })

  test("executes sessions.create backend route intent and returns tool result", async () => {
    vi.mocked(client.listSessions).mockResolvedValueOnce({
      targetName: "local",
      mode: "local",
      data: [{ name: "pp", attached: false, windowCount: 1 }],
    })

    renderWithStateSetupAndProbe((ctx) => {
      ctx.setConnections([{ name: "local", type: "local" }])
      ctx.setSelectedTargetName("local")
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "新建一个名叫 pp 的新 session" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))
    voiceClientMocks.send.mockClear()

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "intent_received",
        skill: "invoke_backend_route",
        params: {
          route_id: "sessions.create",
          params: { target_name: "local", session_name: "pp" },
        },
        confirmationRequired: false,
        callId: "call-route-create",
      })
    })

    await waitFor(() => {
      expect(client.createSession).toHaveBeenCalledWith("local", "pp")
    })
    expect(voiceClientMocks.send).toHaveBeenCalledWith({
      type: "tool_result",
      skill: "invoke_backend_route",
      callId: "call-route-create",
      output: {
        routeId: "sessions.create",
        targetName: "local",
        operation: {
          targetName: "local",
          operation: "create_session",
          mode: "local",
          status: "ok",
        },
        count: 1,
        sessions: [{ name: "pp", attached: false, windowCount: 1 }],
      },
    })
  })

  test("starts a new chat from new_chat intent", async () => {
    vi.mocked(client.getOmniHistory).mockResolvedValueOnce([
      {
        id: "msg-1",
        conversationId: "default",
        role: "user",
        kind: "transcript",
        text: "old message",
        createdAt: "2026-05-28T10:00:00Z",
      },
    ])
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    expect(await screen.findByText("old message")).toBeInTheDocument()

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "new chat" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "intent_received",
        skill: "new_chat",
        params: {},
        confirmationRequired: false,
      })
    })

    expect(client.clearOmniHistory).toHaveBeenCalledOnce()
    await waitFor(() => {
      expect(voiceClientMocks.close).toHaveBeenCalledOnce()
    })
    await screen.findByText("Ask AI with your voice")
    expect(screen.queryByText("old message")).not.toBeInTheDocument()
    expect(screen.queryByText("new chat")).not.toBeInTheDocument()
  })

  test("sends typed text messages when emux auth token is empty on localhost", () => {
    sessionStorage.removeItem("emux-auth-token")
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "show sessions" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    expect(screen.queryByText("Authentication token is missing")).not.toBeInTheDocument()
    expect(screen.getByText("show sessions")).toBeInTheDocument()
    expect(voiceClientMocks.send).toHaveBeenCalledWith({
      type: "text_message",
      text: "show sessions",
    })
  })

  test("plays audio replies during typed text conversations", () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "say hello" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    voiceClientMocks.onMessage?.({
      type: "audio_delta",
      pcm16Base64: "AAAA",
      sampleRate: 24000,
    })

    expect(audioPipelineMocks.enqueuePlayback).toHaveBeenCalledWith("AAAA", 24000)
  })

  test("mute keeps assistant text but skips voice playback", async () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    // Click to open volume popover
    fireEvent.click(screen.getByRole("button", { name: "Adjust AI voice volume" }))
    // Click to mute
    fireEvent.click(screen.getByRole("button", { name: "Mute AI voice" }))

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "say hello" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "assistant_delta",
        text: "Hello",
      })
      voiceClientMocks.onMessage?.({
        type: "audio_delta",
        pcm16Base64: "AAAA",
        sampleRate: 24000,
      })
    })

    expect(screen.getByText("Hello")).toBeInTheDocument()
    expect(audioPipelineMocks.enqueuePlayback).not.toHaveBeenCalled()
    expect(screen.getByRole("button", { name: "Unmute AI voice" })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
  })

  test("stopping mic capture keeps AI output and websocket alive", async () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    fireEvent.click(screen.getByRole("button", { name: "Start listening" }))

    await waitFor(() => {
      expect(audioPipelineMocks.startCapture).toHaveBeenCalledOnce()
    })

    fireEvent.click(screen.getByRole("button", { name: "Stop listening" }))

    expect(audioPipelineMocks.stopCapture).toHaveBeenCalledOnce()
    expect(audioPipelineMocks.stopPlayback).not.toHaveBeenCalled()
    expect(voiceClientMocks.close).not.toHaveBeenCalled()
    expect(voiceClientMocks.send).toHaveBeenCalledWith({ type: "stop_listening" })

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "audio_delta",
        pcm16Base64: "BBBB",
        sampleRate: 24000,
      })
    })

    expect(audioPipelineMocks.enqueuePlayback).toHaveBeenCalledWith("BBBB", 24000)
  })

  test("stop AI output cancels current response and ignores later deltas", () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "say hello" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "assistant_delta",
        text: "Hel",
      })
    })
    expect(screen.getByText("Hel")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Stop AI output" }))

    expect(audioPipelineMocks.stopPlayback).toHaveBeenCalled()
    expect(voiceClientMocks.send).toHaveBeenCalledWith({ type: "stop_response" })
    expect(screen.queryByText("Hel")).not.toBeInTheDocument()

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "assistant_delta",
        text: "lo",
      })
      voiceClientMocks.onMessage?.({
        type: "audio_delta",
        pcm16Base64: "CCCC",
        sampleRate: 24000,
      })
    })

    expect(screen.queryByText("lo")).not.toBeInTheDocument()
    expect(audioPipelineMocks.enqueuePlayback).not.toHaveBeenCalled()
  })

  test("shows assistant text while voice reply audio is streaming", async () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    await screen.findByText("Ask AI with your voice")

    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "say hello" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    await waitFor(() => {
      expect(voiceClientMocks.send).toHaveBeenCalledWith({
        type: "text_message",
        text: "say hello",
      })
    })

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "assistant_delta",
        text: "Hel",
      })
      voiceClientMocks.onMessage?.({
        type: "audio_delta",
        pcm16Base64: "AAAA",
        sampleRate: 24000,
      })
      voiceClientMocks.onMessage?.({
        type: "assistant_delta",
        text: "lo",
      })
    })

    await waitFor(() => {
      expect(screen.getByText("Live")).toBeInTheDocument()
      expect(screen.getByText("Hello")).toBeInTheDocument()
    })

    act(() => {
      voiceClientMocks.onMessage?.({
        type: "assistant_message",
        text: "Hello",
      })
    })

    await waitFor(() => {
      expect(screen.queryByText("Live")).not.toBeInTheDocument()
    })
    expect(screen.getByText("Hello")).toBeInTheDocument()
  })

  test("scrolls to the newest message during text conversations", async () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle")
    })

    const chat = document.querySelector(".voice-chat") as HTMLDivElement
    Object.defineProperty(chat, "scrollHeight", { configurable: true, value: 750 })
    fireEvent.change(screen.getByRole("textbox", { name: "Message AI Assistant" }), {
      target: { value: "show sessions" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    await waitFor(() => {
      expect(chat.scrollTop).toBe(750)
    })

    Object.defineProperty(chat, "scrollHeight", { configurable: true, value: 900 })
    voiceClientMocks.onMessage?.({
      type: "assistant_message",
      text: "Done",
    })

    await waitFor(() => {
      expect(chat.scrollTop).toBe(900)
    })
  })

  test("Hide AI Assistant button renders and is clickable", () => {
    renderWithStateSetup((ctx) => {
      ctx.setOmniStatus("idle" as OmniStatus)
      ctx.setShowAiAssistant(true)
    })

    expect(document.querySelector(".ai-assistant")).not.toBeNull()
    const hideBtn = screen.getByRole("button", { name: "Hide AI Assistant" })
    expect(hideBtn).toBeInTheDocument()
    fireEvent.click(hideBtn)
  })

  test("clears history when new chat button is clicked", async () => {
    vi.mocked(client.getOmniHistory).mockResolvedValueOnce([
      {
        id: "msg-1",
        conversationId: "default",
        role: "user",
        kind: "transcript",
        text: "old message",
        createdAt: "2026-05-28T10:00:00Z",
      },
    ])
    renderWithProvider()

    expect(await screen.findByText("old message")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "New chat" }))

    expect(client.clearOmniHistory).toHaveBeenCalledOnce()
    await screen.findByText("Ask AI with your voice")
    expect(screen.queryByText("old message")).not.toBeInTheDocument()
  })
})

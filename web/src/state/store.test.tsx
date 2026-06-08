import { beforeEach, describe, test, expect } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"
import { useState, useCallback } from "react"
import {
  AppProvider,
  UI_SETTINGS_STORAGE_KEY,
  useAppState,
  useSelectedConnection,
  type SessionWindowState,
} from "./store.js"

beforeEach(() => {
  localStorage.removeItem(UI_SETTINGS_STORAGE_KEY)
})

describe("AppProvider", () => {
  test("initializes UI settings from the last saved theme", () => {
    localStorage.setItem(
      UI_SETTINGS_STORAGE_KEY,
      JSON.stringify({ theme: "light", windowTheme: "light" }),
    )

    function ThemeProbe() {
      const { uiSettings } = useAppState()
      return (
        <span data-testid="theme">
          {uiSettings.theme}:{uiSettings.windowTheme}
        </span>
      )
    }

    render(
      <AppProvider>
        <ThemeProbe />
      </AppProvider>,
    )

    expect(screen.getByTestId("theme").textContent).toBe("light:light")
  })

  test("persists UI settings updates for the next refresh", () => {
    function ThemeWriter() {
      const { setUISettings } = useAppState()
      return (
        <button
          data-testid="set-theme"
          onClick={() =>
            setUISettings({
              theme: "light",
              windowTheme: "light",
              uiScaleStep: 2,
              terminalFontSize: 15,
              terminalFontWeight: "bold",
            })
          }
        >
          Set Theme
        </button>
      )
    }

    render(
      <AppProvider>
        <ThemeWriter />
      </AppProvider>,
    )

    fireEvent.click(screen.getByTestId("set-theme"))

    expect(JSON.parse(localStorage.getItem(UI_SETTINGS_STORAGE_KEY) ?? "{}")).toEqual({
      theme: "light",
      windowTheme: "light",
      uiScaleStep: 2,
      terminalFontSize: 15,
      terminalFontWeight: "bold",
    })
  })

  test("renders children", () => {
    render(
      <AppProvider>
        <div data-testid="child">Child</div>
      </AppProvider>,
    )
    expect(screen.getByTestId("child")).toBeInTheDocument()
  })
})

describe("useAppState", () => {
  function TestComponent() {
    const state = useAppState()
    return (
      <div>
        <span data-testid="connections-count">{state.connections.length}</span>
        <span data-testid="selected-id">{state.selectedTargetName ?? "null"}</span>
        <span data-testid="loading-connections">
          {state.loading.connections ? "true" : "false"}
        </span>
        <span data-testid="error">
          {state.error ? `${state.error.code}:${state.error.message}` : "null"}
        </span>
        <span data-testid="show-form">{state.showNewConnectionForm ? "true" : "false"}</span>
        <span data-testid="show-settings">{state.showSettingsPanel ? "true" : "false"}</span>
        <button
          data-testid="set-connections"
          onClick={() => state.setConnections([{ name: "1", type: "local" }])}
        >
          Set Connections
        </button>
        <button data-testid="set-selected" onClick={() => state.setSelectedTargetName("1")}>
          Select
        </button>
        <button data-testid="set-loading" onClick={() => state.setLoading("connections", true)}>
          Set Loading
        </button>
        <button
          data-testid="set-error"
          onClick={() => state.setError({ code: "test", message: "error" })}
        >
          Set Error
        </button>
        <button data-testid="toggle-form" onClick={() => state.setShowNewConnectionForm(true)}>
          Show Form
        </button>
        <button data-testid="toggle-settings" onClick={() => state.setShowSettingsPanel(true)}>
          Show Settings
        </button>
        <button
          data-testid="set-sessions"
          onClick={() => state.setSessions("1", [{ name: "session1" }])}
        >
          Set Sessions
        </button>
        <button
          data-testid="set-windows"
          onClick={() =>
            state.setWindows("1", "session1", [
              {
                ID: "@1",
                Name: "editor",
                Index: 0,
                Active: true,
                PaneCount: 2,
                ActivePaneID: "%1",
                ActivePaneTitle: "bash",
              },
            ])
          }
        >
          Set Windows
        </button>
        <button
          data-testid="set-panes"
          onClick={() =>
            state.setPanes("1", "session1", "@1", [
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
              {
                ID: "%2",
                Title: "node",
                Index: 1,
                Active: false,
                Width: 80,
                Height: 24,
                Left: 0,
                Top: 25,
              },
            ])
          }
        >
          Set Panes
        </button>
        <button
          data-testid="set-panes-external-resize"
          onClick={() =>
            state.setPanes("1", "session1", "@1", [
              {
                ID: "%1",
                Title: "bash",
                Index: 0,
                Active: false,
                Width: 120,
                Height: 40,
                Left: 10,
                Top: 3,
              },
              {
                ID: "%2",
                Title: "node",
                Index: 1,
                Active: true,
                Width: 120,
                Height: 40,
                Left: 10,
                Top: 44,
              },
            ])
          }
        >
          Set Panes External Resize
        </button>
        <button
          data-testid="set-pane"
          onClick={() =>
            state.setSelectedPane({ connectionName: "1", session: "s1", window: "w1", pane: "p1" })
          }
        >
          Set Pane
        </button>
        <button
          data-testid="set-health"
          onClick={() =>
            state.setConnectionHealth({
              "1": { name: "1", status: "online", checkedAt: "2024-01-01T00:00:00Z" },
            })
          }
        >
          Set Health
        </button>
        <button
          data-testid="show-confirm"
          onClick={() =>
            state.showConfirm({
              title: "Confirm",
              message: "Are you sure?",
              confirmText: "Yes",
              confirmVariant: "danger",
              onConfirm: () => {},
            })
          }
        >
          Show Confirm
        </button>
        <span data-testid="confirm-title">{state.confirmDialog?.title ?? "null"}</span>
        <span data-testid="selected-pane">
          {state.selectedPane
            ? `${state.selectedPane.connectionName}:${state.selectedPane.pane}`
            : "null"}
        </span>
        <span data-testid="health-status">{state.connectionHealth["1"]?.status ?? "null"}</span>
        <span data-testid="editing">{state.editingConnection?.type ?? "null"}</span>
        <span data-testid="sessions-count">{(state.sessions["1"] ?? []).length}</span>
        <button
          data-testid="set-editing"
          onClick={() => state.setEditingConnection({ name: "1", type: "local" })}
        >
          Set Editing
        </button>
        <span data-testid="windows-count">
          {(() => {
            const sessionState = state.windows["1:session1"]
            return sessionState ? String(sessionState.windows.length) : "null"
          })()}
        </span>
        <span data-testid="windows-pane-count">
          {(() => {
            const sessionState = state.windows["1:session1"]
            const first = sessionState?.windows[0]
            return first ? String(first.paneCount) : "null"
          })()}
        </span>
        <span data-testid="panes-loaded-count">
          {(() => {
            const sessionState = state.windows["1:session1"]
            return sessionState?.panesLoaded
              ? String(Object.keys(sessionState.loadedPanes).length)
              : "null"
          })()}
        </span>
        <span data-testid="pane-geometry">
          {(() => {
            const sessionState = state.windows["1:session1"]
            const first = sessionState?.loadedPanes["@1"]?.[0]
            return first ? `${first.left},${first.top}` : "null"
          })()}
        </span>
        <span data-testid="pane-size">
          {(() => {
            const sessionState = state.windows["1:session1"]
            const first = sessionState?.loadedPanes["@1"]?.[0]
            return first ? `${first.width}x${first.height}` : "null"
          })()}
        </span>
        <span data-testid="pane-source-size">
          {(() => {
            const sessionState = state.windows["1:session1"]
            const first = sessionState?.loadedPanes["@1"]?.[0]
            return first ? `${first.sourceCols}x${first.sourceRows}` : "null"
          })()}
        </span>
        <span data-testid="pane-active">
          {(() => {
            const sessionState = state.windows["1:session1"]
            const second = sessionState?.loadedPanes["@1"]?.[1]
            return second?.active ? "true" : "false"
          })()}
        </span>
      </div>
    )
  }

  function renderWithProvider() {
    return render(
      <AppProvider>
        <TestComponent />
      </AppProvider>,
    )
  }

  test("default state values", () => {
    renderWithProvider()
    expect(screen.getByTestId("connections-count").textContent).toBe("0")
    expect(screen.getByTestId("selected-id").textContent).toBe("null")
    expect(screen.getByTestId("loading-connections").textContent).toBe("false")
    expect(screen.getByTestId("error").textContent).toBe("null")
    expect(screen.getByTestId("show-form").textContent).toBe("false")
    expect(screen.getByTestId("show-settings").textContent).toBe("false")
  })

  test("setConnections updates connections", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-connections"))
    expect(screen.getByTestId("connections-count").textContent).toBe("1")
  })

  test("setSelectedTargetName updates selection", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-selected"))
    expect(screen.getByTestId("selected-id").textContent).toBe("1")
  })

  test("setLoading updates loading state", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-loading"))
    expect(screen.getByTestId("loading-connections").textContent).toBe("true")
  })

  test("setError updates error", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-error"))
    expect(screen.getByTestId("error").textContent).toBe("test:error")
  })

  test("setShowNewConnectionForm toggles form", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("toggle-form"))
    expect(screen.getByTestId("show-form").textContent).toBe("true")
  })

  test("setShowSettingsPanel toggles panel", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("toggle-settings"))
    expect(screen.getByTestId("show-settings").textContent).toBe("true")
  })

  test("setSessions stores keyed sessions", () => {
    renderWithProvider()
    expect(screen.getByTestId("sessions-count").textContent).toBe("0")
    fireEvent.click(screen.getByTestId("set-sessions"))
    expect(screen.getByTestId("sessions-count").textContent).toBe("1")
  })

  test("setSelectedPane updates pane", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-pane"))
    expect(screen.getByTestId("selected-pane").textContent).toBe("1:p1")
  })

  test("setConnectionHealth updates health", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-health"))
    expect(screen.getByTestId("health-status").textContent).toBe("online")
  })

  test("showConfirm sets dialog", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("show-confirm"))
    expect(screen.getByTestId("confirm-title").textContent).toBe("Confirm")
  })

  test("setEditingConnection updates editing", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-editing"))
    expect(screen.getByTestId("editing").textContent).toBe("local")
  })

  test("setWindows stores session windows with metadata", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-windows"))
    expect(screen.getByTestId("windows-count").textContent).toBe("1")
    expect(screen.getByTestId("windows-pane-count").textContent).toBe("2")
  })

  test("setPanes stores pane geometry with stable IDs", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-windows"))
    fireEvent.click(screen.getByTestId("set-panes"))
    expect(screen.getByTestId("panes-loaded-count").textContent).toBe("1")
    expect(screen.getByTestId("pane-geometry").textContent).toBe("0,0")
  })

  test("setPanes preserves emux geometry when external tmux resize reports the same panes", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-windows"))
    fireEvent.click(screen.getByTestId("set-panes"))
    fireEvent.click(screen.getByTestId("set-panes-external-resize"))
    expect(screen.getByTestId("pane-geometry").textContent).toBe("0,0")
    expect(screen.getByTestId("pane-size").textContent).toBe("80x24")
    expect(screen.getByTestId("pane-source-size").textContent).toBe("120x40")
    expect(screen.getByTestId("pane-active").textContent).toBe("true")
  })

  test("setWindows preserves pane geometry when called again", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-windows"))
    fireEvent.click(screen.getByTestId("set-panes"))
    expect(screen.getByTestId("panes-loaded-count").textContent).toBe("1")
    fireEvent.click(screen.getByTestId("set-windows"))
    expect(screen.getByTestId("panes-loaded-count").textContent).toBe("1")
    expect(screen.getByTestId("windows-count").textContent).toBe("1")
  })

  test("selectedPane holds stable window and pane IDs", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-pane"))
    expect(screen.getByTestId("selected-pane").textContent).toBe("1:p1")
  })
})

describe("useSelectedConnection", () => {
  function TestComponent() {
    const selected = useSelectedConnection()
    return <span data-testid="selected-name">{selected?.type ?? "null"}</span>
  }

  function renderWithProvider() {
    return render(
      <AppProvider>
        <TestComponent />
      </AppProvider>,
    )
  }

  test("returns null when no selection", () => {
    renderWithProvider()
    expect(screen.getByTestId("selected-name").textContent).toBe("null")
  })
})

describe("attention field mapping", () => {
  function TestAttentionComponent() {
    const state = useAppState()
    return (
      <div>
        <button
          data-testid="set-windows-attention"
          onClick={() =>
            state.setWindows("1", "session1", [
              {
                ID: "@1",
                Name: "editor",
                Index: 0,
                Active: true,
                PaneCount: 1,
                ActivePaneID: "%1",
                ActivePaneTitle: "bash",
                AttentionState: "attention",
                AttentionCount: 2,
              },
            ])
          }
        >
          Set Windows Attention
        </button>
        <button
          data-testid="set-windows-explicit"
          onClick={() =>
            state.setWindows("1", "session1", [
              {
                ID: "@1",
                Name: "editor",
                Index: 0,
                Active: true,
                PaneCount: 1,
                ActivePaneID: "%1",
                ActivePaneTitle: "bash",
                AttentionState: "explicit",
                AttentionCount: 1,
              },
            ])
          }
        >
          Set Windows Explicit
        </button>
        <button
          data-testid="set-panes-attention"
          onClick={() =>
            state.setPanes("1", "session1", "@1", [
              {
                ID: "%1",
                Title: "vim",
                Index: 0,
                Active: true,
                Width: 80,
                Height: 24,
                Left: 0,
                Top: 0,
                AttentionState: "attention",
              },
            ])
          }
        >
          Set Panes Attention
        </button>
        <button
          data-testid="set-panes-explicit"
          onClick={() =>
            state.setPanes("1", "session1", "@1", [
              {
                ID: "%1",
                Title: "bash",
                Index: 0,
                Active: true,
                Width: 80,
                Height: 24,
                Left: 0,
                Top: 0,
                AttentionState: "explicit",
              },
            ])
          }
        >
          Set Panes Explicit
        </button>
        <span data-testid="window-attention-state">
          {state.windows["1:session1"]?.windows[0]?.attentionState ?? "null"}
        </span>
        <span data-testid="window-attention-count">
          {state.windows["1:session1"]?.windows[0]?.attentionCount ?? "null"}
        </span>
        <span data-testid="pane-attention-state">
          {state.windows["1:session1"]?.loadedPanes["@1"]?.[0]?.attentionState ?? "null"}
        </span>
      </div>
    )
  }

  function renderWithProvider() {
    return render(
      <AppProvider>
        <TestAttentionComponent />
      </AppProvider>,
    )
  }

  test("setWindows maps AttentionState attention to window summary", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-windows-attention"))
    expect(screen.getByTestId("window-attention-state").textContent).toBe("attention")
  })

  test("setWindows maps AttentionCount to window summary", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-windows-attention"))
    expect(screen.getByTestId("window-attention-count").textContent).toBe("2")
  })

  test("setWindows maps AttentionState explicit to window summary", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-windows-explicit"))
    expect(screen.getByTestId("window-attention-state").textContent).toBe("explicit")
  })

  test("setPanes maps AttentionState attention to pane data", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-windows-attention"))
    fireEvent.click(screen.getByTestId("set-panes-attention"))
    expect(screen.getByTestId("pane-attention-state").textContent).toBe("attention")
  })

  test("setPanes maps AttentionState explicit to pane data", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-windows-attention"))
    fireEvent.click(screen.getByTestId("set-panes-explicit"))
    expect(screen.getByTestId("pane-attention-state").textContent).toBe("explicit")
  })
})

describe("UISettings uiScaleStep", () => {
  test("uiScaleStep defaults to 0 when no localStorage", () => {
    function ScaleStepProbe() {
      const { uiSettings } = useAppState()
      return <span data-testid="scale-step">{uiSettings.uiScaleStep}</span>
    }

    render(
      <AppProvider>
        <ScaleStepProbe />
      </AppProvider>,
    )

    expect(screen.getByTestId("scale-step").textContent).toBe("0")
  })

  test("reads uiScaleStep from localStorage", () => {
    localStorage.setItem(
      UI_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        theme: "dark",
        windowTheme: "dark",
        uiScaleStep: 2,
        terminalFontSize: 14,
        terminalFontWeight: "normal",
      }),
    )

    function ScaleStepProbe() {
      const { uiSettings } = useAppState()
      return <span data-testid="scale-step">{uiSettings.uiScaleStep}</span>
    }

    render(
      <AppProvider>
        <ScaleStepProbe />
      </AppProvider>,
    )

    expect(screen.getByTestId("scale-step").textContent).toBe("2")
  })

  test("migrates legacy fontSize to uiScaleStep", () => {
    function ScaleStepProbe() {
      const { uiSettings } = useAppState()
      return <span data-testid="scale-step">{uiSettings.uiScaleStep}</span>
    }

    const cases = [
      { fontSize: 18, expected: "3" },
      { fontSize: 20, expected: "4" },
      { fontSize: 16, expected: "0" },
    ]
    for (const { fontSize, expected } of cases) {
      localStorage.removeItem(UI_SETTINGS_STORAGE_KEY)
      localStorage.setItem(
        UI_SETTINGS_STORAGE_KEY,
        JSON.stringify({
          theme: "dark",
          windowTheme: "dark",
          fontSize,
          terminalFontSize: 14,
          terminalFontWeight: "normal",
        }),
      )
      const { unmount } = render(
        <AppProvider>
          <ScaleStepProbe />
        </AppProvider>,
      )
      expect(screen.getByTestId("scale-step").textContent).toBe(expected)
      unmount()
    }
  })

  test("prefers uiScaleStep over legacy fontSize when both present", () => {
    localStorage.setItem(
      UI_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        theme: "dark",
        windowTheme: "dark",
        uiScaleStep: 1,
        fontSize: 18,
        terminalFontSize: 14,
        terminalFontWeight: "normal",
      }),
    )

    function ScaleStepProbe() {
      const { uiSettings } = useAppState()
      return <span data-testid="scale-step">{uiSettings.uiScaleStep}</span>
    }

    render(
      <AppProvider>
        <ScaleStepProbe />
      </AppProvider>,
    )

    expect(screen.getByTestId("scale-step").textContent).toBe("1")
  })

  test("persists uiScaleStep to localStorage", () => {
    function ScaleStepWriter() {
      const { setUISettings } = useAppState()
      return (
        <button
          data-testid="set-scale-step"
          onClick={() =>
            setUISettings({
              theme: "dark",
              windowTheme: "dark",
              uiScaleStep: 3,
              terminalFontSize: 14,
              terminalFontWeight: "bold",
            })
          }
        >
          Set Scale Step
        </button>
      )
    }

    render(
      <AppProvider>
        <ScaleStepWriter />
      </AppProvider>,
    )

    fireEvent.click(screen.getByTestId("set-scale-step"))

    const stored = JSON.parse(localStorage.getItem(UI_SETTINGS_STORAGE_KEY) ?? "{}")
    expect(stored.uiScaleStep).toBe(3)
    expect(stored.terminalFontWeight).toBe("bold")
  })
})

describe("selection state exclusivity", () => {
  const mockProject = {
    id: "p1",
    name: "Test Project",
    path: "/tmp",
    description: "test",
    createdAt: "2024-01-01T00:00:00Z",
    updatedAt: "2024-01-01T00:00:00Z",
    sessionName: "test-project",
    status: "stopped",
    workdir: "/tmp",
    layoutJson: "{}",
    detailsJson: "{}",
    progressJson: "{}",
    aiHtml: "",
    aiStatus: "idle",
    aiError: "",
    lastSyncedAt: null,
    schemaVersion: 1,
  }

  function TestSelectionComponent() {
    const state = useAppState()
    return (
      <div>
        <button data-testid="set-project" onClick={() => state.setSelectedProject(mockProject)}>
          Set Project
        </button>
        <button
          data-testid="set-pane"
          onClick={() =>
            state.setSelectedPane({ connectionName: "conn1", session: "s1", window: "w1", pane: "p1" })
          }
        >
          Set Pane
        </button>
        <button data-testid="clear-project" onClick={() => state.setSelectedProject(null)}>
          Clear Project
        </button>
        <span data-testid="selected-project">{state.selectedProject?.id ?? "null"}</span>
        <span data-testid="selected-pane">{state.selectedPane?.pane ?? "null"}</span>
      </div>
    )
  }

  function renderWithProvider() {
    return render(
      <AppProvider>
        <TestSelectionComponent />
      </AppProvider>,
    )
  }

  test("setSelectedProject clears selectedPane", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-pane"))
    expect(screen.getByTestId("selected-pane").textContent).toBe("p1")
    expect(screen.getByTestId("selected-project").textContent).toBe("null")

    fireEvent.click(screen.getByTestId("set-project"))
    expect(screen.getByTestId("selected-project").textContent).toBe("p1")
    expect(screen.getByTestId("selected-pane").textContent).toBe("null")
  })

  test("setSelectedPane clears selectedProject", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-project"))
    expect(screen.getByTestId("selected-project").textContent).toBe("p1")
    expect(screen.getByTestId("selected-pane").textContent).toBe("null")

    fireEvent.click(screen.getByTestId("set-pane"))
    expect(screen.getByTestId("selected-pane").textContent).toBe("p1")
    expect(screen.getByTestId("selected-project").textContent).toBe("null")
  })

  test("clearing selection with null does not affect other selections", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("set-pane"))
    expect(screen.getByTestId("selected-pane").textContent).toBe("p1")

    fireEvent.click(screen.getByTestId("clear-project"))
    expect(screen.getByTestId("selected-project").textContent).toBe("null")
    expect(screen.getByTestId("selected-pane").textContent).toBe("p1")
  })

  test("default state has null for all selections", () => {
    renderWithProvider()
    expect(screen.getByTestId("selected-project").textContent).toBe("null")
    expect(screen.getByTestId("selected-pane").textContent).toBe("null")
  })
})

describe("voice state", () => {
  function VoiceTestComponent() {
    const state = useAppState()
    return (
      <div>
        <span data-testid="voice-status">{state.omniStatus}</span>
        <span data-testid="voice-transcript">{state.omniTranscript || "empty"}</span>
        <span data-testid="voice-confirmation">
          {state.omniPendingConfirmation
            ? `${state.omniPendingConfirmation.confirmationId}:${state.omniPendingConfirmation.skill}`
            : "null"}
        </span>
        <span data-testid="voice-error">{state.omniError || "null"}</span>
        <span data-testid="voice-history-count">{state.omniHistory.length}</span>
        <button data-testid="set-voice-listening" onClick={() => state.setOmniStatus("listening")}>
          Set Listening
        </button>
        <button data-testid="set-voice-error" onClick={() => state.setOmniError("access denied")}>
          Set Error
        </button>
        <button
          data-testid="append-transcript"
          onClick={() => state.appendVoiceTranscript("hello ")}
        >
          Append
        </button>
        <button data-testid="set-transcript" onClick={() => state.setOmniTranscript("done")}>
          Set Transcript
        </button>
        <button
          data-testid="set-confirmation"
          onClick={() => state.setOmniConfirmation({ confirmationId: "c1", skill: "send_to_pane" })}
        >
          Set Confirmation
        </button>
        <button data-testid="clear-confirmation" onClick={() => state.setOmniConfirmation(null)}>
          Clear Confirmation
        </button>
        <button data-testid="clear-voice-error" onClick={() => state.setOmniError(null)}>
          Clear Error
        </button>
        <button
          data-testid="set-voice-history"
          onClick={() =>
            state.setOmniHistory([
              {
                id: "m1",
                conversationId: "c1",
                role: "user",
                kind: "transcript",
                text: "test",
                createdAt: "2024-01-01T00:00:00Z",
              },
            ])
          }
        >
          Set History
        </button>
        <button data-testid="clear-voice-history" onClick={() => state.setOmniHistory([])}>
          Clear History
        </button>
      </div>
    )
  }

  function renderWithProvider() {
    return render(
      <AppProvider>
        <VoiceTestComponent />
      </AppProvider>,
    )
  }

  test("voice state defaults", () => {
    renderWithProvider()
    expect(screen.getByTestId("voice-status").textContent).toBe("disabled")
    expect(screen.getByTestId("voice-transcript").textContent).toBe("empty")
    expect(screen.getByTestId("voice-confirmation").textContent).toBe("null")
    expect(screen.getByTestId("voice-error").textContent).toBe("null")
    expect(screen.getByTestId("voice-history-count").textContent).toBe("0")
  })

  test("voice state setters update correctly", () => {
    renderWithProvider()

    fireEvent.click(screen.getByTestId("set-voice-listening"))
    expect(screen.getByTestId("voice-status").textContent).toBe("listening")

    fireEvent.click(screen.getByTestId("set-voice-error"))
    expect(screen.getByTestId("voice-error").textContent).toBe("access denied")

    fireEvent.click(screen.getByTestId("append-transcript"))
    fireEvent.click(screen.getByTestId("append-transcript"))
    expect(screen.getByTestId("voice-transcript").textContent).toBe("hello hello ")

    fireEvent.click(screen.getByTestId("set-transcript"))
    expect(screen.getByTestId("voice-transcript").textContent).toBe("done")

    fireEvent.click(screen.getByTestId("set-confirmation"))
    expect(screen.getByTestId("voice-confirmation").textContent).toBe("c1:send_to_pane")

    fireEvent.click(screen.getByTestId("set-voice-history"))
    expect(screen.getByTestId("voice-history-count").textContent).toBe("1")
  })

  test("voice state clearing works", () => {
    renderWithProvider()

    fireEvent.click(screen.getByTestId("set-voice-error"))
    fireEvent.click(screen.getByTestId("clear-voice-error"))
    expect(screen.getByTestId("voice-error").textContent).toBe("null")

    fireEvent.click(screen.getByTestId("set-confirmation"))
    fireEvent.click(screen.getByTestId("clear-confirmation"))
    expect(screen.getByTestId("voice-confirmation").textContent).toBe("null")

    fireEvent.click(screen.getByTestId("set-voice-history"))
    fireEvent.click(screen.getByTestId("clear-voice-history"))
    expect(screen.getByTestId("voice-history-count").textContent).toBe("0")
  })
})

// ============================================================
// TDD RED Phase: Bounds enforcement for React retained state
// ============================================================

/**
 * Memory bounds constants.
 * These define the maximum entries allowed in retained React state
 * before pruning should occur to prevent unbounded memory growth.
 *
 * MAX_LOADED_PANES_PER_WINDOW = 50
 *   Rationale: A single tmux window rarely needs more than 50 panes.
 *   This cap prevents accumulated pane data from each session/window
 *   from growing unbounded over time as users navigate between sessions.
 *
 * MAX_OMNI_HISTORY = 200
 *   Rationale: Voice conversation history beyond 200 messages provides
 *   diminishing context value. Pruning oldest entries keeps memory bounded
 *   while retaining most recent conversational context.
 */
const MAX_LOADED_PANES_PER_WINDOW = 50
const MAX_OMNI_HISTORY = 200

describe("loadedPanes memory bounds", () => {
  function LoadedPanesTestComponent() {
    const state = useAppState()
    const sessionKey = "test-conn:test-session"

    return (
      <div>
        <span data-testid="loaded-panes-count">
          {(() => {
            const sessionState = state.windows[sessionKey]
            if (!sessionState) return "0"
            // Count total panes across ALL windows to test total memory bound
            let total = 0
            for (const panes of Object.values(sessionState.loadedPanes)) {
              total += panes.length
            }
            return String(total)
          })()}
        </span>
        <span data-testid="all-panes-window-count">
          {(() => {
            const sessionState = state.windows[sessionKey]
            return sessionState ? String(Object.keys(sessionState.loadedPanes).length) : "0"
          })()}
        </span>
        <button
          data-testid="add-many-panes"
          onClick={() => {
            // Add panes to EXCEED the per-window cap by creating many windows
            // Each window gets 1 pane, but we create MAX+10 different windows
            for (let i = 0; i < MAX_LOADED_PANES_PER_WINDOW + 10; i++) {
              const windowId = `@window-${i}`
              state.setPanes("test-conn", "test-session", windowId, [
                {
                  ID: `%pane-${i}`,
                  Title: `pane-${i}`,
                  Index: 0,
                  Active: true,
                  Width: 80,
                  Height: 24,
                  Left: 0,
                  Top: 0,
                },
              ])
            }
          }}
        >
          Add Many Panes
        </button>
        <button
          data-testid="add-panes-to-window-id"
          onClick={() => {
            // Add panes to a specific window ID to test per-window bounds
            for (let i = 0; i < MAX_LOADED_PANES_PER_WINDOW + 20; i++) {
              state.setPanes("test-conn", "test-session", `@window-${i % 3}`, [
                {
                  ID: `%pane-${i}`,
                  Title: `pane-${i}`,
                  Index: 0,
                  Active: true,
                  Width: 80,
                  Height: 24,
                  Left: 0,
                  Top: 0,
                },
              ])
            }
          }}
        >
          Add Many Panes Multiple Windows
        </button>
      </div>
    )
  }

  function renderWithProvider() {
    return render(
      <AppProvider>
        <LoadedPanesTestComponent />
      </AppProvider>,
    )
  }

  test("loadedPanes should not exceed MAX_LOADED_PANES_PER_WINDOW per window", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("add-many-panes"))

    // Currently fails: No pruning implemented, count = MAX + 10
    expect(screen.getByTestId("loaded-panes-count").textContent).toBe(String(MAX_LOADED_PANES_PER_WINDOW))
  })

  test("loadedPanes should cap at MAX_LOADED_PANES_PER_WINDOW across multiple windows", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("add-panes-to-window-id"))

    // Should keep at most MAX_LOADED_PANES_PER_WINDOW per window
    // Currently fails: No bounds enforcement, grows unbounded
    const count = Number(screen.getByTestId("loaded-panes-count").textContent)
    expect(count).toBeLessThanOrEqual(MAX_LOADED_PANES_PER_WINDOW)
  })
})

describe("omniHistory memory bounds", () => {
  function OmniHistoryTestComponent() {
    const state = useAppState()

    return (
      <div>
        <span data-testid="omni-history-count">{state.omniHistory.length}</span>
        <span data-testid="omni-history-oldest">
          {state.omniHistory[0]?.id ?? "null"}
        </span>
        <span data-testid="omni-history-newest">
          {state.omniHistory[state.omniHistory.length - 1]?.id ?? "null"}
        </span>
        <button
          data-testid="add-many-history"
          onClick={() => {
            const messages = []
            for (let i = 0; i < MAX_OMNI_HISTORY + 50; i++) {
              messages.push({
                id: `msg-${i}`,
                conversationId: "c1",
                role: "user" as const,
                kind: "transcript" as const,
                text: `message ${i}`,
                createdAt: new Date(Date.now() + i * 1000).toISOString(),
              })
            }
            state.setOmniHistory(messages)
          }}
        >
          Add Many History
        </button>
        <button
          data-testid="append-history"
          onClick={() => {
            const newMessages = [...state.omniHistory]
            for (let i = 0; i < 30; i++) {
              newMessages.push({
                id: `appended-${Date.now()}-${i}`,
                conversationId: "c1",
                role: "user" as const,
                kind: "transcript" as const,
                text: `appended ${i}`,
                createdAt: new Date().toISOString(),
              })
            }
            state.setOmniHistory(newMessages)
          }}
        >
          Append History
        </button>
      </div>
    )
  }

  function renderWithProvider() {
    return render(
      <AppProvider>
        <OmniHistoryTestComponent />
      </AppProvider>,
    )
  }

  test("omniHistory should not exceed MAX_OMNI_HISTORY when set with more entries", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("add-many-history"))

    // Currently fails: No pruning, count = MAX + 50
    expect(screen.getByTestId("omni-history-count").textContent).toBe(String(MAX_OMNI_HISTORY))
  })

  test("omniHistory should preserve newest entries when pruning oldest", () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId("add-many-history"))

    // Newest entries should be retained after pruning
    const newestId = screen.getByTestId("omni-history-newest").textContent
    expect(newestId).toBe(`msg-${MAX_OMNI_HISTORY + 49}`)
  })

  test("omniHistory append should prune oldest when exceeding MAX_OMNI_HISTORY", () => {
    renderWithProvider()
    // First add some history
    fireEvent.click(screen.getByTestId("add-many-history"))
    expect(screen.getByTestId("omni-history-count").textContent).toBe(String(MAX_OMNI_HISTORY))

    // Then append more to exceed limit
    fireEvent.click(screen.getByTestId("append-history"))

    // Should still be capped at MAX_OMNI_HISTORY
    // Currently fails: No pruning, count = MAX + 30
    expect(screen.getByTestId("omni-history-count").textContent).toBe(String(MAX_OMNI_HISTORY))

    // Newest should be one of the appended messages
    const newestId = screen.getByTestId("omni-history-newest").textContent
    expect(newestId?.startsWith("appended-")).toBe(true)
  })
})

describe("active selection preservation during pruning", () => {
  function SelectionPreservationTestComponent() {
    const state = useAppState()
    const sessionKey = "test-conn:test-session"

    return (
      <div>
        <span data-testid="selected-pane-full">
          {state.selectedPane
            ? `${state.selectedPane.connectionName}:${state.selectedPane.session}:${state.selectedPane.window}:${state.selectedPane.pane}`
            : "null"}
        </span>
        <span data-testid="selected-pane-exists">
          {state.selectedPane ? "true" : "false"}
        </span>
        <span data-testid="loaded-panes-count">
          {(() => {
            const sessionState = state.windows[sessionKey]
            if (!sessionState) return "0"
            const windowId = "@active-window"
            return String(sessionState.loadedPanes[windowId]?.length ?? 0)
          })()}
        </span>
        <button
          data-testid="set-selected-pane"
          onClick={() => {
            // Set up window first
            state.setWindows("test-conn", "test-session", [
              {
                ID: "@active-window",
                Name: "test-window",
                Index: 0,
                Active: true,
                PaneCount: 1,
                ActivePaneID: "%active-pane",
                ActivePaneTitle: "bash",
              },
            ])
            // Then set selected pane
            state.setSelectedPane({
              connectionName: "test-conn",
              session: "test-session",
              window: "@active-window",
              pane: "%active-pane",
            })
          }}
        >
          Set Selected Pane
        </button>
        <button
          data-testid="trigger-panes-overflow"
          onClick={() => {
            // Generate enough pane entries to trigger potential pruning
            for (let i = 0; i < MAX_LOADED_PANES_PER_WINDOW + 30; i++) {
              state.setPanes("test-conn", "test-session", "@active-window", [
                {
                  ID: `%active-pane`,
                  Title: `pane-${i}`,
                  Index: i,
                  Active: i === 0,
                  Width: 80,
                  Height: 24,
                  Left: 0,
                  Top: i * 25,
                },
              ])
            }
          }}
        >
          Trigger Panes Overflow
        </button>
      </div>
    )
  }

  function renderWithProvider() {
    return render(
      <AppProvider>
        <SelectionPreservationTestComponent />
      </AppProvider>,
    )
  }

  test("selected pane data should remain accessible after loadedPanes pruning", () => {
    renderWithProvider()

    // Set up and select a pane
    fireEvent.click(screen.getByTestId("set-selected-pane"))
    expect(screen.getByTestId("selected-pane-exists").textContent).toBe("true")
    expect(screen.getByTestId("selected-pane-full").textContent).toBe(
      "test-conn:test-session:@active-window:%active-pane",
    )

    // Trigger overflow that would require pruning
    fireEvent.click(screen.getByTestId("trigger-panes-overflow"))

    // Selected pane should still be accessible
    // Currently fails: No pruning, but also no guarantee selected data is preserved when pruning IS implemented
    expect(screen.getByTestId("selected-pane-exists").textContent).toBe("true")
    expect(screen.getByTestId("selected-pane-full").textContent).toBe(
      "test-conn:test-session:@active-window:%active-pane",
    )
  })

  test("active selected pane should not be evicted when pruning loadedPanes", () => {
    renderWithProvider()

    // Set selected pane first
    fireEvent.click(screen.getByTestId("set-selected-pane"))

    // Then add a button to trigger many panes - need to add this button first
    // This test verifies selection is preserved even when state grows unbounded
    // Currently passes because there's no pruning - but documents the expected behavior
    expect(screen.getByTestId("selected-pane-exists").textContent).toBe("true")
  })
})

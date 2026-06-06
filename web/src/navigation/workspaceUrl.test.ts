import type { SelectedPane } from "../state/store.js"
import {
  parseWorkspaceUrl,
  formatWorkspaceUrl,
  toSelectedPane,
  fromSelectedPane,
  getWorkspaceHistoryAction,
  isStructurallyValidWorkspaceLocation,
  type WorkspaceLocation,
} from "./workspaceUrl.js"

describe("parseWorkspaceUrl", () => {
  test("parses valid inputs and decodes URL-encoded values", () => {
    expect(parseWorkspaceUrl("?connection=local&session=emux")).toEqual({
      connection: "local",
      session: "emux",
    })
    expect(parseWorkspaceUrl("?connection=local&session=emux&window=%401")).toEqual({
      connection: "local",
      session: "emux",
      window: "@1",
    })
    expect(parseWorkspaceUrl("?connection=local&session=emux&window=%401&pane=%251")).toEqual({
      connection: "local",
      session: "emux",
      window: "@1",
      pane: "%1",
    })
    expect(parseWorkspaceUrl("?connection=local&session=my%20session%23name")).toEqual({
      connection: "local",
      session: "my session#name",
    })
  })

  test("returns null for invalid or empty inputs", () => {
    expect(parseWorkspaceUrl("")).toBeNull()
    expect(parseWorkspaceUrl("?")).toBeNull()
    expect(parseWorkspaceUrl("?session=emux")).toBeNull()
    expect(parseWorkspaceUrl("?connection=local")).toBeNull()
    expect(parseWorkspaceUrl("?connection=local&session=emux&pane=%251")).toBeNull()
    expect(parseWorkspaceUrl("?connection=&session=emux")).toBeNull()
    expect(parseWorkspaceUrl("?connection=local&session=")).toBeNull()
  })

  test("handles extra params and optional leading ?", () => {
    expect(parseWorkspaceUrl("?connection=local&session=emux&extra=ignored")).toEqual({
      connection: "local",
      session: "emux",
    })
    expect(parseWorkspaceUrl("connection=local&session=emux")).toEqual({
      connection: "local",
      session: "emux",
    })
  })
})

describe("formatWorkspaceUrl", () => {
  test("formats valid locations and encodes special characters", () => {
    expect(formatWorkspaceUrl({ connection: "local", session: "emux" })).toBe(
      "?connection=local&session=emux",
    )
    expect(formatWorkspaceUrl({ connection: "local", session: "emux", window: "@1" })).toBe(
      "?connection=local&session=emux&window=%401",
    )
    expect(
      formatWorkspaceUrl({ connection: "local", session: "emux", window: "@1", pane: "%1" }),
    ).toBe("?connection=local&session=emux&window=%401&pane=%251")
    expect(formatWorkspaceUrl({ connection: "local", session: "my session#name" })).toBe(
      "?connection=local&session=my+session%23name",
    )
  })

  test("returns empty string for null or incomplete locations", () => {
    expect(formatWorkspaceUrl(null)).toBe("")
    expect(formatWorkspaceUrl({ connection: "local" } as WorkspaceLocation)).toBe("")
    expect(formatWorkspaceUrl({ session: "emux" } as WorkspaceLocation)).toBe("")
  })
})

describe("round-trip: formatWorkspaceUrl -> parseWorkspaceUrl", () => {
  test("preserves locations through format and parse", () => {
    const cases: WorkspaceLocation[] = [
      { connection: "local", session: "emux" },
      { connection: "local", session: "emux", window: "@1", pane: "%1" },
      { connection: "local", session: "my session name" },
      { connection: "local", session: "session#name" },
    ]
    for (const original of cases) {
      expect(parseWorkspaceUrl(formatWorkspaceUrl(original))).toEqual(original)
    }
  })
})

describe("toSelectedPane", () => {
  test("maps WorkspaceLocation fields correctly", () => {
    expect(toSelectedPane({ connection: "my-connection", session: "emux" })).toEqual({
      connectionName: "my-connection",
      session: "emux",
    })
    expect(
      toSelectedPane({ connection: "conn1", session: "sess1", window: "@5", pane: "%10" }),
    ).toEqual({
      connectionName: "conn1",
      session: "sess1",
      window: "@5",
      pane: "%10",
    })
  })
})

describe("fromSelectedPane", () => {
  test("maps SelectedPane fields correctly", () => {
    expect(fromSelectedPane({ connectionName: "my-connection", session: "emux" })).toEqual({
      connection: "my-connection",
      session: "emux",
    })
    expect(
      fromSelectedPane({ connectionName: "conn1", session: "sess1", window: "@5", pane: "%10" }),
    ).toEqual({
      connection: "conn1",
      session: "sess1",
      window: "@5",
      pane: "%10",
    })
  })

  test("returns null for null input", () => {
    expect(fromSelectedPane(null)).toBeNull()
  })
})

describe("getWorkspaceHistoryAction", () => {
  test("returns push for navigation changes", () => {
    const next: SelectedPane = { connectionName: "local", session: "emux" }
    expect(getWorkspaceHistoryAction(null, next)).toBe("push")

    const a: SelectedPane = { connectionName: "local", session: "session1" }
    const b: SelectedPane = { connectionName: "local", session: "session2" }
    expect(getWorkspaceHistoryAction(a, b)).toBe("push")

    const c: SelectedPane = { connectionName: "conn1", session: "session1" }
    const d: SelectedPane = { connectionName: "conn2", session: "session1" }
    expect(getWorkspaceHistoryAction(c, d)).toBe("push")

    const e: SelectedPane = { connectionName: "local", session: "emux", window: "@1" }
    const f: SelectedPane = { connectionName: "local", session: "emux", window: "@2" }
    expect(getWorkspaceHistoryAction(e, f)).toBe("push")

    const g: SelectedPane = { connectionName: "local", session: "emux" }
    const h: SelectedPane = { connectionName: "local", session: "emux", window: "@1" }
    expect(getWorkspaceHistoryAction(g, h)).toBe("push")

    const i: SelectedPane = { connectionName: "local", session: "emux", window: "@1" }
    const j: SelectedPane = { connectionName: "local", session: "emux" }
    expect(getWorkspaceHistoryAction(i, j)).toBe("push")
  })

  test("returns replace for null or same-session pane changes", () => {
    const prev: SelectedPane = { connectionName: "local", session: "emux" }
    expect(getWorkspaceHistoryAction(prev, null)).toBe("replace")
    expect(getWorkspaceHistoryAction(null, null)).toBe("replace")

    const a: SelectedPane = { connectionName: "local", session: "emux", window: "@1", pane: "%1" }
    const b: SelectedPane = { connectionName: "local", session: "emux", window: "@1", pane: "%2" }
    expect(getWorkspaceHistoryAction(a, b)).toBe("replace")

    const c: SelectedPane = { connectionName: "local", session: "emux", window: "@1" }
    const d: SelectedPane = { connectionName: "local", session: "emux", window: "@1", pane: "%1" }
    expect(getWorkspaceHistoryAction(c, d)).toBe("replace")

    const e: SelectedPane = { connectionName: "local", session: "emux", window: "@1", pane: "%1" }
    const f: SelectedPane = { connectionName: "local", session: "emux", window: "@1" }
    expect(getWorkspaceHistoryAction(e, f)).toBe("replace")

    expect(getWorkspaceHistoryAction(a, a)).toBe("replace")
  })
})

describe("isStructurallyValidWorkspaceLocation", () => {
  test("accepts valid locations", () => {
    expect(isStructurallyValidWorkspaceLocation({ connection: "local", session: "emux" })).toBe(
      true,
    )
    expect(
      isStructurallyValidWorkspaceLocation({ connection: "local", session: "emux", window: "@1" }),
    ).toBe(true)
    expect(
      isStructurallyValidWorkspaceLocation({
        connection: "local",
        session: "emux",
        window: "@1",
        pane: "%1",
      }),
    ).toBe(true)
  })

  test("rejects incomplete or malformed locations", () => {
    expect(isStructurallyValidWorkspaceLocation({ session: "emux" } as WorkspaceLocation)).toBe(
      false,
    )
    expect(isStructurallyValidWorkspaceLocation({ connection: "local" } as WorkspaceLocation)).toBe(
      false,
    )
    expect(isStructurallyValidWorkspaceLocation({ connection: "", session: "emux" })).toBe(false)
    expect(isStructurallyValidWorkspaceLocation({ connection: "local", session: "" })).toBe(false)
    expect(
      isStructurallyValidWorkspaceLocation({
        connection: "local",
        session: "emux",
        pane: "%1",
      } as WorkspaceLocation),
    ).toBe(false)
  })
})

describe("acceptance criteria", () => {
  test("covers key URL behaviors", () => {
    expect(parseWorkspaceUrl("?connection=local&session=emux&window=%401&pane=%251")).toEqual({
      connection: "local",
      session: "emux",
      window: "@1",
      pane: "%1",
    })
    expect(parseWorkspaceUrl("?connection=local&session=emux&pane=%251")).toBeNull()
    expect(formatWorkspaceUrl(null)).toBe("")
    expect(formatWorkspaceUrl({ connection: "local" } as WorkspaceLocation)).toBe("")
  })
})

import { describe, it, expect } from "vitest";
import {
  parseSessionRow,
  parseWindowRow,
  parsePaneRow,
  parseSessionsOutput,
  parseWindowsOutput,
  parsePanesOutput,
  deriveAttentionState,
} from "./parse.js";

function joined(fields: string[]): string {
  return fields.join("\x1f");
}

describe("parse", () => {
  describe("parseSessionRow", () => {
    it("should parse session row with all fields", () => {
      const row = joined(["$1", "dev", "1", "3"]);
      const session = parseSessionRow(row);
      expect(session.id).toBe("$1");
      expect(session.name).toBe("dev");
      expect(session.attached).toBe(true);
      expect(session.windowCount).toBe(3);
    });

    it("should handle attached=0", () => {
      const row = joined(["$2", "test", "0", "1"]);
      const session = parseSessionRow(row);
      expect(session.attached).toBe(false);
    });

    it("should allow colon in session name", () => {
      const row = joined(["$5", "dev:api", "2", "3"]);
      const session = parseSessionRow(row);
      expect(session.id).toBe("$5");
      expect(session.name).toBe("dev:api");
      expect(session.attached).toBe(true);
      expect(session.windowCount).toBe(3);
    });

    it("should parse fallback format (colon-separated)", () => {
      const row = "$5:dev:api:2:3";
      const session = parseSessionRow(row);
      expect(session.id).toBe("$5");
      expect(session.name).toBe("dev:api:2");
      expect(session.attached).toBe(true);
      expect(session.windowCount).toBe(0);
    });

    it("should throw on empty row", () => {
      expect(() => parseSessionRow("")).toThrow();
      expect(() => parseSessionRow("   ")).toThrow();
    });
  });

  describe("parseWindowRow", () => {
    it("should parse window row with all fields", () => {
      const row = joined([
        "@2",
        "editor",
        "3",
        "0",
        "1",
        "%5",
        "user@host:/workspace",
      ]);
      const window = parseWindowRow(row);
      expect(window.ID).toBe("@2");
      expect(window.Name).toBe("editor");
      expect(window.Index).toBe(3);
      expect(window.Active).toBe(false);
      expect(window.PaneCount).toBe(1);
      expect(window.ActivePaneID).toBe("%5");
      expect(window.ActivePaneTitle).toBe("user@host:/workspace");
    });

    it("should handle active=1", () => {
      const row = joined(["@1", "bash", "0", "1", "2", "%1", "zsh"]);
      const window = parseWindowRow(row);
      expect(window.Active).toBe(true);
    });

    it("should allow colon in window name", () => {
      const row = joined([
        "@2",
        "editor:main",
        "3",
        "0",
        "1",
        "%5",
        "user@host",
      ]);
      const window = parseWindowRow(row);
      expect(window.Name).toBe("editor:main");
    });

    it("should parse fallback format", () => {
      const row = "@2:editor:main:3:0:1:%5:zsh";
      expect(() => parseWindowRow(row)).toThrow();
    });

    it("should throw on empty row", () => {
      expect(() => parseWindowRow("")).toThrow();
    });
  });

  describe("parsePaneRow", () => {
    it("should parse pane row with all fields", () => {
      const row = joined([
        "%4",
        "vim",
        "3",
        "0",
        "100",
        "30",
        "10",
        "0",
        "0",
        "0",
        "0",
        "0",
        "vim",
      ]);
      const pane = parsePaneRow(row);
      expect(pane.ID).toBe("%4");
      expect(pane.Title).toBe("vim");
      expect(pane.Index).toBe(3);
      expect(pane.Active).toBe(false);
      expect(pane.Width).toBe(100);
      expect(pane.Height).toBe(30);
      expect(pane.Left).toBe(10);
      expect(pane.Top).toBe(0);
    });

    it("should handle active=1", () => {
      const row = joined([
        "%1",
        "bash",
        "0",
        "1",
        "80",
        "24",
        "0",
        "0",
        "0",
        "0",
        "0",
        "0",
        "bash",
      ]);
      const pane = parsePaneRow(row);
      expect(pane.Active).toBe(true);
    });

    it("should derive attention state from vim", () => {
      const row = joined([
        "%4",
        "vim",
        "3",
        "0",
        "100",
        "30",
        "10",
        "0",
        "0",
        "0",
        "0",
        "0",
        "vim",
      ]);
      const pane = parsePaneRow(row);
      expect(pane.AttentionState).toBe("attention");
    });

    it("should derive attention state from in_mode", () => {
      const row = joined([
        "%4",
        "bash",
        "3",
        "0",
        "100",
        "30",
        "10",
        "0",
        "0",
        "0",
        "1",
        "0",
        "bash",
      ]);
      const pane = parsePaneRow(row);
      expect(pane.AttentionState).toBe("attention");
    });

    it("should derive attention state from input_off", () => {
      const row = joined([
        "%4",
        "bash",
        "3",
        "0",
        "100",
        "30",
        "10",
        "0",
        "0",
        "1",
        "0",
        "0",
        "bash",
      ]);
      const pane = parsePaneRow(row);
      expect(pane.AttentionState).toBe("attention");
    });

    it("should return explicit attention when dead", () => {
      const row = joined([
        "%4",
        "bash",
        "3",
        "0",
        "100",
        "30",
        "10",
        "0",
        "1",
        "0",
        "0",
        "0",
        "bash",
      ]);
      const pane = parsePaneRow(row);
      expect(pane.AttentionState).toBe("explicit");
    });

    it("should parse fallback format", () => {
      const row = "%5:vim:3:1:80:24:10:5";
      expect(() => parsePaneRow(row)).toThrow();
    });
  });

  describe("parseSessionsOutput", () => {
    it("should parse multiple sessions", () => {
      const output = [
        joined(["$1", "dev", "0", "1"]),
        joined(["$2", "test", "1", "2"]),
      ].join("\n");
      const sessions = parseSessionsOutput(output);
      expect(sessions).toHaveLength(2);
      expect(sessions[0].name).toBe("dev");
      expect(sessions[1].name).toBe("test");
    });

    it("should return empty array for empty output", () => {
      expect(parseSessionsOutput("")).toHaveLength(0);
      expect(parseSessionsOutput("   ")).toHaveLength(0);
    });

    it("should filter empty lines", () => {
      const output = joined(["$1", "dev", "0", "1"]) + "\n\n" + joined(["$2", "test", "1", "2"]);
      const sessions = parseSessionsOutput(output);
      expect(sessions).toHaveLength(2);
    });
  });

  describe("parseWindowsOutput", () => {
    it("should parse multiple windows", () => {
      const output = [
        joined(["@1", "bash", "0", "1", "1", "%1", "user"]),
        joined(["@2", "vim", "1", "0", "1", "%2", "file"]),
      ].join("\n");
      const windows = parseWindowsOutput(output);
      expect(windows).toHaveLength(2);
      expect(windows[0].Name).toBe("bash");
      expect(windows[1].Name).toBe("vim");
    });

    it("should return empty array for empty output", () => {
      expect(parseWindowsOutput("")).toHaveLength(0);
    });
  });

  describe("parsePanesOutput", () => {
    it("should parse multiple panes", () => {
      const output = [
        joined(["%1", "bash", "0", "1", "80", "24", "0", "0", "0", "0", "0", "0", "bash"]),
        joined(["%2", "vim", "1", "0", "40", "24", "40", "0", "0", "0", "0", "0", "vim"]),
      ].join("\n");
      const panes = parsePanesOutput(output);
      expect(panes).toHaveLength(2);
      expect(panes[0].Title).toBe("bash");
      expect(panes[1].Title).toBe("vim");
    });

    it("should return empty array for empty output", () => {
      expect(parsePanesOutput("")).toHaveLength(0);
    });
  });

  describe("deriveAttentionState", () => {
    it("should return attention for vim", () => {
      expect(deriveAttentionState("vim", false, false, false)).toBe("attention");
    });

    it("should return attention for emacs", () => {
      expect(deriveAttentionState("emacs", false, false, false)).toBe("attention");
    });

    it("should return attention for nano", () => {
      expect(deriveAttentionState("nano", false, false, false)).toBe("attention");
    });

    it("should return attention for less", () => {
      expect(deriveAttentionState("less", false, false, false)).toBe("attention");
    });

    it("should return attention for man", () => {
      expect(deriveAttentionState("man", false, false, false)).toBe("attention");
    });

    it("should return attention for in_mode", () => {
      expect(deriveAttentionState("bash", true, false, false)).toBe("attention");
    });

    it("should return attention for input_off", () => {
      expect(deriveAttentionState("bash", false, true, false)).toBe("attention");
    });

    it("should return attention for alternate_on", () => {
      expect(deriveAttentionState("bash", false, false, true)).toBe("attention");
    });

    it("should return none for normal bash", () => {
      expect(deriveAttentionState("bash", false, false, false)).toBe("none");
    });

    it("should return none for zsh", () => {
      expect(deriveAttentionState("zsh", false, false, false)).toBe("none");
    });
  });
});
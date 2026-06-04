import { describe, it, expect, beforeEach } from "vitest";
import { TmuxAdapter } from "./adapter.js";
import {
  TmuxError,
  CommandRunner,
  CommandOutput,
  SESSION_FORMAT,
  WINDOW_FORMAT,
  PANE_FORMAT,
} from "./errors.js";

interface Call {
  program: string;
  args: string[];
}

class FakeRunner implements CommandRunner {
  private calls: Call[] = [];
  private responses: CommandOutput[] = [];
  private responseIndex = 0;

  withResponses(responses: CommandOutput[]): this {
    this.responses = responses;
    this.responseIndex = 0;
    return this;
  }

  async run(program: string, args: readonly string[]): Promise<CommandOutput> {
    this.calls.push({ program, args: [...args] });
    const response = this.responses[this.responseIndex] || {
      stdout: "",
      stderr: "",
      code: 0,
    };
    this.responseIndex++;
    return response;
  }

  getCalls(): Call[] {
    return [...this.calls];
  }

  reset(): void {
    this.calls = [];
    this.responses = [];
    this.responseIndex = 0;
  }
}

function joined(fields: string[]): string {
  return fields.join("\x1f");
}

describe("TmuxAdapter", () => {
  let runner: FakeRunner;

  beforeEach(() => {
    runner = new FakeRunner();
  });

  describe("constructor", () => {
    it("should use default binary path when path is empty", () => {
      const adapter = new TmuxAdapter(runner, "");
      expect(adapter.getPath()).toBe("tmux");
    });

    it("should use provided path", () => {
      const adapter = new TmuxAdapter(runner, "/usr/local/bin/tmux");
      expect(adapter.getPath()).toBe("/usr/local/bin/tmux");
    });

    it("should normalize whitespace in path", () => {
      const adapter = new TmuxAdapter(runner, "  /usr/bin/tmux  ");
      expect(adapter.getPath()).toBe("/usr/bin/tmux");
    });
  });

  describe("detectBinary", () => {
    it("should run tmux -V", async () => {
      runner.withResponses([{ stdout: "tmux 3.3", stderr: "", code: 0 }]);
      const adapter = new TmuxAdapter(runner);
      await adapter.detectBinary();
      expect(runner.getCalls()[0].args).toEqual(["-V"]);
    });
  });

  describe("listSessions", () => {
    it("should call list-sessions with format", async () => {
      runner.withResponses([
        {
          stdout: joined(["$1", "dev", "0", "1"]),
          stderr: "",
          code: 0,
        },
      ]);
      const adapter = new TmuxAdapter(runner);
      const sessions = await adapter.listSessions();
      expect(runner.getCalls()[0].args).toEqual([
        "list-sessions",
        "-F",
        SESSION_FORMAT,
      ]);
      expect(sessions).toHaveLength(1);
      expect(sessions[0].name).toBe("dev");
    });

    it("should filter out internal terminal sessions", async () => {
      runner.withResponses([
        {
          stdout: [
            joined(["$1", "dev", "0", "1"]),
            joined(["$2", "emux-terminal-123-0", "1", "1"]),
          ].join("\n"),
          stderr: "",
          code: 0,
        },
      ]);
      const adapter = new TmuxAdapter(runner);
      const sessions = await adapter.listSessions();
      expect(sessions).toHaveLength(1);
      expect(sessions[0].name).toBe("dev");
    });

    it("should return empty array when no sessions", async () => {
      runner.withResponses([
        {
          stdout: "",
          stderr: "no server running",
          code: 1,
        },
      ]);
      const adapter = new TmuxAdapter(runner);
      const sessions = await adapter.listSessions();
      expect(sessions).toHaveLength(0);
    });
  });

  describe("newSession", () => {
    it("should create session with correct args", async () => {
      runner.withResponses([
        {
          stdout: joined(["$1", "test-session", "0", "1"]),
          stderr: "",
          code: 0,
        },
      ]);
      const adapter = new TmuxAdapter(runner);
      await adapter.newSession("test-session");
      expect(runner.getCalls()[0].args).toEqual([
        "new-session",
        "-d",
        "-s",
        "test-session",
        "-P",
        "-F",
        SESSION_FORMAT,
      ]);
    });
  });

  describe("renameSession", () => {
    it("should call rename-session with correct args", async () => {
      runner.withResponses([{ stdout: "", stderr: "", code: 0 }]);
      const adapter = new TmuxAdapter(runner);
      await adapter.renameSession("old-name", "new-name");
      expect(runner.getCalls()[0].args).toEqual([
        "rename-session",
        "-t",
        "old-name",
        "new-name",
      ]);
    });
  });

  describe("killSession", () => {
    it("should call kill-session with correct args", async () => {
      runner.withResponses([{ stdout: "", stderr: "", code: 0 }]);
      const adapter = new TmuxAdapter(runner);
      await adapter.killSession("test-session");
      expect(runner.getCalls()[0].args).toEqual([
        "kill-session",
        "-t",
        "test-session",
      ]);
    });
  });

  describe("listWindows", () => {
    it("should call list-windows with format", async () => {
      runner.withResponses([
        {
          stdout: joined(["@1", "bash", "0", "1", "1", "%1", "user@host"]),
          stderr: "",
          code: 0,
        },
      ]);
      const adapter = new TmuxAdapter(runner);
      const windows = await adapter.listWindows("test-session");
      expect(runner.getCalls()[0].args).toEqual([
        "list-windows",
        "-t",
        "test-session",
        "-F",
        WINDOW_FORMAT,
      ]);
      expect(windows).toHaveLength(1);
      expect(windows[0].Name).toBe("bash");
    });
  });

  describe("selectWindow", () => {
    it("should call select-window with correct args", async () => {
      runner.withResponses([{ stdout: "", stderr: "", code: 0 }]);
      const adapter = new TmuxAdapter(runner);
      await adapter.selectWindow("test-session:1");
      expect(runner.getCalls()[0].args).toEqual([
        "select-window",
        "-t",
        "test-session:1",
      ]);
    });
  });

  describe("renameWindow", () => {
    it("should call rename-window with correct args", async () => {
      runner.withResponses([{ stdout: "", stderr: "", code: 0 }]);
      const adapter = new TmuxAdapter(runner);
      await adapter.renameWindow("test-session:1", "new-name");
      expect(runner.getCalls()[0].args).toEqual([
        "rename-window",
        "-t",
        "test-session:1",
        "new-name",
      ]);
    });
  });

  describe("newWindow", () => {
    it("should create window with correct args", async () => {
      runner.withResponses([
        {
          stdout: joined(["@1", "test-window", "0", "1", "1", "%1", "bash"]),
          stderr: "",
          code: 0,
        },
      ]);
      const adapter = new TmuxAdapter(runner);
      await adapter.newWindow("test-session", "test-window");
      expect(runner.getCalls()[0].args).toEqual([
        "new-window",
        "-t",
        "test-session",
        "-n",
        "test-window",
        "-P",
        "-F",
        WINDOW_FORMAT,
      ]);
    });
  });

  describe("killWindow", () => {
    it("should call kill-window with correct args", async () => {
      runner.withResponses([{ stdout: "", stderr: "", code: 0 }]);
      const adapter = new TmuxAdapter(runner);
      await adapter.killWindow("test-session:1");
      expect(runner.getCalls()[0].args).toEqual([
        "kill-window",
        "-t",
        "test-session:1",
      ]);
    });
  });

  describe("listPanes", () => {
    it("should call list-panes with format", async () => {
      runner.withResponses([
        {
          stdout: joined([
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
          ]),
          stderr: "",
          code: 0,
        },
      ]);
      const adapter = new TmuxAdapter(runner);
      const panes = await adapter.listPanes("test-session", "@1");
      expect(runner.getCalls()[0].args).toEqual([
        "list-panes",
        "-t",
        "test-session:=@1",
        "-F",
        PANE_FORMAT,
      ]);
      expect(panes).toHaveLength(1);
      expect(panes[0].Title).toBe("bash");
    });
  });

  describe("selectPane", () => {
    it("should call select-pane with correct args", async () => {
      runner.withResponses([{ stdout: "", stderr: "", code: 0 }]);
      const adapter = new TmuxAdapter(runner);
      await adapter.selectPane("test-session:1.0");
      expect(runner.getCalls()[0].args).toEqual([
        "select-pane",
        "-t",
        "test-session:1.0",
      ]);
    });
  });

  describe("splitWindow", () => {
    it("should create horizontal split with correct args", async () => {
      runner.withResponses([
        {
          stdout: joined([
            "%2",
            "bash",
            "1",
            "0",
            "40",
            "24",
            "40",
            "0",
            "0",
            "0",
            "0",
            "0",
            "bash",
          ]),
          stderr: "",
          code: 0,
        },
      ]);
      const adapter = new TmuxAdapter(runner);
      await adapter.splitWindow("test-session:1.0", true);
      expect(runner.getCalls()[0].args).toEqual([
        "split-window",
        "-h",
        "-t",
        "test-session:1.0",
        "-P",
        "-F",
        PANE_FORMAT,
      ]);
    });

    it("should create vertical split with -v flag", async () => {
      runner.withResponses([
        {
          stdout: joined([
            "%2",
            "bash",
            "1",
            "0",
            "80",
            "12",
            "0",
            "12",
            "0",
            "0",
            "0",
            "0",
            "bash",
          ]),
          stderr: "",
          code: 0,
        },
      ]);
      const adapter = new TmuxAdapter(runner);
      await adapter.splitWindow("test-session:1.0", false);
      expect(runner.getCalls()[0].args[1]).toBe("-v");
    });
  });

  describe("killPane", () => {
    it("should call kill-pane with correct args", async () => {
      runner.withResponses([{ stdout: "", stderr: "", code: 0 }]);
      const adapter = new TmuxAdapter(runner);
      await adapter.killPane("test-session:1.0");
      expect(runner.getCalls()[0].args).toEqual([
        "kill-pane",
        "-t",
        "test-session:1.0",
      ]);
    });
  });

  describe("clearHistory", () => {
    it("should call clear-history with correct args", async () => {
      runner.withResponses([{ stdout: "", stderr: "", code: 0 }]);
      const adapter = new TmuxAdapter(runner);
      await adapter.clearHistory("test-session:1.0");
      expect(runner.getCalls()[0].args).toEqual([
        "clear-history",
        "-t",
        "test-session:1.0",
      ]);
    });
  });

  describe("sendKeys", () => {
    it("should call send-keys with keys", async () => {
      runner.withResponses([{ stdout: "", stderr: "", code: 0 }]);
      const adapter = new TmuxAdapter(runner);
      await adapter.sendKeys("test-session:1.0", ["echo hello", "Enter"]);
      expect(runner.getCalls()[0].args).toEqual([
        "send-keys",
        "-t",
        "test-session:1.0",
        "echo hello",
        "Enter",
      ]);
    });
  });

  describe("displayFormatted", () => {
    it("should call display-message with format", async () => {
      runner.withResponses([
        {
          stdout: joined(["$1", "test", "0", "1"]),
          stderr: "",
          code: 0,
        },
      ]);
      const adapter = new TmuxAdapter(runner);
      const result = await adapter.displayFormatted("test-session", "#{session_name}");
      expect(runner.getCalls()[0].args).toEqual([
        "display-message",
        "-p",
        "-t",
        "test-session",
        "-F",
        "#{session_name}",
      ]);
    });
  });

  describe("getWindowLayout", () => {
    it("should call display-formatted with window_layout", async () => {
      runner.withResponses([{ stdout: "1ddddd0c4c0c0c0000800000000100000001000000020000000300000004000000", stderr: "", code: 0 }]);
      const adapter = new TmuxAdapter(runner);
      await adapter.getWindowLayout("test-session:1");
      expect(runner.getCalls()[0].args).toEqual([
        "display-message",
        "-p",
        "-t",
        "test-session:1",
        "-F",
        "#{window_layout}",
      ]);
    });
  });

  describe("error handling", () => {
    it("should map not_found error code for missing session", async () => {
      runner.withResponses([
        {
          stdout: "",
          stderr: "can't find session: missing",
          code: 1,
        },
      ]);
      const adapter = new TmuxAdapter(runner);
      const exists = await adapter.hasSession("missing");
      expect(exists).toBe(false);
    });

    it("should throw TmuxError with bad_request for command failures", async () => {
      runner.withResponses([
        {
          stdout: "",
          stderr: "permission denied",
          code: 1,
        },
      ]);
      const adapter = new TmuxAdapter(runner);
      await expect(adapter.listWindows("test-session")).rejects.toThrow(TmuxError);
      try {
        await adapter.listWindows("test-session");
      } catch (err) {
        if (err instanceof TmuxError) {
          expect(err.code).toBe("bad_request");
        }
      }
    });

    it("should throwTmuxError with not_found for target not found", async () => {
      runner.withResponses([
        {
          stdout: "",
          stderr: "can't find window: @999",
          code: 1,
        },
      ]);
      const adapter = new TmuxAdapter(runner);
      try {
        await adapter.listWindows("@999");
      } catch (err) {
        if (err instanceof TmuxError) {
          expect(err.code).toBe("not_found");
        }
      }
    });
  });

  describe("hasSession", () => {
    it("should return true when session exists", async () => {
      runner.withResponses([{ stdout: "", stderr: "", code: 0 }]);
      const adapter = new TmuxAdapter(runner);
      const exists = await adapter.hasSession("test-session");
      expect(exists).toBe(true);
    });

    it("should return false when session does not exist", async () => {
      runner.withResponses([
        {
          stdout: "",
          stderr: "can't find session: test-session",
          code: 1,
        },
      ]);
      const adapter = new TmuxAdapter(runner);
      const exists = await adapter.hasSession("test-session");
      expect(exists).toBe(false);
    });
  });
});
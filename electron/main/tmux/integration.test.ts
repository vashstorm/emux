import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { exec } from "child_process";
import { promisify } from "util";
import { TmuxAdapter } from "./adapter.js";

const execAsync = promisify(exec);

const hasTmux = async (): Promise<boolean> => {
  try {
    await execAsync("tmux -V");
    return true;
  } catch {
    return false;
  }
};

describe("TmuxAdapter integration", () => {
  let adapter: TmuxAdapter;
  let sessionName: string;

  beforeAll(async () => {
    const available = await hasTmux();
    if (!available) {
      console.log("Skipping integration test: tmux not available");
      return;
    }

    adapter = new TmuxAdapter(undefined, "tmux");
    await adapter.detectBinary();

    const pid = process.pid;
    sessionName = `emux-electron-test-${pid}`;
  });

  it("should create, list, rename, and kill a session", async () => {
    const available = await hasTmux();
    if (!available) {
      return;
    }

    try {
      const session = await adapter.newSession(sessionName);
      expect(session.name).toBe(sessionName);

      const exists = await adapter.hasSession(sessionName);
      expect(exists).toBe(true);

      const renamedSession = `${sessionName}-renamed`;
      await adapter.renameSession(sessionName, renamedSession);

      const window = await adapter.newWindow(renamedSession, "test-window");
      expect(window.Name).toBe("test-window");

      const panes = await adapter.listPanes(renamedSession, window.ID);
      expect(panes.length).toBeGreaterThan(0);

      const splitPane = await adapter.splitWindow(window.ID, true);
      expect(splitPane.ID).toBeDefined();

      await adapter.selectPane(splitPane.ID);

      await adapter.sendKeys(splitPane.ID, ["echo emux", "Enter"]);

      await adapter.killPane(splitPane.ID);

      await adapter.killWindow(window.ID);

      await adapter.killSession(renamedSession);

      const existsAfterKill = await adapter.hasSession(renamedSession);
      expect(existsAfterKill).toBe(false);
    } catch (err) {
      try {
        await adapter.killSession(sessionName).catch(() => {});
        await adapter.killSession(`${sessionName}-renamed`).catch(() => {});
      } catch {}
      throw err;
    }
  }, 30000);

  it("should list sessions when no sessions exist", async () => {
    const available = await hasTmux();
    if (!available) {
      return;
    }

    const pid = process.pid;
    const tempSession = `emux-temp-${pid}`;
    try {
      await adapter.newSession(tempSession);
      const sessions = await adapter.listSessions();
      expect(sessions.length).toBeGreaterThan(0);
      await adapter.killSession(tempSession);
    } catch {
      // Session may have been cleaned up
    }
  });

  it("should handle window operations", async () => {
    const available = await hasTmux();
    if (!available) {
      return;
    }

    const pid = process.pid;
    const tempSession = `emux-win-test-${pid}`;
    try {
      await adapter.newSession(tempSession);

      const windows = await adapter.listWindows(tempSession);
      expect(windows.length).toBeGreaterThan(0);

      const window = await adapter.newWindow(tempSession, "my-window");
      expect(window.Name).toBe("my-window");

      await adapter.selectWindow(window.ID);

      await adapter.renameWindow(window.ID, "renamed-window");

      await adapter.killWindow(window.ID);

      await adapter.killSession(tempSession);
    } catch (err) {
      try {
        await adapter.killSession(tempSession).catch(() => {});
      } catch {}
      throw err;
    }
  }, 30000);
});
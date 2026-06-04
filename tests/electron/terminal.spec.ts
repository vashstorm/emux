// @ts-nocheck
import { test, expect, hasTmux, sessionName, ensureTmuxSession } from "./fixtures/electron.js";

test.describe("Electron terminal desktop E2E", () => {
  test.beforeEach(function () {
    if (!hasTmux()) {
      console.warn("Skipping Electron desktop E2E: tmux binary not found.");
      this.skip();
    }
    ensureTmuxSession();
  });

  test("launches the app and renders the main window", async ({ page }) => {
    await expect(page.getByTestId("sidebar")).toBeVisible({ timeout: 15000 });

    const title = page.getByTestId("main-title");
    await expect(title).toBeVisible();
    const titleText = await title.textContent();
    expect(titleText).toBe("Emux");
  });

  test("streams terminal output through the preload bridge", async ({ page }) => {
    const result = await page.evaluate(async (preparedSession) => {
      const messages: unknown[] = [];
      const onOutput = (message: unknown) => messages.push(message);
      window.emux!.terminal.onOutput(onOutput);

      const attached = (await window.emux!.terminal.attach(
        "local",
        `session:${preparedSession}`,
        80,
        24,
      )) as { ok: boolean; data?: { sessionId: string } };

      if (attached.ok && attached.data) {
        await window.emux!.terminal.input(
          attached.data.sessionId,
          "printf 'IPC_STREAM_OK\\n'\n",
        );
        await new Promise((resolve) => setTimeout(resolve, 1000));
        await window.emux!.terminal.close(attached.data.sessionId);
      }

      window.emux!.terminal.offOutput(onOutput);
      return { attached, messages };
    }, sessionName);

    expect(result.attached.ok).toBe(true);
    expect(JSON.stringify(result.messages)).toContain("IPC_STREAM_OK");
  });

  test("connects to the prepared local tmux session", async ({ page }) => {
    await openPreparedSession(page);

    const terminal = page.getByTestId("terminal");
    await terminal.click();
    await page.keyboard.type("echo EMUX_CONNECTED");
    await page.keyboard.press("Enter");

    await expect(terminal).toContainText("EMUX_CONNECTED", { timeout: 10000 });
  });

  test("renders xterm rows and echoes typed input", async ({ page }) => {
    await openPreparedSession(page);

    const terminal = page.getByTestId("terminal");
    await expect(terminal).toBeVisible();

    await terminal.click();
    await page.keyboard.type("echo hello");
    await page.keyboard.press("Enter");

    await expect(terminal).toContainText("hello", { timeout: 10000 });
  });

  test("keeps the terminal connected after resizing", async ({ page, electron }) => {
    await openPreparedSession(page);

    const terminal = page.getByTestId("terminal");
    await terminal.click();
    await page.keyboard.type("echo BEFORE_RESIZE");
    await page.keyboard.press("Enter");
    await expect(terminal).toContainText("BEFORE_RESIZE", { timeout: 10000 });

    const { app } = electron;
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      if (win) {
        win.setSize(980, 700);
      }
    });

    await page.waitForTimeout(500);

    await terminal.click();
    await page.keyboard.type("echo AFTER_RESIZE");
    await page.keyboard.press("Enter");
    await expect(terminal).toContainText("AFTER_RESIZE", { timeout: 10000 });

    const overlays = page.locator('[data-testid="terminal-disconnected"]');
    const count = await overlays.count();
    if (count > 0) {
      await expect(overlays.first()).not.toBeVisible();
    }
  });

  test("keeps user tmux sessions running when the app closes", async ({ page, electron }) => {
    const { app } = electron;
    await app.close();

    const { execFileSync } = await import("node:child_process");
    expect(() =>
      execFileSync("tmux", ["has-session", "-t", sessionName], {
        stdio: "ignore",
      }),
    ).not.toThrow();
  });
});

async function openPreparedSession(page: any): Promise<void> {
  const sessionCard = page.locator(`[data-testid="session-card-${sessionName}"]`);
  await expect(sessionCard).toBeVisible({ timeout: 15000 });

  const openButton = page.locator(`[data-testid="session-open-${sessionName}"]`);
  await openButton.click();

  await expect(page.locator(".pane-box")).toBeVisible({ timeout: 10000 });
  await page.locator(".pane-box").first().click({ force: true });

  await expect(page.getByTestId("terminal")).toBeVisible({ timeout: 10000 });
}

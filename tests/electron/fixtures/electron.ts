// @ts-nocheck
import playwrightTest from "../../../web/node_modules/@playwright/test/index.js";
const { test: baseTest, expect, _electron } = playwrightTest;

import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync, cpSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { execFileSync, spawnSync } from "node:child_process";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const electronDistDir = join(repoRoot, "dist-electron", "mac-arm64");
const electronAppName = "Emux.app";

export const tempDir = process.env.EMUX_PLAYWRIGHT_TEMP_DIR ?? join(tmpdir(), `emux-electron-e2e-${process.pid}`);
export const configPath = process.env.EMUX_PLAYWRIGHT_CONFIG_PATH ?? join(tempDir, "config.jsonc");
export const sessionName = process.env.EMUX_PLAYWRIGHT_SESSION ?? `emux-playwright-${process.pid}`;
export const windowName = process.env.EMUX_PLAYWRIGHT_WINDOW ?? "playwright";

process.env.EMUX_PLAYWRIGHT_TEMP_DIR = tempDir;
process.env.EMUX_PLAYWRIGHT_CONFIG_PATH = configPath;
process.env.EMUX_PLAYWRIGHT_SESSION = sessionName;
process.env.EMUX_PLAYWRIGHT_WINDOW = windowName;

function findElectronApp(distDir: string, appName: string): string | null {
  const appPath = join(distDir, appName);
  if (existsSync(appPath)) {
    return appPath;
  }
  return null;
}

export function hasTmux(): boolean {
  return spawnSync("tmux", ["-V"], { stdio: "ignore" }).status === 0;
}

export function ensureTmuxSession(): void {
  if (!hasTmux()) {
    console.warn("Skipping Electron E2E: tmux binary not found.");
    return;
  }

  try {
    execFileSync("tmux", ["kill-session", "-t", sessionName], { stdio: "ignore" });
  } catch {
    // Ignore missing session cleanup.
  }

  execFileSync("tmux", [
    "new-session",
    "-d",
    "-s",
    sessionName,
    "-n",
    windowName,
    "printf 'EMUX_READY\\n'; exec $SHELL -i",
  ]);
  execFileSync("tmux", ["set-option", "-t", sessionName, "destroy-unattached", "off"]);
}

export function cleanupTmuxSession(): void {
  try {
    execFileSync("tmux", ["kill-session", "-t", sessionName], { stdio: "ignore" });
  } catch {
    // Ignore cleanup errors.
  }
}

export function createTempConfig(): void {
  mkdirSync(tempDir, { recursive: true });

  try {
    cpSync(join(repoRoot, "skills"), join(tempDir, "skills"), { recursive: true });
  } catch (err) {
    console.error("Failed to copy skills directory:", err);
  }

  writeFileSync(
    configPath,
    JSON.stringify(
      {
        schema_version: 1,
        path: tempDir,
        server: {
          bind: "127.0.0.1:0",
        },
        auth: {
          token: "",
        },
        tmux: {
          path: "tmux",
        },
        connections: [
          {
            id: "local",
            connection_type: "local",
          },
        ],
        ui: {
          theme: "dark",
          window_theme: "dark",
          font_size: 16,
          terminal_font_size: 14,
          terminal_font_weight: "normal",
        },
        logs: {
          level: "info",
          rotation_size_bytes: 10485760,
          retention_days: 14,
        },
        omni: {
          enabled: true,
          dashscope_api_key: "playwright-mock-key",
          microphone_disabled: false,
          voice: "Cindy",
          model: "qwen3.5-omni-flash-realtime",
          endpoint: "wss://dashscope.aliyuncs.com/api-ws/v1/realtime",
          continuous_listening: true,
          store_raw_audio: false,
          audit_log_path: null,
          vad_enabled: true,
          vad_threshold: 0.5,
        },
      },
      null,
      2,
    ) + "\n",
  );
}

export interface ElectronFixture {
  app: any;
  page: any;
}

export const test = baseTest.extend<{
  electron: ElectronFixture;
}>({
  electron: async ({}, use) => {
    ensureTmuxSession();
    createTempConfig();

    const appPath = findElectronApp(electronDistDir, electronAppName);
    if (!appPath) {
      throw new Error(
        `Electron app not found at ${electronDistDir}. Run 'make electron-build' first.`
      );
    }

    const electronExecutable = join(appPath, "Contents", "MacOS", "Emux");
    if (!existsSync(electronExecutable)) {
      throw new Error(`Electron executable not found at ${electronExecutable}`);
    }

    let electronApp = null;
    try {
      electronApp = await _electron.launch({
        executablePath: electronExecutable,
        args: [
          `--disable-gpu`,
          `--no-sandbox`,
          `--remote-debugging-port=0`,
          `--temp-dir=${tempDir}`,
        ],
        env: {
          ...process.env,
          EMUX_PLAYWRIGHT_CONFIG_PATH: configPath,
          EMUX_PLAYWRIGHT_SESSION: sessionName,
          EMUX_PLAYWRIGHT_WINDOW: windowName,
        },
      });

      const firstPage = await electronApp.firstWindow();
      if (!firstPage) {
        throw new Error("Failed to open first window in Electron app");
      }

      let page = null;
      for (let attempt = 0; attempt < 100; attempt += 1) {
        for (const candidate of electronApp.windows()) {
          if (await candidate.locator('[data-testid="sidebar"]').count()) {
            page = candidate;
            break;
          }
        }
        if (page) {
          break;
        }
        await firstPage.waitForTimeout(100);
      }

      if (!page) {
        const urls = electronApp.windows().map((candidate: any) => candidate.url());
        throw new Error(`Failed to find the Electron application window: ${urls.join(", ")}`);
      }

      page.on("console", (message: any) => {
        if (message.type() === "error") {
          const location = message.location();
          console.error(
            `Renderer console error: ${message.text()}${location.url ? ` (${location.url})` : ""}`,
          );
        }
      });
      page.on("pageerror", (error: Error) => {
        console.error(`Renderer page error: ${error.message}`);
      });

      const hasBridge = await page.evaluate(() => Boolean(window.emux));
      if (!hasBridge) {
        throw new Error("Electron preload bridge is unavailable");
      }

      await use({ app: electronApp, page });
    } finally {
      if (electronApp) {
        try {
          await electronApp.close();
        } catch (err) {
          console.error("Failed to close Electron app:", err);
        }
      }
      cleanupTmuxSession();
    }
  },
  page: async ({ electron }, use) => {
    await use(electron.page);
  },
});

export { expect };

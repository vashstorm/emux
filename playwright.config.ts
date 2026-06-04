// @ts-nocheck
import playwrightTest from "./web/node_modules/@playwright/test/index.js";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { defineConfig } = playwrightTest;
const repoRoot = dirname(fileURLToPath(import.meta.url));
const emuxBinary = join(repoRoot, "bin", "emux");

const shouldInitialize = !process.env.EMUX_PLAYWRIGHT_PORT;
const tempDir = process.env.EMUX_PLAYWRIGHT_TEMP_DIR ?? mkdtempSync(join(tmpdir(), "emux-playwright-"));
const configPath = process.env.EMUX_PLAYWRIGHT_CONFIG_PATH ?? join(tempDir, "config.jsonc");
const port = Number(process.env.EMUX_PLAYWRIGHT_PORT ?? 22000 + (process.pid % 10000));
const sessionName = process.env.EMUX_PLAYWRIGHT_SESSION ?? `emux-playwright-${process.pid}`;
const windowName = "playwright";

const electronDistDir = join(repoRoot, "dist-electron");
const electronAppName = "Emux.app";

process.env.EMUX_PLAYWRIGHT_TEMP_DIR = tempDir;
process.env.EMUX_PLAYWRIGHT_CONFIG_PATH = configPath;
process.env.EMUX_PLAYWRIGHT_PORT = String(port);
process.env.EMUX_PLAYWRIGHT_SESSION = sessionName;
process.env.EMUX_PLAYWRIGHT_WINDOW = windowName;

function hasTmux(): boolean {
  return spawnSync("tmux", ["-V"], { stdio: "ignore" }).status === 0;
}

if (shouldInitialize) {
  if (!hasTmux()) {
    console.warn("Skipping E2E: tmux binary not found.");
  } else {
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

    // Copy skills next to the temporary config file so the server can load them
    try {
      cpSync(join(repoRoot, "skills"), join(tempDir, "skills"), { recursive: true });
    } catch (err) {
      console.error("Failed to copy skills directory:", err);
    }

    writeFileSync(
      configPath,
      JSON.stringify(
        {
          schemaVersion: 1,
          path: tempDir,
          server: {
            bind: `127.0.0.1:${port}`,
          },
          auth: {
            token: "playwright-token",
          },
          tmux: {
            path: "tmux",
          },
          connections: [],
          ui: {
            theme: "dark",
          },
          logs: {
            level: "info",
          },
          omni: {
            enabled: true,
            dashscopeApiKey: "playwright-mock-key",
            microphoneDisabled: false,
            voice: "Cindy",
            model: "qwen3.5-omni-flash-realtime",
            endpoint: "wss://dashscope.aliyuncs.com/api-ws/v1/realtime",
            continuousListening: true,
            storeRawAudio: false,
            vadEnabled: true,
            vadThreshold: 0.5,
          },
        },
        null,
        2,
      ) + "\n",
    );
  }
}

function findElectronApp(distDir: string, appName: string): string | null {
  const appPath = join(distDir, appName);
  if (existsSync(appPath)) {
    return appPath;
  }
  return null;
}

export default defineConfig({
  testDir: "./tests/e2e",
  globalTeardown: "./tests/e2e/helpers/global-teardown.ts",
  workers: 1,
  timeout: 30_000,
  expect: {
    timeout: 5_000,
  },
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    headless: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: `"${emuxBinary}" -c "${configPath}"`,
    cwd: repoRoot,
    url: `http://127.0.0.1:${port}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});

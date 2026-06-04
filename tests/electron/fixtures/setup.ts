import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

export const tempDir = process.env.EMUX_PLAYWRIGHT_TEMP_DIR ?? join(tmpdir(), `emux-electron-e2e-${process.pid}`);
export const configPath = process.env.EMUX_PLAYWRIGHT_CONFIG_PATH ?? join(tempDir, "config.jsonc");
export const sessionName = process.env.EMUX_PLAYWRIGHT_SESSION ?? `emux-playwright-${process.pid}`;
export const windowName = process.env.EMUX_PLAYWRIGHT_WINDOW ?? "playwright";

process.env.EMUX_PLAYWRIGHT_TEMP_DIR = tempDir;
process.env.EMUX_PLAYWRIGHT_CONFIG_PATH = configPath;
process.env.EMUX_PLAYWRIGHT_SESSION = sessionName;
process.env.EMUX_PLAYWRIGHT_WINDOW = windowName;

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

export async function globalSetup() {
  if (!hasTmux()) {
    console.warn("Skipping Electron E2E: tmux binary not found.");
    return;
  }

  ensureTmuxSession();
  createTempConfig();
}

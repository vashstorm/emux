# Emux

Web-based tmux management desktop app built with Electron and React.

Emux V1 focuses on local tmux terminal management. SSH connections and intelligence/AI analysis are intentionally excluded from the V1 runtime scope.

## Prerequisites

- Bun
- Node.js (matching Electron's bundled version for native module ABI compatibility)
- tmux for local management
- macOS (arm64) for the Electron desktop app

Native modules `node-pty` and `better-sqlite3` require compilation. See **Gotchas** below if you hit ABI mismatch errors after a Node or Electron update.

## Build

```bash
make
# or
make build
```

This installs frontend dependencies, builds the Vite app into `web/dist`, and builds the standalone server binary to `bin/emux`. This target remains available for the standalone server workflow.

### Electron Desktop App

```bash
make electron-build
```

This installs all dependencies (`bun install`), builds the renderer to `web/dist`, compiles the Electron main and preload processes via `electron-vite build` (output: `out/main/`, `out/preload/`), and packages the app via `electron-builder --mac`.

Output: `dist-electron/mac-arm64/Emux.app`

## Run

### Electron Development Mode

```bash
make electron-dev
```

Starts the Electron app in development mode with hot reloading via `electron-vite dev`.

### Standalone Server (Legacy)

```bash
make run
# or
./bin/emux -c config.jsonc
```

Startup logs print the binary version, config path, and bind address.

## Clean

```bash
make clean
```

Removes `bin/`, `web/dist`, `out/`, `dist-electron/`, and install stamps.

## Test

```bash
make electron-test    # Electron + renderer unit tests (vitest)
make typecheck        # TypeScript type checker (tsc --noEmit)
make e2e              # Build + Playwright browser E2E tests against standalone server
make electron-desktop-e2e  # Build + Playwright E2E tests against the Electron desktop app
```

Run order when verifying: `make build` → `make electron-test` → `make typecheck` → `make e2e`.

## Configuration

Emux reads `config.jsonc` by default. Use `-c <path>` to point at a different file (standalone server) or configure via **Settings** in the Electron app.

Example:

```bash
./bin/emux -c /tmp/emux.jsonc
```

Config rules:

- JSONC comments are allowed in the config file.
- `server.bind` defaults to `127.0.0.1:7331`.
- `auth.token` may be empty only when binding to localhost.
- Non-localhost bind addresses require a non-empty auth token.
- `path` is the base runtime directory; logs are written under `path/logs/`, and SQLite under `path/data/`.
- Only local tmux connections are active in V1.

Minimal example:

```json
{
  "schemaVersion": 1,
  "path": ".",
  "server": {
    "bind": "127.0.0.1:7331"
  },
  "auth": {
    "token": ""
  },
  "tmux": {
    "path": "tmux"
  },
  "connections": [
    {
      "type": "local"
    }
  ],
  "ui": {
    "theme": "dark"
  }
}
```

## Usage Examples

```bash
# Start with the default config path
./bin/emux

# Start with a custom config file
./bin/emux -c /tmp/emux.jsonc

# Print the validated runtime config and exit
./bin/emux --print-config-and-exit -c /tmp/emux.jsonc
```

## Error Codes

API responses may return these stable error codes:

- `unauthorized`: missing or invalid auth token
- `not_found`: requested API resource was not found
- `bad_request`: invalid request payload or forbidden secret fields
- `conflict`: config file changed on disk and must be reloaded before retrying

## Voice Control Setup

Emux supports voice control via the Qwen3.5-Omni realtime API. Voice is disabled by default.

### Enabling Voice

1. Obtain a DashScope API key from [Alibaba Cloud DashScope](https://www.alibabacloud.com/help/en/dashscope/)
2. Open **Settings > Voice Control** in the Emux UI
3. Toggle voice on, paste your API key, and configure options

Voice configuration is managed through the Settings UI and persisted server-side in `config.jsonc`.

### Key Fields

| Field | Description |
|-------|-------------|
| `endpoint` | DashScope base URL for the realtime WebSocket endpoint |
| `dashscopeApiKey` | Your DashScope SK/API Key (required when voice is enabled) |
| `microphoneDisabled` | Safety switch. Set `true` to block all microphone access, overriding other settings |
| `model` | Model to use: `qwen3.5-omni-flash-realtime` or `qwen3.5-omni-plus-realtime` |
| `voice` | TTS voice name, e.g., `Cherry` |
| `continuousListening` | Keep microphone active after each command |
| `storeRawAudio` | Save raw audio to disk. Disabled by default for privacy |
| `vadEnabled` | Enable voice activity detection |
| `vadThreshold` | VAD sensitivity (0.0 - 1.0) |

### Built-in Voice Skills

Emux ships with predefined voice skills. Skill prompts live under the grouped `skills/` directory, and you can enable/disable them or customize their Markdown prompts through **Settings > Voice Control > Skills**:

| Skill ID | What it does |
|----------|-------------|
| `navigate_frontend` | Navigate to different UI views |
| `new_chat` | Start a new AI Assistant chat |
| `invoke_backend_route` | Call Electron backend routes |
| `list_sessions` | List active tmux sessions |
| `create_session` | Create a new tmux session |
| `rename_session` | Rename an existing session |
| `delete_session` | Delete a session (requires confirmation) |
| `send_to_pane` | Send text to a specific pane (requires confirmation) |
| `read_pane_output` | Read recent pane output |
| `create_window` / `rename_window` / `delete_window` | Manage tmux windows |
| `split_pane` / `focus_pane` / `kill_pane` / `clear_pane` | Manage tmux panes |
| `list_projects` / `create_project` / `update_project` / `delete_project` | Manage saved projects |
| `launch_project` / `sync_project_from_tmux` / `generate_project_ai_html` | Operate project dashboards and tmux layouts |
| `analyze_session` / `list_tmux_analysis` / `cleanup_tmux_analysis` | Run and manage Tmux Analysis records |
| `list_ai_logs` / `clear_ai_logs` | Inspect or clear AI Logs |

Skills that perform destructive actions (delete, terminal execution, cleanup, or clear operations) require explicit confirmation through the UI.

### Privacy and Security

- The DashScope API key is stored only in the backend config file. The raw key is **never** sent to the frontend.
- Voice interactions are logged (with secrets redacted) if an audit log path is configured.
- Raw audio is **not** stored in conversation history. Only text transcripts and tool-call results are persisted.
- When `continuousListening` is on, the microphone stays active and audio streams to DashScope. Set `microphoneDisabled: true` to block all microphone access regardless of other settings.

### Troubleshooting

- **Browser permission denied**: Check your browser's site permissions. Ensure microphone access is allowed for the Emux origin.
- **No voice response**: Verify your API key is valid and voice is enabled in Settings. Check server logs for DashScope connection errors.
- **Microphone blocked locally**: If `microphoneDisabled` is set in your config, the microphone will not activate. Remove or set it to `false` to re-enable.

## Known Limitations

- No Windows support
- SSH connections are excluded from V1
- Intelligence/AI analysis is excluded from V1
- No multi-user support
- No terminal history persistence

## License

MIT

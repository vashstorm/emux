# Emux

Web-based tmux terminal management desktop app built with Electron and React.

![Main Interface](qa-main-interface.png)

## ✨ Features

- 🖥️ **Local tmux Management** - Manage local tmux sessions, windows, and panes through a modern web interface
- 🎤 **Voice Control** - Integrated Qwen3.5-Omni realtime API for voice-commanded operations
- 🤖 **AI Assistant** - Built-in AI chat assistant for terminal operations and problem solving
- 📊 **Project Dashboard** - Visual management of tmux layouts and project status
- 🌓 **Dark/Light Theme** - Theme switching to suit different environments
- 🔒 **Secure Configuration** - Authentication token support and secure API key management
- 📝 **Session Analysis** - Tmux session analysis and AI log tracking

## 📦 Tech Stack

- **Desktop Framework**: Electron + electron-vite
- **Frontend**: React 19 + TypeScript + Vite 7
- **UI Library**: Material UI (MUI) v9
- **Terminal Emulation**: xterm.js + node-pty
- **Database**: better-sqlite3
- **Build Tools**: Bun + Make
- **Testing**: Vitest + Playwright

## 🚀 Quick Start

### Prerequisites

- **Bun** - Package manager
- **Node.js** - Must match Electron's bundled version (native module ABI compatibility)
- **tmux** - Local terminal management
- **macOS (arm64)** - Currently only supports Apple Silicon

### Installation & Build

```bash
# Clone the repository
git clone <repository-url>
cd emux

# Install dependencies and build
make build

# Or step by step
bun install
bun run --cwd web build
make electron-build
```

Build output: `dist-electron/mac-arm64/Emux.app`

### Development Mode

```bash
# Start dev server with hot reloading
make electron-dev
```

### Running the App

```bash
# Open DMG installer
make app

# Or run the built app directly
open dist-electron/mac-arm64/Emux.app
```

## 📖 Usage Guide

### Basic Operations

1. **Create Session** - Click the "+" button in the sidebar to create a new tmux session
2. **Manage Windows** - Use the top tab bar to switch and manage multiple windows
3. **Split Panes** - Right-click menu or keyboard shortcuts to split terminal panes
4. **Project Management** - Organize and view tmux layouts through the project dashboard

### Voice Control

Emux supports voice-commanded tmux operations.

#### Enabling Voice

1. Obtain a [DashScope API Key](https://www.alibabacloud.com/help/en/dashscope/) from Alibaba Cloud
2. Open **Settings > Voice Control**
3. Enable voice and paste your API key
4. Configure voice model and parameters

![Settings Dialog](qa-settings-dialog.png)

#### Voice Command Examples

- "List all sessions" - Display current tmux sessions
- "Create new session" - Create a new tmux session
- "Switch to project X" - Navigate to a specific project
- "Read current output" - Read recent output from the active pane
- "Clear logs" - Clean up AI logs

#### Built-in Voice Skills

| Skill | Function |
|-------|----------|
| `navigate_frontend` | Navigate to different views |
| `list_sessions` | List active tmux sessions |
| `create_session` | Create new session |
| `send_to_pane` | Send text to specified pane (requires confirmation) |
| `read_pane_output` | Read pane output |
| `create_project` | Create project |
| `launch_project` | Launch project dashboard |
| `analyze_session` | Analyze session status |
| `delete_session` | Delete session (requires confirmation) |
| `clear_pane` | Clear pane content (requires confirmation) |

See the [skills/](skills/) directory for the complete skill list.

⚠️ **Note**: Skills that perform destructive actions (delete, terminal execution, cleanup) require explicit confirmation through the UI.

## ⚙️ Configuration

Configuration file: `config.jsonc` (JSON with comments supported)

### Configuration Example

```jsonc
{
  "schemaVersion": 1,
  "path": ".",
  "server": {
    "bind": "127.0.0.1:7331"
  },
  "auth": {
    "token": ""  // Can be empty for localhost, required for remote
  },
  "tmux": {
    "path": "tmux"
  },
  "voice": {
    "enabled": false,
    "endpoint": "wss://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation",
    "dashscopeApiKey": "your-api-key-here",
    "model": "qwen3.5-omni-flash-realtime",
    "voice": "Cherry",
    "continuousListening": true,
    "vadEnabled": true,
    "storeRawAudio": false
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

### Configuration Rules

- `server.bind` defaults to `127.0.0.1:7331`
- `auth.token` can only be empty when binding to localhost
- Non-localhost bindings require an authentication token
- `path` is the runtime root directory; logs are stored in `path/logs/`, database in `path/data/`
- V1 only supports local tmux connections

### Voice Configuration Fields

| Field | Description |
|-------|-------------|
| `enabled` | Enable voice control (default: false) |
| `endpoint` | DashScope realtime WebSocket endpoint |
| `dashscopeApiKey` | DashScope API Key (required when voice is enabled) |
| `model` | Model: `qwen3.5-omni-flash-realtime` or `qwen3.5-omni-plus-realtime` |
| `voice` | TTS voice name, e.g., `Cherry` |
| `continuousListening` | Keep microphone active after command execution |
| `storeRawAudio` | Save raw audio to disk (disabled by default for privacy) |
| `vadEnabled` | Enable voice activity detection |
| `vadThreshold` | VAD sensitivity (0.0 - 1.0) |
| `microphoneDisabled` | Safety switch, set to `true` to block all microphone access |

## 🧪 Testing

```bash
# Run all tests
make electron-test        # Electron + renderer unit tests
make typecheck            # TypeScript type checking
make e2e                  # Playwright browser E2E tests
make electron-desktop-e2e # Playwright Electron desktop E2E tests

# Run individual test files
npx vitest run electron/main/native-smoke.test.ts
bun run --cwd web test -- src/components/Terminal.test.tsx
```

### Test Verification Order

```bash
make build → make electron-test → make typecheck → make electron-desktop-e2e
```

## 🛠️ Development Commands

| Command | Description |
|---------|-------------|
| `make` / `make build` | Build Electron app |
| `make electron-dev` | Start development mode (hot reload) |
| `make electron-build` | Build and package .app |
| `make app` | Build and open DMG installer |
| `make electron-test` | Run Electron unit tests |
| `make typecheck` | TypeScript type checking |
| `make e2e` | Run E2E tests |
| `make electron-rebuild` | Rebuild native modules |
| `make clean` | Clean build artifacts |

### Frontend-Only Commands

```bash
# Run from web/ directory
bun run build          # Build frontend
bun run test           # Run frontend tests
bun run typecheck      # Type-check frontend
bun run format         # Format code
bun run format:check   # Check code formatting
```

## 📁 Project Structure

```
emux/
├── electron/              # Electron main process
│   ├── main/             # Main process entry
│   │   ├── index.ts      # Application entry
│   │   ├── config/       # Configuration management
│   │   ├── tmux/         # tmux adapter
│   │   ├── storage/      # SQLite storage
│   │   ├── services/     # Business logic
│   │   ├── voice/        # Voice control
│   │   ├── terminal/     # node-pty terminal
│   │   └── ipc-handlers.ts # IPC handlers
│   ├── preload/          # Preload scripts
│   └── shared/           # Shared type definitions
├── web/                  # Frontend application
│   ├── src/
│   │   ├── components/   # React components
│   │   ├── api/          # API client
│   │   ├── state/        # State management
│   │   ├── styles/       # CSS styles
│   │   └── ui/           # Theme configuration
│   └── dist/             # Build output
├── tests/                # E2E tests
├── skills/               # Voice skill definitions
└── config.jsonc          # Runtime configuration
```

## ⚠️ Known Limitations

- ❌ No Windows support
- ❌ SSH connections excluded from V1
- ❌ No multi-user support
- ❌ No terminal history persistence
- ⚠️ E2E tests manipulate real tmux sessions; do not use tmux manually while running tests

## 🐛 Troubleshooting

### Native Module Errors

After updating Node or Electron versions, rebuild native modules:

```bash
make electron-rebuild
```

### Frontend Build Failure

Ensure frontend is built before packaging Electron:

```bash
bun run --cwd web build
make electron-build
```

### Voice Not Responding

1. Verify DashScope API Key is configured correctly
2. Confirm voice is enabled in Settings
3. Check browser microphone permissions
4. Review server logs for DashScope connection errors

### Microphone Blocked

If `microphoneDisabled: true` is set in config, the microphone will not activate. Remove this setting or set it to `false` to re-enable.

## 🔒 Privacy & Security

- DashScope API Key is stored only in the backend configuration file; the raw key is **never** sent to the frontend
- Voice interactions are logged (with sensitive information redacted)
- Raw audio is **not** stored in conversation history; only text transcripts and tool call results are persisted
- When `continuousListening` is enabled, the microphone stays active and continuously streams audio to DashScope

## 📄 License

MIT

## 🤝 Contributing

Issues and Pull Requests are welcome!

## 📮 Contact

For questions or suggestions, please use GitHub Issues.

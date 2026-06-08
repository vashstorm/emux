# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Web-based tmux management desktop app. Electron main + preload processes (TypeScript), React/Vite frontend renderer, and better-sqlite3 local state persistence.

V1 focuses on local tmux terminal management. SSH connections are excluded. Qwen3.5-Omni voice control is supported.

## Prerequisites

- Bun
- Node.js (matching Electron's bundled version for native module ABI compatibility)
- tmux (for local management and E2E tests)
- macOS arm64 for the desktop app

Native modules `node-pty` and `better-sqlite3` require compilation. Run `make electron-rebuild` after a Node or Electron version change.

## Developer Commands

| Command | What it does |
|---------|-------------|
| `make` / `make build` | Default target: builds the Electron app (`electron-build`) |
| `make electron-dev` | Installs deps, builds renderer, starts Electron dev mode via `electron-vite dev` |
| `make electron-build` | Builds main + preload via `electron-vite build`, packages `.app` via `electron-builder --mac` |
| `make app` | Builds Electron app and opens the DMG installer |
| `make electron-test` | Rebuilds native modules for system Node, runs vitest unit tests for Electron |
| `make typecheck` | Runs `tsc --noEmit` for both `web/` and `electron/` |
| `make e2e` / `make electron-desktop-e2e` | **Builds first**, then runs Playwright E2E tests against the Electron desktop app |
| `make electron-rebuild` | Rebuilds native modules (`better-sqlite3`, `node-pty`) for Electron ABI |
| `make clean` | Removes `bin/`, `web/dist`, `out/`, `dist-electron/`, and install stamps |

### Frontend-only commands (run from `web/` directory)

| Command | What it does |
|---------|-------------|
| `bun run --cwd web build` | Build frontend to `web/dist` |
| `bun run --cwd web test` | Run frontend unit tests (vitest + jsdom) |
| `bun run --cwd web test -- src/components/Terminal.test.tsx` | Run a single test file |
| `bun run --cwd web typecheck` | Type-check frontend only |
| `bun run --cwd web format` | Format frontend code with Prettier |
| `bun run --cwd web format:check` | Check frontend formatting |

### Running individual Electron tests

```bash
npx vitest run electron/main/native-smoke.test.ts
```

### Verification order

`make build` → `make electron-test` → `make typecheck` → `make electron-desktop-e2e`

## Architecture

### Process Model

```
┌─────────────────┐     IPC      ┌──────────────────┐     IPC      ┌─────────────────┐
│  Electron Main  │◄────────────►│ Electron Preload │◄────────────►│   Renderer      │
│  (Node.js)      │              │ (contextBridge)  │              │  (React/Vite)   │
│                 │              │                  │              │                 │
│  electron/main/ │              │ electron/preload/│              │   web/src/      │
│  index.ts       │              │ index.ts         │              │   main.tsx      │
└─────────────────┘              └──────────────────┘              └─────────────────┘
        │                                 ▲
        │                                 │ types/ipc channels
        ▼                                 │
┌─────────────────┐                      │
│  electron/shared/│─────────────────────┘
│  types.ts       │
│  ipc.ts         │
│  validators.ts  │
└─────────────────┘
```

### Electron Main Process (`electron/main/`)

Entry: `electron/main/index.ts`. Initializes config, tmux adapter, database, services, and registers IPC handlers.

Key subsystems:
- **Config**: `config/store.ts` — loads JSONC config, watches for changes
- **Tmux adapter**: `tmux/adapter.ts` — wraps tmux CLI commands, parses output
- **Storage**: `storage/` — better-sqlite3 with migrations, repositories for projects, AI logs, voice history
- **Services**: `services/` — business logic (projects, skills, logs, AI stats, tmux analysis)
- **Voice**: `voice/` — Qwen3.5-Omni realtime API integration, audio pipeline, skill execution
- **Terminal**: `terminal/` — node-pty sessions for direct terminal access
- **IPC handlers**: `ipc-handlers.ts` — registers all `ipcMain.handle()` channels
- **Lifecycle**: `lifecycle.ts` — graceful shutdown, cleanup hooks

### Shared Types (`electron/shared/`)

Type definitions and IPC channel names shared between main and preload processes:
- `types.ts` — App config, connection, session, window, pane, project, skill types
- `ipc.ts` — `IpcChannel` type, `IpcResult<T>` wrapper
- `validators.ts` — Zod schemas for config validation

### Electron Preload (`electron/preload/`)

Exposes `window.emux` API to the renderer via `contextBridge.exposeInMainWorld('emux', emuxApi)`.

The API surface includes: `config`, `connections`, `sessions`, `windows`, `panes`, `projects`, `skills`, `logs`, `voice`, `terminal`, `app`. Each method maps to an IPC channel (`invoke('channel:name', payload)`).

Terminal and voice use event-based streaming: `onOutput`/`offOutput` register handlers for `terminal:output` and `voice:output` events.

### Renderer / Frontend (`web/`)

Vite 7 + React 19 + TypeScript (strict). Entry: `web/src/main.tsx`.

- **State**: Single React Context (`AppContext` in `state/store.tsx`) — no Redux/Zustand
- **UI Framework**: Material UI (`@mui/material` v9) + custom CSS in `styles/`
- **Terminal**: `components/Terminal.tsx` integrates xterm.js (`@xterm/xterm`) with `FitAddon` + `WebLinksAddon`. Only the active pane mounts a Terminal instance
- **Voice client**: `api/voiceClient.ts` — manages WebSocket audio streaming to backend
- **API client**: `api/client.ts` — wraps `window.emux` IPC calls with type-safe methods
- **Styles**: CSS files in `styles/` — `tokens.css` (design tokens), `global.css`, `layout.css`, `components.css`, `ai-assistant.css`
- **Themes**: `ui/themes.ts` + `ui/muiTheme.ts` — light/dark theme support with MUI integration
- **Components**: 17 `.tsx` files in `components/` and `components/sidebar/`

### Build Pipeline

`electron.vite.config.ts` orchestrates three builds:
1. **Main** (`electron/main/index.ts` → `out/main/index.js`)
2. **Preload** (`electron/preload/index.ts` → `out/preload/index.cjs`, CommonJS format)
3. **Renderer** (`web/dist/index.html` → packaged into app)

The renderer must be built first (`bun run --cwd web build`) before `electron-vite build` runs.

## Testing

### Electron Unit Tests

- vitest 3 + node environment
- Native modules are rebuilt for system Node before running tests (`npm rebuild better-sqlite3 node-pty`)
- Test files: `electron/**/*.test.ts`
- Run: `make electron-test` or `npx vitest run electron/main/<file>.test.ts`

### Frontend Unit Tests

- vitest 3 + jsdom + `@testing-library/react`
- Globals enabled (`describe`, `test`, `expect` available without import)
- Setup: `web/src/test/setup.ts` mocks `window.emux` API, `ResizeObserver`, `matchMedia`, and MUI Tooltip
- `vi.mock()` for external deps (xterm, WebSocket, API client)
- Test files: `web/src/**/*.test.ts`, `web/src/**/*.test.tsx`
- Run: `bun run --cwd web test` or `bun run --cwd web test -- src/components/Terminal.test.tsx`

### E2E Tests (Playwright — Electron Desktop)

- **Requires tmux installed.**
- **Builds first** via `make electron-build`
- Tests live under `tests/electron/`
- Config: `playwright.electron.config.ts` (workers: 1, headless, trace on failure)
- Key tests: `app.spec.ts`, `terminal.spec.ts`
- Run: `make electron-desktop-e2e`

## Style & Conventions

- **TypeScript**: Strict mode. `noUncheckedIndexedAccess` enabled — array/record index access returns `T | undefined`
- **Imports**: Frontend uses `.js` extensions for all imports (ESM bundler resolution). No path aliases in frontend — all relative. Electron uses `@shared` alias for `electron/shared/`
- **Formatting**: Prettier configured for `web/` directory only (`.prettierrc` + `.prettierignore`)
- **No ESLint** or pre-commit hooks
- **No CI** (no `.github/workflows`)
- **Test patterns**: `vi.mock()` for module mocks, `@testing-library/react` for component tests

## Config

Runtime config is JSONC (`config.jsonc` by default, ignored by git). Configure via Settings UI in the Electron app.

Key rules:
- `server.bind` defaults to `127.0.0.1:7331`
- `auth.token` may be empty **only** when binding to localhost. Non-localhost requires a token
- Local tmux connections only in V1

Example: `config.example.jsonc`

## Gotchas

- E2E tests manipulate real tmux sessions. Do not run E2E while using tmux for other work
- Frontend must be built before Electron packaging so `web/dist` exists
- Playwright generates artifacts in `test-results/` (ignored by git)
- Native modules (`node-pty`, `better-sqlite3`) must be rebuilt for Electron ABI after any Node or Electron version change. Run `make electron-rebuild` after updating dependencies
- Electron and system Node have different ABIs. Tests use `npm rebuild` (system Node). Packaging uses `bunx @electron/rebuild` (Electron ABI)
- The `window.emux` API is only available in Electron — frontend tests mock it in `setup.ts`
- Voice control requires a DashScope API key configured via Settings UI

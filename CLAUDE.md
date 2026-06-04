# AGENTS.md — Emux

## Project

Web-based tmux management desktop app. Electron main + preload processes (TypeScript), React/Vite frontend renderer, and better-sqlite3 local state persistence.

## Prerequisites

- Bun
- Node.js (matching Electron's bundled version for native module ABI compatibility)
- tmux (for local management and E2E tests)
- macOS arm64 for the desktop app

Native modules `node-pty` and `better-sqlite3` require compilation. Run `make electron-rebuild` after a Node or Electron version change.

## Developer Commands

| Command | What it does |
|---------|-------------|
| `make` / `make build` | Installs web deps, builds frontend to `web/dist`, builds standalone server binary |
| `make electron-dev` | Installs deps, builds renderer, starts Electron dev mode via `electron-vite dev` |
| `make electron-build` | Installs deps, builds renderer + main + preload via `electron-vite`, packages via `electron-builder --mac` → `dist-electron/mac-arm64/Emux.app` |
| `make electron-test` | Rebuilds native modules for system Node, runs vitest unit tests |
| `make typecheck` | Runs `tsc --noEmit` in `web/` |
| `make e2e` | **Builds first**, then runs Playwright browser E2E tests against standalone server |
| `make electron-desktop-e2e` | **Builds first**, then runs Playwright E2E tests against the Electron desktop app |
| `make e2e-electron` | Alias for `make electron-desktop-e2e` |
| `make electron-rebuild` | Rebuilds native modules (`better-sqlite3`, `node-pty`) for Electron via `@electron/rebuild` |
| `make clean` | Removes `bin/`, `web/dist`, `out/`, `dist-electron/`, and install stamps |

Run order when verifying: `make build` → `make electron-test` → `make typecheck` → `make e2e`.

## Architecture

### Electron Main Process (`electron/main/`)

Entry: `electron/main/index.ts`. Reads JSONC config, manages the Electron app lifecycle, creates BrowserWindow instances, and serves the Vite build from `web/dist`. Handles IPC channels for tmux session management, local terminal access via `node-pty`, and SQLite persistence via `better-sqlite3`.

Core runtime scope:
- Local tmux terminal management only for V1.
- SSH connections are intentionally excluded from V1.
- Intelligence/AI analysis is intentionally excluded from V1 (but Qwen3.5-Omni voice control IS a V1-supported capability).

### Electron Preload (`electron/preload/`)

Exposes a secure IPC bridge to the renderer via `contextBridge`. Only whitelisted methods are exposed. No direct Node.js API access from renderer code.

### Renderer / Frontend (`web/`)

Vite 7 + React 18 + TypeScript (strict). Entry: `web/src/main.tsx`.

- State: Single React Context (`AppContext` in `state/store.tsx`) — no Redux/Zustand.
- API: `api/client.ts` wraps `fetch` with Bearer auth from `sessionStorage("emux-auth-token")`.
- WebSocket: `api/websocket.ts` (`TerminalWebSocket` class) with write queue, auto-reconnect (3 attempts, linear backoff).
- Terminal: `components/Terminal.tsx` integrates xterm.js (`@xterm/xterm`) with `FitAddon` + `WebLinksAddon`. Only the active pane mounts a Terminal instance.
- Components: 16 `.tsx` files in `components/`. Key ones: `Sidebar`, `MainPanel`, `WindowTabs`, `PaneCanvas`, `Terminal`, `SettingsPanel`.
- Styles: CSS files in `styles/` — `tokens.css`, `global.css`, `layout.css`, `components.css` (~1550 lines). No CSS framework.

Frontend static files are built to `web/dist` and packaged into the Electron app by `electron-builder`.

## Testing

### Electron Unit Tests

- vitest 3 + jsdom + `@testing-library/react`.
- Native modules are rebuilt for system Node before running tests (`npm rebuild better-sqlite3 node-pty`).
- Test file: `electron/main/native-smoke.test.ts` verifies native module loading.
- Run: `make electron-test`.

### Frontend Unit Tests

- vitest 3 + jsdom + `@testing-library/react`.
- Globals enabled (`describe`, `test`, `expect` available without import).
- Setup: `web/src/test/setup.ts` mocks `ResizeObserver`, `matchMedia`, injects test auth token.
- `vi.mock()` for external deps (xterm, WebSocket, API client).
- Pattern: `src/**/*.test.ts`, `src/**/*.test.tsx`.
- Run: `bun run --cwd web test`.

### E2E Tests (Playwright — Browser)

- **Requires tmux installed.** Playwright auto-spawns a detached tmux session for each run.
- **Build first**: `make e2e` runs `make build` before Playwright. `./bin/emux` must exist and be fresh.
- Playwright config (`playwright.config.ts` at repo root) auto-creates a temp `config.jsonc` and a tmux session `emux-playwright-{pid}`.
- **Auth injection required**: Every test must set `sessionStorage.setItem("emux-auth-token", "playwright-token")` via `page.addInitScript()`.
- `session-random-switch.spec.ts` creates 3 extra tmux sessions and uses a seeded PRNG (seed 42) for deterministic random switching.
- `reuseExistingServer: !process.env.CI` — non-CI envs reuse an already-running server. Set `CI=true` for a fresh server.
- Playwright import path in tests: `../../web/node_modules/@playwright/test/index.js` (relative, not package name).
- Run: `make e2e`.

### E2E Tests (Playwright — Electron Desktop)

- **Requires tmux installed.**
- **Build first**: `make electron-desktop-e2e` runs `make electron-build`.
- Tests live under `tests/electron/`.
- Playwright config: `playwright.electron.config.ts`.
- Run: `make electron-desktop-e2e`.

## Style & Conventions

- **TypeScript**: Strict mode. `noUncheckedIndexedAccess` enabled — array/record index access is `T | undefined`.
- **Imports**: Frontend uses `.js` extensions for all imports (ESM bundler resolution). No path aliases — all relative. Electron main/preload use standard TypeScript resolution via `electron-vite`.
- **No linting/formatting tooling** (no ESLint, Prettier, or pre-commit hooks).
- **No CI** (no `.github/workflows`).

## Config

Runtime config is JSONC (`config.jsonc` by default, ignored by git). Use `-c <path>` for custom path (standalone server) or configure via Settings UI (Electron app).

Key rules:
- `server.bind` defaults to `127.0.0.1:7331`.
- `auth.token` may be empty **only** when binding to localhost. Non-localhost requires a token.
- V1 supports local tmux connections only. Do not document SSH or intelligence as supported runtime features (Qwen3.5-Omni voice control is an exception).

Example: `config.example.jsonc`.

## Gotchas

- `make e2e` will fail if `./bin/emux` is stale. Always build first.
- E2E tests manipulate real tmux sessions. Do not run E2E while using tmux for other work.
- Frontend must be built before Electron packaging so `web/dist` exists.
- Playwright generates artifacts in `test-results/` (ignored by git).
- Native modules (`node-pty`, `better-sqlite3`) must be rebuilt for Electron ABI after any Node or Electron version change. Run `make electron-rebuild` after updating dependencies.
- Electron and system Node may have different ABIs. Test builds use `npm rebuild` (system Node). Package builds use `bunx @electron/rebuild` (Electron ABI).

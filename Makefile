.DEFAULT_GOAL := build

.PHONY: build dev app clean test typecheck e2e e2e-electron electron-dev electron-build electron-compile electron-test electron-rebuild electron-desktop-e2e ensure-electron-abi

# Electron configuration
ELECTRON_OUT := out
ELECTRON_DIST := dist-electron
WEB_SOURCES := $(shell find web/src web/index.html web/package.json web/vite.config.ts web/tsconfig.json -type f 2>/dev/null)

# Default build: Electron app
build: electron-build

web/.bun-install-stamp: web/package.json web/bun.lock
	bun install --cwd web
	@touch $@

web/dist/index.html: $(WEB_SOURCES) web/.bun-install-stamp
	bun run --cwd web build

clean:
	rm -rf web/dist web/.bun-install-stamp node_modules out dist-electron

test: electron-test
	bun run --cwd web test

typecheck:
	bun run --cwd web typecheck
	npx tsc --noEmit -p electron/tsconfig.json

dev: electron-dev

e2e: electron-desktop-e2e

e2e-electron: electron-desktop-e2e

# ===== Electron Targets =====

# Install Electron dependencies
node_modules: package.json
	bun install

# Ensure native modules are built for Electron
ensure-electron-abi: node_modules
	@echo "Checking native module ABI compat with Electron..."
	@ELECTRON_RUN_AS_NODE=1 npx electron -e "require('better-sqlite3')(':memory:')" 2>/dev/null || $(MAKE) electron-rebuild

# Development mode with electron-vite
electron-dev: node_modules web/dist/index.html ensure-electron-abi
	node scripts/electron-dev.mjs

# Compile only (main + preload + renderer) — fast, no packaging
electron-compile: node_modules web/dist/index.html ensure-electron-abi
	npx electron-vite build

# Full build: compile + package .app/.dmg
electron-build: electron-compile
	npx electron-builder --mac

# Build and open the DMG installer (shows macOS install dialog)
app: electron-build
	open dist-electron/Emux-*.dmg

# Run Electron tests (rebuild for system Node first, then run vitest)
electron-test: rebuild-for-dev
	npx vitest run electron

# Rebuild native modules for Electron (for packaging)
electron-rebuild: node_modules
	bunx @electron/rebuild -f -w better-sqlite3 -w node-pty

# Rebuild native modules for system Node (for testing)
rebuild-for-dev: node_modules
	npm rebuild better-sqlite3 node-pty

# Run Electron desktop E2E tests using Playwright
electron-desktop-e2e: electron-build
	@if ! command -v tmux >/dev/null 2>&1; then \
		echo "tmux not found; Electron desktop E2E specs will skip."; \
		exit 0; \
	fi
	CI=true ./web/node_modules/.bin/playwright test -c playwright.electron.config.ts

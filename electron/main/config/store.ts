/**
 * Config Store - Load, save, and manage config with conflict detection
 */

import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { parseJsonc, stringifyJson } from "./jsonc.js";
import { defaultConfig, firstLaunchConfig, defaultConfigFileName } from "./defaults.js";
import { normalizeConfig, validateAuth, validatePath, validateOmni, ConfigError, ConfigErrorCode } from "./validation.js";
import type { Config, ConfigResponse, ConfigAuthResponse, ConfigIntelligenceResponse, ConfigIntelligenceProviderResponse, ConfigOmniResponse } from "./types.js";

const FALLBACK_CONFIG_PATH = path.join(os.homedir(), "Library", "Application Support", "emux", "config.jsonc");

/**
 * Config Store - thread-safe config management
 */
export class ConfigStore {
  private config: Config;
  private configPath: string;
  private modTime: Date | null;

  constructor(config: Config, configPath: string, modTime: Date | null) {
    this.config = config;
    this.configPath = configPath;
    this.modTime = modTime;
  }

  /**
   * Get current config snapshot
   */
  snapshot(): Config {
    return { ...this.config };
  }

  /**
   * Get config path
   */
  getPath(): string {
    return this.configPath;
  }

  /**
   * Get modified time
   */
  getModTime(): Date | null {
    return this.modTime;
  }

  /**
   * Replace config entirely (for updates)
   */
  async replace(newConfig: Config): Promise<void> {
    // Check for conflicts
    await this.checkConflict();

    // Normalize and save
    const normalized = normalizeConfig(newConfig);
    await this.saveInternal(normalized);
    this.config = normalized;
  }

  /**
   * Replace in-memory only (no save)
   */
  replaceInMemory(newConfig: Config): void {
    const normalized = normalizeConfig(newConfig);
    this.config = normalized;
  }

  /**
   * Update config with callback
   */
  async update(updateFn: (config: Config) => void): Promise<void> {
    await this.checkConflict();

    const updated = { ...this.config };
    updateFn(updated);

    const normalized = normalizeConfig(updated);
    await this.saveInternal(normalized);
    this.config = normalized;
  }

  /**
   * Save to disk
   */
  async save(): Promise<void> {
    await this.checkConflict();
    await this.saveInternal(this.config);
  }

  /**
   * Reload from disk
   */
  async reload(): Promise<void> {
    const loaded = await loadConfigFile(this.configPath);
    this.config = loaded.config;
    this.modTime = loaded.modTime;
  }

/**
   * Check if file was modified externally (conflict detection)
   */
  private async checkConflict(): Promise<void> {
    try {
      const stats = fs.statSync(this.configPath);
      const currentModTime = stats.mtime;

      if (this.modTime && currentModTime.getTime() !== this.modTime.getTime()) {
        throw new ConfigError(
          ConfigErrorCode.ConfigModified,
          "config file changed on disk"
        );
      }
    } catch (err) {
      const nodeErr = err as NodeJS.ErrnoException;
      if (nodeErr.code === "ENOENT") {
        return;
      }
      throw err;
    }
  }

  /**
   * Internal save with atomic write
   */
  private async saveInternal(config: Config): Promise<void> {
    const normalized = normalizeConfig(config);
    const data = stringifyJson(normalized, true);

    // Create temp file path
    const tmpPath = `${this.configPath}.tmp.${randomHex(8)}`;

    try {
      // Write to temp file
      const dir = path.dirname(this.configPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      fs.writeFileSync(tmpPath, data, { encoding: "utf-8", mode: 0o600 });

      // Get current mod time for conflict check (if file exists)
      let originalStats: fs.Stats | null = null;
      try {
        originalStats = fs.statSync(this.configPath);
      } catch {
        // File doesn't exist, that's fine
      }

      // Check if mod time changed since we loaded
      if (this.modTime && originalStats) {
        const currentModTime = originalStats.mtime;
        if (currentModTime.getTime() !== this.modTime.getTime()) {
          fs.unlinkSync(tmpPath);
          throw new ConfigError(
            ConfigErrorCode.ConfigModified,
            "config file changed on disk"
          );
        }
      }

      // Atomic rename
      fs.renameSync(tmpPath, this.configPath);

      // Sync directory
      const dirFd = fs.openSync(dir, "r");
      try {
        fs.fsyncSync(dirFd);
      } finally {
        fs.closeSync(dirFd);
      }

      // Update mod time
      const newStats = fs.statSync(this.configPath);
      this.modTime = newStats.mtime;
    } catch (err) {
      // Clean up temp file on error
      try {
        if (fs.existsSync(tmpPath)) {
          fs.unlinkSync(tmpPath);
        }
      } catch {
        // Ignore cleanup errors
      }
      throw err;
    }
  }

  /**
   * Get sanitized config for renderer (secrets stripped)
   */
  getSanitized(): ConfigResponse {
    return createConfigResponse(this.config, this.config);
  }
}

/**
 * Load config from path
 * Priority: workspacePath → cwd → fallback (only if no path specified)
 */
export async function loadConfig(requestedPath?: string): Promise<ConfigStore> {
  // If a specific path was requested, use it directly (don't check fallback)
  if (requestedPath && requestedPath.trim() !== "") {
    const resolvedPath = path.isAbsolute(requestedPath)
      ? requestedPath
      : path.resolve(process.cwd(), requestedPath);

    if (fs.existsSync(resolvedPath)) {
      const loaded = await loadConfigFile(resolvedPath);
      return new ConfigStore(loaded.config, resolvedPath, loaded.modTime);
    }

    // First launch at requested path
    const defaultCfg = defaultConfig();
    const store = new ConfigStore(defaultCfg, resolvedPath, null);
    await store.save();
    return store;
  }

  // Try workspace/cwd config first (no specific path requested)
  const workspacePath = await resolveConfigPath(requestedPath);

  if (workspacePath && fs.existsSync(workspacePath)) {
    const loaded = await loadConfigFile(workspacePath);
    return new ConfigStore(loaded.config, workspacePath, loaded.modTime);
  }

  // Try fallback path
  if (fs.existsSync(FALLBACK_CONFIG_PATH)) {
    const loaded = await loadConfigFile(FALLBACK_CONFIG_PATH);
    return new ConfigStore(loaded.config, FALLBACK_CONFIG_PATH, loaded.modTime);
  }

  // First launch: create default config at fallback path
  const finalPath = FALLBACK_CONFIG_PATH;

  const defaultCfg = defaultConfig();
  const store = new ConfigStore(defaultCfg, finalPath, null);
  await store.save();

  return store;
}

/**
 * Resolve config path from request
 */
async function resolveConfigPath(requestedPath?: string): Promise<string | null> {
  if (!requestedPath || requestedPath.trim() === "") {
    // Check cwd for config.jsonc
    const cwdPath = path.resolve(process.cwd(), defaultConfigFileName());
    return cwdPath;
  }

  // Resolve relative paths against cwd
  if (!path.isAbsolute(requestedPath)) {
    return path.resolve(process.cwd(), requestedPath);
  }

  return requestedPath;
}

/**
 * Convert camelCase config keys to snake_case to match Config type.
 * Config files may be authored in camelCase for consistency with frontend,
 * while the Electron backend keeps the persisted config shape in snake_case.
 */
function convertCamelToSnakeConfig(obj: unknown): Partial<Config> {
  if (typeof obj !== "object" || obj === null) {
    return {};
  }

  const input = obj as Record<string, unknown>;
  const result: Record<string, unknown> = {};

  const topLevelMap: Record<string, string> = {
    schemaVersion: "schema_version",
  };

  for (const [key, value] of Object.entries(input)) {
    const targetKey = topLevelMap[key] ?? key;
    result[targetKey] = value;
  }

  if (input.ui && typeof input.ui === "object") {
    const ui = input.ui as Record<string, unknown>;
    const uiResult: Record<string, unknown> = {};
    if (ui.theme !== undefined) uiResult.theme = ui.theme;
    if (ui.windowTheme !== undefined || ui.window_theme !== undefined) {
      uiResult.window_theme = ui.windowTheme ?? ui.window_theme;
    }
    if (ui.fontSize !== undefined || ui.font_size !== undefined) {
      uiResult.font_size = ui.fontSize ?? ui.font_size;
    }
    if (ui.terminalFontSize !== undefined || ui.terminal_font_size !== undefined) {
      uiResult.terminal_font_size = ui.terminalFontSize ?? ui.terminal_font_size;
    }
    if (ui.terminalFontWeight !== undefined || ui.terminal_font_weight !== undefined) {
      uiResult.terminal_font_weight = ui.terminalFontWeight ?? ui.terminal_font_weight;
    }
    result.ui = uiResult;
  }

  if (Array.isArray(input.connections)) {
    result.connections = input.connections.map((conn: Record<string, unknown>) => ({
      name: conn.name ?? conn.target_name ?? conn.targetName ?? conn.id,
      connection_type: conn.connection_type ?? conn.type,
      host: conn.host,
      port: conn.port,
      user: conn.user,
      private_key_path: conn.private_key_path ?? conn.privateKeyPath,
      known_hosts_path: conn.known_hosts_path ?? conn.knownHostsPath,
    }));
  }

  if (input.intelligence && typeof input.intelligence === "object") {
    const intel = input.intelligence as Record<string, unknown>;
    const intelligence: Record<string, unknown> = {};
    if (intel.enabled !== undefined) intelligence.enabled = intel.enabled;
    if (intel.active_provider !== undefined || intel.activeProvider !== undefined) {
      intelligence.active_provider = intel.active_provider ?? intel.activeProvider;
    }
    if (Array.isArray(intel.providers)) {
      intelligence.providers = intel.providers.map((p: Record<string, unknown>) => ({
        name: p.name,
        provider: p.provider,
        model: p.model,
        api_key: p.api_key ?? p.apiKey,
        base_url: p.base_url ?? p.baseURL,
      }));
    }
    if (intel.provider !== undefined) intelligence.provider = intel.provider;
    if (intel.model !== undefined) intelligence.model = intel.model;
    if (intel.api_key !== undefined || intel.apiKey !== undefined) {
      intelligence.api_key = intel.api_key ?? intel.apiKey;
    }
    if (intel.base_url !== undefined || intel.baseURL !== undefined) {
      intelligence.base_url = intel.base_url ?? intel.baseURL;
    }
    if (intel.max_bytes !== undefined || intel.maxBytes !== undefined) {
      intelligence.max_bytes = intel.max_bytes ?? intel.maxBytes;
    }
    if (intel.timeout_sec !== undefined || intel.timeoutSec !== undefined) {
      intelligence.timeout_sec = intel.timeout_sec ?? intel.timeoutSec;
    }
    if (intel.min_session_interval_sec !== undefined || intel.minSessionIntervalSec !== undefined) {
      intelligence.min_session_interval_sec = intel.min_session_interval_sec ?? intel.minSessionIntervalSec;
    }
    if (intel.max_concurrency !== undefined || intel.maxConcurrency !== undefined) {
      intelligence.max_concurrency = intel.max_concurrency ?? intel.maxConcurrency;
    }
    if (intel.cache_ttl_sec !== undefined || intel.cacheTTLSec !== undefined) {
      intelligence.cache_ttl_sec = intel.cache_ttl_sec ?? intel.cacheTTLSec;
    }
    result.intelligence = intelligence;
  }

  if (input.logs && typeof input.logs === "object") {
    const logs = input.logs as Record<string, unknown>;
    const logsResult: Record<string, unknown> = {};
    if (logs.level !== undefined) logsResult.level = logs.level;
    if (logs.rotation_size_bytes !== undefined || logs.rotationSizeBytes !== undefined) {
      logsResult.rotation_size_bytes = logs.rotation_size_bytes ?? logs.rotationSizeBytes;
    }
    if (logs.retention_days !== undefined || logs.retentionDays !== undefined) {
      logsResult.retention_days = logs.retention_days ?? logs.retentionDays;
    }
    result.logs = logsResult;
  }

  if (input.omni && typeof input.omni === "object") {
    const omni = input.omni as Record<string, unknown>;
    const omniResult: Record<string, unknown> = {};
    if (omni.enabled !== undefined) omniResult.enabled = omni.enabled;
    if (omni.dashscope_api_key !== undefined || omni.dashscopeApiKey !== undefined) {
      omniResult.dashscope_api_key = omni.dashscope_api_key ?? omni.dashscopeApiKey;
    }
    if (omni.microphone_disabled !== undefined || omni.microphoneDisabled !== undefined) {
      omniResult.microphone_disabled = omni.microphone_disabled ?? omni.microphoneDisabled;
    }
    if (omni.voice !== undefined) omniResult.voice = omni.voice;
    if (omni.model !== undefined) omniResult.model = omni.model;
    if (omni.endpoint !== undefined) omniResult.endpoint = omni.endpoint;
    if (omni.continuous_listening !== undefined || omni.continuousListening !== undefined) {
      omniResult.continuous_listening = omni.continuous_listening ?? omni.continuousListening;
    }
    if (omni.store_raw_audio !== undefined || omni.storeRawAudio !== undefined) {
      omniResult.store_raw_audio = omni.store_raw_audio ?? omni.storeRawAudio;
    }
    if (omni.audit_log_path !== undefined || omni.auditLogPath !== undefined) {
      omniResult.audit_log_path = omni.audit_log_path ?? omni.auditLogPath;
    }
    if (omni.vad_enabled !== undefined || omni.vadEnabled !== undefined) {
      omniResult.vad_enabled = omni.vad_enabled ?? omni.vadEnabled;
    }
    if (omni.vad_threshold !== undefined || omni.vadThreshold !== undefined) {
      omniResult.vad_threshold = omni.vad_threshold ?? omni.vadThreshold;
    }
    result.omni = omniResult;
  }

  return result as Partial<Config>;
}

/**
 * Load config from file
 */
async function loadConfigFile(filePath: string): Promise<{ config: Config; modTime: Date }> {
  const data = fs.readFileSync(filePath, { encoding: "utf-8" });
  const parsed = parseJsonc(data);

  const converted = convertCamelToSnakeConfig(parsed);

  // Merge with defaults for missing fields
  const cfg = normalizeConfig({
    ...defaultConfig(),
    ...converted,
  });

  const stats = fs.statSync(filePath);
  return { config: cfg, modTime: stats.mtime };
}

/**
 * Expand user path (~)
 */
export function expandUserPath(inputPath: string): string {
  const trimmed = inputPath.trim();
  if (!trimmed.startsWith("~/")) {
    return inputPath;
  }

  const home = os.homedir();
  return path.join(home, trimmed.slice(2));
}

/**
 * Resolve base path relative to config file location
 */
export function resolveBasePath(basePath: string, configPath: string): string {
  const trimmed = basePath.trim();
  if (trimmed === "") {
    throw new ConfigError(ConfigErrorCode.PathMissing, "path is empty or missing");
  }

  // Handle ~ expansion
  if (trimmed.startsWith("~")) {
    const home = os.homedir();
    if (trimmed === "~") {
      return home;
    }
    if (trimmed.startsWith("~/")) {
      return path.join(home, trimmed.slice(2));
    }
    return path.join(home, trimmed.slice(1));
  }

  // Absolute path
  if (path.isAbsolute(trimmed)) {
    return trimmed;
  }

  // Relative path - resolve against config file directory
  const configDir = path.dirname(configPath);
  return path.resolve(configDir, trimmed);
}

/**
 * Create config response with sanitized secrets
 */
function createConfigResponse(original: Config, _sanitized: Config): ConfigResponse {
  // For auth: always return empty token, include tokenConfigured flag
  const auth: ConfigAuthResponse = {
    token: "",
    token_configured: original.auth.token.trim() !== "",
  };

  // For intelligence: include apiKey only if configured, with apiKeyConfigured flag
  const intelligenceProviders: ConfigIntelligenceProviderResponse[] = original.intelligence.providers.map(
    (p) => ({
      name: p.name,
      provider: p.provider,
      model: p.model,
      base_url: p.base_url,
      api_key_configured: p.api_key.trim() !== "",
      api_key: p.api_key.trim() !== "" ? p.api_key : null,
    })
  );

  const intelligence: ConfigIntelligenceResponse = {
    enabled: original.intelligence.enabled,
    active_provider: original.intelligence.active_provider,
    providers: intelligenceProviders,
    max_bytes: original.intelligence.max_bytes,
    timeout_sec: original.intelligence.timeout_sec,
    min_session_interval_sec: original.intelligence.min_session_interval_sec,
    max_concurrency: original.intelligence.max_concurrency,
    cache_ttl_sec: original.intelligence.cache_ttl_sec,
  };

  // For omni: dashscope_api_key included when configured, with flag
  const dashscopeKey = original.omni.dashscope_api_key;
  const dashscopeConfigured =
    dashscopeKey !== null && dashscopeKey !== undefined && dashscopeKey.trim() !== "";

  const omni: ConfigOmniResponse = {
    enabled: original.omni.enabled,
    dashscope_api_key: dashscopeConfigured ? dashscopeKey : null,
    dashscope_api_key_configured: dashscopeConfigured,
    microphone_disabled: original.omni.microphone_disabled,
    voice: original.omni.voice,
    model: original.omni.model,
    endpoint: original.omni.endpoint,
    continuous_listening: original.omni.continuous_listening,
    store_raw_audio: original.omni.store_raw_audio,
    audit_log_path: original.omni.audit_log_path,
    vad_enabled: original.omni.vad_enabled,
    vad_threshold: original.omni.vad_threshold,
  };

  return {
    schema_version: original.schema_version,
    path: original.path,
    server: original.server,
    auth,
    tmux: original.tmux,
    connections: original.connections,
    ui: original.ui,
    intelligence,
    logs: original.logs,
    omni,
  };
}

/**
 * Preserve secret fields when updating.
 */
export function preserveSecretFields(current: Config, payload: Config): void {
  // Preserve auth token if payload token is empty
  if (!payload.auth.token || payload.auth.token.trim() === "") {
    payload.auth.token = current.auth.token;
  }

  // Preserve intelligence legacy api_key if payload is empty
  if (!payload.intelligence.api_key || payload.intelligence.api_key.trim() === "") {
    payload.intelligence.api_key = current.intelligence.api_key;
  }

  // Preserve omni dashscope_api_key
  const payloadKey = payload.omni.dashscope_api_key;
  if (!payloadKey || (typeof payloadKey === "string" && payloadKey.trim() === "")) {
    payload.omni.dashscope_api_key = current.omni.dashscope_api_key;
  }

  // Preserve provider api_keys by name matching
  const payloadNames = payload.intelligence.providers.map((p) => p.name);
  const matchedIndices: number[] = [];

  for (const provider of payload.intelligence.providers) {
    if (provider.api_key && provider.api_key.trim() !== "") {
      continue;
    }

    // Find matching provider in current by name
    const matchIndex = current.intelligence.providers.findIndex(
      (cp) => cp.name === provider.name
    );

    if (matchIndex >= 0) {
      const matchedProvider = current.intelligence.providers[matchIndex];
      if (!matchedProvider) {
        continue;
      }
      provider.api_key = matchedProvider.api_key;
      matchedIndices.push(matchIndex);
      continue;
    }

    // Find first unmatched current provider with api_key
    const unusedIndex = current.intelligence.providers.findIndex(
      (cp, idx) =>
        !matchedIndices.includes(idx) &&
        cp.api_key.trim() !== "" &&
        !payloadNames.includes(cp.name)
    );

    if (unusedIndex >= 0) {
      const unusedProvider = current.intelligence.providers[unusedIndex];
      if (!unusedProvider) {
        continue;
      }
      provider.api_key = unusedProvider.api_key;
      matchedIndices.push(unusedIndex);
    }
  }
}

/**
 * Generate random hex string
 */
function randomHex(byteLen: number): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Validate full config (runs all validations)
 */
export function validateFullConfig(config: Config): void {
  validateAuth(config);
  validatePath(config);
  validateOmni(config);
}

/**
 * Default Config Values
 * Mirrors Rust default functions exactly
 */

import type { Config, ServerConfig, AuthConfig, TmuxConfig, UIConfig, IntelligenceConfig, LogsConfig, OmniConfig } from "./types.js";

const DEFAULT_CONFIG_FILE_NAME = "config.jsonc";
const DEFAULT_KNOWN_HOSTS_PATH = "~/.ssh/known_hosts";
const DEFAULT_BASE_PATH = ".";
const MIN_UI_FONT_SIZE = 12;
const MAX_UI_FONT_SIZE = 24;
const MIN_TERMINAL_FONT_SIZE = 8;
const MAX_TERMINAL_FONT_SIZE = 32;
const MAX_OMNI_NAME_LEN = 64;
const VALID_TERMINAL_FONT_WEIGHTS = ["normal", "bold", "100", "200", "300", "400", "500", "600", "700", "800", "900"];
const VALID_OMNI_MODELS = ["qwen3.5-omni-flash-realtime", "qwen3.5-omni-plus-realtime"];
const VALID_OMNI_ENDPOINT_HOSTS = ["dashscope.aliyuncs.com", "dashscope-intl.aliyuncs.com"];
const VALID_OMNI_ENDPOINT_PATH = "/api-ws/v1/realtime";

export function defaultSchemaVersion(): number {
  return 1;
}

export function defaultBind(): string {
  return "127.0.0.1:7331";
}

export function defaultBasePath(): string {
  return DEFAULT_BASE_PATH;
}

export function defaultTmuxPath(): string {
  return "tmux";
}

export function defaultTheme(): string {
  return "dark";
}

export function defaultUiFontSize(): number {
  return 16;
}

export function defaultTerminalFontSize(): number {
  return 14;
}

export function defaultTerminalFontWeight(): string {
  return "normal";
}

export function defaultMaxBytes(): number {
  return 20_000;
}

export function defaultTimeoutSec(): number {
  return 8;
}

export function defaultMinSessionIntervalSec(): number {
  return 60;
}

export function defaultMaxConcurrency(): number {
  return 3;
}

export function defaultCacheTtlSec(): number {
  return 300;
}

export function defaultLogLevel(): string {
  return "info";
}

export function defaultLogRotationSizeBytes(): number {
  return 10 * 1024 * 1024;
}

export function defaultLogRetentionDays(): number {
  return 14;
}

export function defaultOmniModel(): string {
  return "qwen3.5-omni-flash-realtime";
}

export function defaultOmniEndpoint(): string {
  return "wss://dashscope-intl.aliyuncs.com/api-ws/v1/realtime";
}

export function defaultOmniContinuousListening(): boolean {
  return true;
}

export function defaultOmniVadEnabled(): boolean {
  return true;
}

export function defaultOmniVadThreshold(): number {
  return 0.5;
}

export function defaultKnownHostsPath(): string {
  return DEFAULT_KNOWN_HOSTS_PATH;
}

export function defaultConfigFileName(): string {
  return DEFAULT_CONFIG_FILE_NAME;
}

export function isZeroU16(value: number): boolean {
  return value === 0;
}

export function isZeroU32(value: number): boolean {
  return value === 0;
}

export {
  MIN_UI_FONT_SIZE,
  MAX_UI_FONT_SIZE,
  MIN_TERMINAL_FONT_SIZE,
  MAX_TERMINAL_FONT_SIZE,
  MAX_OMNI_NAME_LEN,
  VALID_TERMINAL_FONT_WEIGHTS,
  VALID_OMNI_MODELS,
  VALID_OMNI_ENDPOINT_HOSTS,
  VALID_OMNI_ENDPOINT_PATH,
};

/**
 * Create a default ServerConfig
 */
export function defaultServerConfig(): ServerConfig {
  return {
    bind: defaultBind(),
  };
}

/**
 * Create a default AuthConfig
 */
export function defaultAuthConfig(): AuthConfig {
  return {
    token: "",
  };
}

/**
 * Create a default TmuxConfig
 */
export function defaultTmuxConfig(): TmuxConfig {
  return {
    path: defaultTmuxPath(),
  };
}

/**
 * Create a default UIConfig
 */
export function defaultUIConfig(): UIConfig {
  return {
    theme: defaultTheme(),
    window_theme: defaultTheme(),
    font_size: defaultUiFontSize(),
    terminal_font_size: defaultTerminalFontSize(),
    terminal_font_weight: defaultTerminalFontWeight(),
  };
}

/**
 * Create a default IntelligenceConfig
 */
export function defaultIntelligenceConfig(): IntelligenceConfig {
  return {
    enabled: false,
    active_provider: "",
    providers: [],
    provider: "",
    model: "",
    api_key: "",
    base_url: "",
    max_bytes: defaultMaxBytes(),
    timeout_sec: defaultTimeoutSec(),
    min_session_interval_sec: defaultMinSessionIntervalSec(),
    max_concurrency: defaultMaxConcurrency(),
    cache_ttl_sec: defaultCacheTtlSec(),
  };
}

/**
 * Create a default LogsConfig
 */
export function defaultLogsConfig(): LogsConfig {
  return {
    level: defaultLogLevel(),
    rotation_size_bytes: defaultLogRotationSizeBytes(),
    retention_days: defaultLogRetentionDays(),
  };
}

/**
 * Create a default OmniConfig
 */
export function defaultOmniConfig(): OmniConfig {
  return {
    enabled: false,
    dashscope_api_key: null,
    microphone_disabled: false,
    voice: null,
    model: defaultOmniModel(),
    endpoint: defaultOmniEndpoint(),
    continuous_listening: defaultOmniContinuousListening(),
    store_raw_audio: false,
    audit_log_path: null,
    vad_enabled: defaultOmniVadEnabled(),
    vad_threshold: defaultOmniVadThreshold(),
  };
}

/**
 * Create a default Config (matches Rust Config::default())
 */
export function defaultConfig(): Config {
  return {
    schema_version: defaultSchemaVersion(),
    path: defaultBasePath(),
    server: defaultServerConfig(),
    auth: defaultAuthConfig(),
    tmux: defaultTmuxConfig(),
    connections: [],
    ui: defaultUIConfig(),
    intelligence: defaultIntelligenceConfig(),
    logs: defaultLogsConfig(),
    omni: defaultOmniConfig(),
  };
}

/**
 * First launch config template (for writing to disk)
 */
export function firstLaunchConfig(): string {
  return JSON.stringify(defaultConfig(), null, 2) + "\n";
}
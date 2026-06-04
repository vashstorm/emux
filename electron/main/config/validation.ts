/**
 * Config Validation Functions
 * Mirrors Rust validation logic: validate_auth, validate_path, validate_omni
 */

import type { Config } from "./types.js";
import {
  VALID_OMNI_MODELS,
  VALID_OMNI_ENDPOINT_HOSTS,
  VALID_OMNI_ENDPOINT_PATH,
  MAX_OMNI_NAME_LEN,
  MIN_UI_FONT_SIZE,
  MAX_UI_FONT_SIZE,
  MIN_TERMINAL_FONT_SIZE,
  MAX_TERMINAL_FONT_SIZE,
  VALID_TERMINAL_FONT_WEIGHTS,
  defaultUiFontSize,
  defaultTerminalFontSize,
  defaultTerminalFontWeight,
  defaultTheme,
  defaultMaxBytes,
  defaultTimeoutSec,
  defaultMinSessionIntervalSec,
  defaultMaxConcurrency,
  defaultCacheTtlSec,
  defaultOmniModel,
  defaultOmniEndpoint,
  defaultKnownHostsPath,
  defaultUIConfig,
  defaultIntelligenceConfig,
  defaultLogsConfig,
  defaultOmniConfig,
} from "./defaults.js";

/**
 * ConfigError types - mirrors Rust ConfigError enum
 */
export class ConfigError extends Error {
  constructor(
    public code: ConfigErrorCode,
    message: string
  ) {
    super(message);
    this.name = "ConfigError";
  }
}

export enum ConfigErrorCode {
  ConfigModified = "config_modified",
  AuthTokenRequired = "auth_token_required",
  HomeDirUnavailable = "home_dir_unavailable",
  Io = "io",
  Decode = "decode",
  LockPoisoned = "lock_poisoned",
  PathMissing = "path_missing",
  OmniApiKeyRequired = "omni_api_key_required",
  InvalidOmniModel = "invalid_omni_model",
  InvalidOmniEndpoint = "invalid_omni_endpoint",
  InvalidOmniName = "invalid_omni_name",
}

/**
 * Validate auth requirements
 * - localhost bind address: token optional
 * - non-localhost bind address: token required
 */
export function validateAuth(config: Config): void {
  if (isLocalhostBind(config.server.bind) || config.auth.token.trim() !== "") {
    return;
  }
  throw new ConfigError(
    ConfigErrorCode.AuthTokenRequired,
    "auth token is required for non-localhost bind address"
  );
}

/**
 * Validate path is not empty
 */
export function validatePath(config: Config): void {
  if (config.path.trim() === "") {
    throw new ConfigError(ConfigErrorCode.PathMissing, "path is empty or missing");
  }
}

/**
 * Validate omni configuration
 * - model must be in allowed list
 * - endpoint must be valid (wss://, correct path, allowed host)
 * - voice name must be valid (if present)
 * - if enabled, dashscope_api_key must be present
 */
export function validateOmni(config: Config): void {
  // Validate model
  if (!VALID_OMNI_MODELS.includes(config.omni.model)) {
    throw new ConfigError(
      ConfigErrorCode.InvalidOmniModel,
      `invalid voice model: ${config.omni.model}`
    );
  }

  // Validate endpoint
  validateOmniEndpoint(config.omni.endpoint);

  // Validate voice name if present
  if (config.omni.voice) {
    validateOmniName(config.omni.voice);
  }

  // If omni is enabled, API key is required
  if (!config.omni.enabled) {
    return;
  }

  const hasKey =
    config.omni.dashscope_api_key !== null &&
    config.omni.dashscope_api_key !== undefined &&
    config.omni.dashscope_api_key.trim() !== "";

  if (!hasKey) {
    throw new ConfigError(
      ConfigErrorCode.OmniApiKeyRequired,
      "dashscope API key is required when voice is enabled"
    );
  }
}

/**
 * Validate omni endpoint
 * - Must be wss://
 * - Path must be /api-ws/v1/realtime
 * - Host must be in allowed list
 * - Host must not be localhost/loopback/private
 */
function validateOmniEndpoint(endpoint: string): void {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(endpoint);
  } catch {
    throw new ConfigError(
      ConfigErrorCode.InvalidOmniEndpoint,
      `invalid voice endpoint: ${endpoint}`
    );
  }

  // Must be wss
  if (parsedUrl.protocol !== "wss:") {
    throw new ConfigError(
      ConfigErrorCode.InvalidOmniEndpoint,
      `invalid voice endpoint: ${endpoint}`
    );
  }

  // Path must match
  if (parsedUrl.pathname !== VALID_OMNI_ENDPOINT_PATH) {
    throw new ConfigError(
      ConfigErrorCode.InvalidOmniEndpoint,
      `invalid voice endpoint: ${endpoint}`
    );
  }

  const host = parsedUrl.hostname.toLowerCase();

  // No localhost
  if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") {
    throw new ConfigError(
      ConfigErrorCode.InvalidOmniEndpoint,
      `invalid voice endpoint: ${endpoint}`
    );
  }

  // No private/loopback IPs
  const ip = tryParseIp(host);
  if (ip && (isLoopbackIp(ip) || isPrivateIp(ip))) {
    throw new ConfigError(
      ConfigErrorCode.InvalidOmniEndpoint,
      `invalid voice endpoint: ${endpoint}`
    );
  }

  // Host must be in allowed list
  if (!VALID_OMNI_ENDPOINT_HOSTS.some((h) => h.toLowerCase() === host)) {
    throw new ConfigError(
      ConfigErrorCode.InvalidOmniEndpoint,
      `invalid voice endpoint: ${endpoint}`
    );
  }
}

/**
 * Validate omni voice name
 * - Must not be empty
 * - Must not exceed MAX_OMNI_NAME_LEN
 * - Must only contain alphanumeric, underscore, hyphen, dot
 */
function validateOmniName(voice: string): void {
  if (voice.length === 0 || voice.length > MAX_OMNI_NAME_LEN) {
    throw new ConfigError(
      ConfigErrorCode.InvalidOmniName,
      `invalid voice name: ${voice}`
    );
  }

  const validChars = /^[a-zA-Z0-9_.\-]+$/;
  if (!validChars.test(voice)) {
    throw new ConfigError(
      ConfigErrorCode.InvalidOmniName,
      `invalid voice name: ${voice}`
    );
  }
}

/**
 * Check if bind address is localhost
 */
export function isLocalhostBind(bind: string): boolean {
  const host = extractBindHost(bind);

  if (host === "") {
    return false;
  }

  // localhost (case insensitive)
  if (host.toLowerCase() === "localhost") {
    return true;
  }

  // IPv4 127.0.0.1
  if (host === "127.0.0.1") {
    return true;
  }

  // IPv6 ::1
  if (host === "::1") {
    return true;
  }

  // Try parsing as IP
  const ip = tryParseIp(host);
  if (ip) {
    // IPv4 127.0.0.1
    if (ip.version === 4 && ip.octets[0] === 127) {
      return true;
    }
    // IPv6 ::1
    if (ip.version === 6 && ip.octets.every((o) => o === 0)) {
      return true;
    }
  }

  return false;
}

/**
 * Extract host from bind address (e.g., "127.0.0.1:7331" -> "127.0.0.1")
 */
function extractBindHost(bind: string): string {
  const trimmed = bind.trim();
  if (trimmed === "") {
    return "";
  }

  // Handle IPv6: [::1]:7331
  if (trimmed.startsWith("[")) {
    const end = trimmed.indexOf("]");
    if (end > 0) {
      return trimmed.slice(1, end);
    }
    return "";
  }

  // Handle host:port
  const lastColon = trimmed.lastIndexOf(":");
  if (lastColon > 0) {
    const hostPart = trimmed.slice(0, lastColon);
    // If contains another colon, it's IPv6 without brackets
    if (hostPart.includes(":")) {
      return "";
    }
    return hostPart.trim();
  }

  return trimmed;
}

/**
 * Try parse IP address
 */
function tryParseIp(host: string): { version: 4 | 6; octets: number[] } | null {
  // IPv4
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map(Number);
    if (octets.every((o) => o >= 0 && o <= 255)) {
      return { version: 4, octets };
    }
  }

  // IPv6
  if (host === "::1" || host === "0:0:0:0:0:0:0:1") {
    return { version: 6, octets: [0, 0, 0, 0, 0, 0, 0, 1] };
  }

  return null;
}

/**
 * Check if IP is loopback
 */
function isLoopbackIp(ip: { version: 4 | 6; octets: number[] }): boolean {
  if (ip.version === 4) {
    return ip.octets[0] === 127;
  }
  // IPv6 loopback is ::1
  return ip.octets.every((o) => o === 0);
}

/**
 * Check if IP is private
 */
function isPrivateIp(ip: { version: 4 | 6; octets: number[] }): boolean {
  const [first = 0, second = 0] = ip.octets;
  if (ip.version === 4) {
    // 10.0.0.0/8
    if (first === 10) return true;
    // 172.16.0.0/12
    if (first === 172 && second >= 16 && second <= 31) return true;
    // 192.168.0.0/16
    if (first === 192 && second === 168) return true;
    return false;
  }
  // IPv6 private: fc00::/7
  return first >= 0xfc && first <= 0xfd;
}

/**
 * Normalize config (mirrors Rust Config::normalize())
 * Applies defaults and fixes for missing/invalid values
 */
export function normalizeConfig(config: Config): Config {
  const normalized = { ...config };

  // Normalize connections
  normalized.connections = (normalized.connections || []).map((conn) => {
    const c = { ...conn };

    // Generate random ID if empty
    if (!c.id || c.id.trim() === "") {
      c.id = randomHex(16);
    }

    // Default known_hosts_path for SSH
    if (
      c.connection_type &&
      c.connection_type.toLowerCase() === "ssh" &&
      (!c.known_hosts_path || c.known_hosts_path.trim() === "")
    ) {
      c.known_hosts_path = defaultKnownHostsPath();
    }

    return c;
  });

  normalized.ui = { ...defaultUIConfig(), ...(normalized.ui ?? {}) };

  if (normalized.ui.font_size === 0) {
    normalized.ui.font_size = defaultUiFontSize();
  }
  normalized.ui.font_size = clamp(
    normalized.ui.font_size,
    MIN_UI_FONT_SIZE,
    MAX_UI_FONT_SIZE
  );

  if (normalized.ui.terminal_font_size === 0) {
    normalized.ui.terminal_font_size = defaultTerminalFontSize();
  }
  normalized.ui.terminal_font_size = clamp(
    normalized.ui.terminal_font_size,
    MIN_TERMINAL_FONT_SIZE,
    MAX_TERMINAL_FONT_SIZE
  );

  if (!normalized.ui.window_theme || normalized.ui.window_theme.trim() === "") {
    normalized.ui.window_theme = normalized.ui.theme;
  }

  if (
    !normalized.ui.terminal_font_weight ||
    !VALID_TERMINAL_FONT_WEIGHTS.includes(normalized.ui.terminal_font_weight)
  ) {
    normalized.ui.terminal_font_weight = defaultTerminalFontWeight();
  }

  normalized.intelligence = {
    ...defaultIntelligenceConfig(),
    ...(normalized.intelligence ?? {}),
    providers: normalized.intelligence?.providers ?? [],
  };

  if (normalized.intelligence.max_bytes === 0) {
    normalized.intelligence.max_bytes = defaultMaxBytes();
  }
  if (normalized.intelligence.timeout_sec === 0) {
    normalized.intelligence.timeout_sec = defaultTimeoutSec();
  }
  if (normalized.intelligence.min_session_interval_sec === 0) {
    normalized.intelligence.min_session_interval_sec = defaultMinSessionIntervalSec();
  }
  if (normalized.intelligence.max_concurrency === 0) {
    normalized.intelligence.max_concurrency = defaultMaxConcurrency();
  }
  if (normalized.intelligence.cache_ttl_sec === 0) {
    normalized.intelligence.cache_ttl_sec = defaultCacheTtlSec();
  }

  // Legacy provider migration
  if (
    normalized.intelligence.providers.length === 0 &&
    normalized.intelligence.provider.trim() !== ""
  ) {
    normalized.intelligence.providers = [
      {
        name: normalized.intelligence.provider,
        provider: normalized.intelligence.provider,
        model: normalized.intelligence.model,
        api_key: normalized.intelligence.api_key,
        base_url: normalized.intelligence.base_url,
      },
    ];
    if (!normalized.intelligence.active_provider) {
      normalized.intelligence.active_provider = normalized.intelligence.provider;
    }
  }

  // Auto-set active_provider if only one provider
  if (
    !normalized.intelligence.active_provider &&
    normalized.intelligence.providers.length === 1
  ) {
    normalized.intelligence.active_provider = normalized.intelligence.providers[0]!.name;
  }

  // Trim provider strings
  for (const provider of normalized.intelligence.providers) {
    if (provider.name) provider.name = provider.name.trim();
    if (provider.provider) provider.provider = provider.provider.trim();
    if (provider.model) provider.model = provider.model.trim();
    if (provider.base_url) provider.base_url = provider.base_url.trim();
  }

  normalized.logs = { ...defaultLogsConfig(), ...(normalized.logs ?? {}) };

  if (!normalized.logs.level || normalized.logs.level.trim() === "") {
    normalized.logs.level = "info";
  }

  normalized.omni = { ...defaultOmniConfig(), ...(normalized.omni ?? {}) };

  if (!normalized.omni.model || normalized.omni.model.trim() === "") {
    normalized.omni.model = defaultOmniModel();
  }
  if (!normalized.omni.endpoint || normalized.omni.endpoint.trim() === "") {
    normalized.omni.endpoint = defaultOmniEndpoint();
  }
  if (!VALID_OMNI_MODELS.includes(normalized.omni.model)) {
    normalized.omni.model = defaultOmniModel();
  }
  normalized.omni.vad_threshold = clamp(normalized.omni.vad_threshold, 0, 1);

  return normalized;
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
 * Clamp value between min and max
 */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

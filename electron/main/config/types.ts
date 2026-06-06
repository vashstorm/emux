/**
 * Config Type Definitions
 * TypeScript backend config shape (snake_case preserved for config files)
 */

export interface ServerConfig {
  bind: string;
}

export interface AuthConfig {
  token: string;
}

export interface TmuxConfig {
  path: string;
}

export interface ConnectionConfig {
  connection_type: string;
  host: string;
  port: number;
  user: string;
  private_key_path: string;
  known_hosts_path: string;
  name: string;
}

export interface UIConfig {
  theme: string;
  window_theme: string;
  font_size: number;
  terminal_font_size: number;
  terminal_font_weight: string;
}

export interface IntelligenceProviderConfig {
  name: string;
  provider: string;
  model: string;
  api_key: string;
  base_url: string;
}

export interface IntelligenceConfig {
  enabled: boolean;
  active_provider: string;
  providers: IntelligenceProviderConfig[];
  provider: string;
  model: string;
  api_key: string;
  base_url: string;
  max_bytes: number;
  timeout_sec: number;
  min_session_interval_sec: number;
  max_concurrency: number;
  cache_ttl_sec: number;
}

export interface LogsConfig {
  level: string;
  rotation_size_bytes: number;
  retention_days: number;
}

export interface OmniConfig {
  enabled: boolean;
  dashscope_api_key: string | null;
  microphone_disabled: boolean;
  voice: string | null;
  model: string;
  endpoint: string;
  continuous_listening: boolean;
  store_raw_audio: boolean;
  audit_log_path: string | null;
  vad_enabled: boolean;
  vad_threshold: number;
}

/**
 * Full config structure used by the Electron main process
 */
export interface Config {
  schema_version: number;
  path: string;
  server: ServerConfig;
  auth: AuthConfig;
  tmux: TmuxConfig;
  connections: ConnectionConfig[];
  ui: UIConfig;
  intelligence: IntelligenceConfig;
  logs: LogsConfig;
  omni: OmniConfig;
}

/**
 * Config response types for API (with sanitization indicators)
 */
export interface ConfigAuthResponse {
  token: string;
  token_configured: boolean;
}

export interface ConfigIntelligenceProviderResponse {
  name: string;
  provider: string;
  model: string;
  base_url: string;
  api_key_configured: boolean;
  api_key: string | null;
}

export interface ConfigIntelligenceResponse {
  enabled: boolean;
  active_provider: string;
  providers: ConfigIntelligenceProviderResponse[];
  max_bytes: number;
  timeout_sec: number;
  min_session_interval_sec: number;
  max_concurrency: number;
  cache_ttl_sec: number;
}

export interface ConfigOmniResponse {
  enabled: boolean;
  dashscope_api_key: string | null;
  dashscope_api_key_configured: boolean;
  microphone_disabled: boolean;
  voice: string | null;
  model: string;
  endpoint: string;
  continuous_listening: boolean;
  store_raw_audio: boolean;
  audit_log_path: string | null;
  vad_enabled: boolean;
  vad_threshold: number;
}

/**
 * Full config response with sanitization for renderer reads
 */
export interface ConfigResponse {
  schema_version: number;
  path: string;
  server: ServerConfig;
  auth: ConfigAuthResponse;
  tmux: TmuxConfig;
  connections: ConnectionConfig[];
  ui: UIConfig;
  intelligence: ConfigIntelligenceResponse;
  logs: LogsConfig;
  omni: ConfigOmniResponse;
}

import { ApiError, type IpcErrorPayload } from "./errors.js"
import { filterErrorLines } from "./log-parser.js"

type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: IpcErrorPayload }

async function ipcInvoke<T>(result: IpcResult<T>): Promise<T> {
  if (result.ok) {
    return result.data
  }
  throw new ApiError(result.error.code, result.error.message)
}

export interface ConnectionConfig {
  name: string
  type: string
  host?: string
  port?: number
  user?: string
  privateKeyPath?: string
  knownHostsPath?: string
}

export function connectionDisplayName(conn: ConnectionConfig): string {
  if (conn.type === "local") {
    return "local"
  }
  return conn.host ?? conn.name
}

type RawConnectionConfig = Omit<Partial<ConnectionConfig>, "name"> & {
  id?: string
  targetName?: string
  name?: string
  connection_type?: string
  private_key_path?: string
  known_hosts_path?: string
}

function normalizeConnectionConfig(conn: RawConnectionConfig): ConnectionConfig {
  const name = conn.targetName ?? conn.name ?? conn.id ?? ""
  return {
    name,
    type: conn.type ?? conn.connection_type ?? "local",
    host: conn.host,
    port: conn.port,
    user: conn.user,
    privateKeyPath: conn.privateKeyPath ?? conn.private_key_path,
    knownHostsPath: conn.knownHostsPath ?? conn.known_hosts_path,
  }
}

function toConfigConnectionPayload(conn: ConnectionConfig): RawConnectionConfig {
  return {
    targetName: conn.name,
    connection_type: conn.type,
    ...(conn.host !== undefined ? { host: conn.host } : {}),
    ...(conn.port !== undefined ? { port: conn.port } : {}),
    ...(conn.user !== undefined ? { user: conn.user } : {}),
    ...(conn.privateKeyPath !== undefined ? { private_key_path: conn.privateKeyPath } : {}),
    ...(conn.knownHostsPath !== undefined ? { known_hosts_path: conn.knownHostsPath } : {}),
  }
}

function normalizeAppConfig(config: RawAppConfig): AppConfig {
  const ui = config.ui ?? {}
  const intelligence = config.intelligence ?? {}
  const omniRaw = config.omni ?? config.voice
  const logs = config.logs

  return {
    schemaVersion: config.schemaVersion ?? config.schema_version ?? 1,
    path: config.path ?? ".",
    server: config.server ?? { bind: "127.0.0.1:7331" },
    auth: {
      token: config.auth?.token ?? "",
      tokenConfigured: config.auth?.tokenConfigured ?? config.auth?.token_configured ?? false,
    },
    tmux: config.tmux ?? { path: "tmux" },
    connections: (config.connections ?? [])
      .map(normalizeConnectionConfig)
      .filter((connection) => connection.name.length > 0),
    ui: {
      theme: ui.theme ?? "dark",
      windowTheme: ui.windowTheme ?? ui.window_theme ?? ui.theme ?? "dark",
      uiScaleStep: ui.uiScaleStep,
      fontSize: ui.fontSize ?? ui.font_size,
      terminalFontSize: ui.terminalFontSize ?? ui.terminal_font_size ?? 14,
      terminalFontWeight: ui.terminalFontWeight ?? ui.terminal_font_weight ?? "normal",
    },
    intelligence: {
      enabled: intelligence.enabled ?? false,
      activeProvider: intelligence.activeProvider ?? intelligence.active_provider,
      providers: (intelligence.providers ?? []).map((provider) => ({
        name: provider.name,
        provider: provider.provider,
        model: provider.model,
        baseURL: provider.baseURL ?? provider.base_url,
        apiKeyConfigured: provider.apiKeyConfigured ?? provider.api_key_configured,
        apiKey: provider.apiKey ?? provider.api_key ?? undefined,
      })),
      maxBytes: intelligence.maxBytes ?? intelligence.max_bytes ?? 20_000,
      timeoutSec: intelligence.timeoutSec ?? intelligence.timeout_sec ?? 8,
      minSessionIntervalSec:
        intelligence.minSessionIntervalSec ?? intelligence.min_session_interval_sec ?? 60,
      maxConcurrency: intelligence.maxConcurrency ?? intelligence.max_concurrency ?? 3,
      cacheTTLSec: intelligence.cacheTTLSec ?? intelligence.cache_ttl_sec ?? 300,
    },
    logs: logs
      ? {
          level: logs.level,
          rotationSizeBytes: logs.rotationSizeBytes ?? logs.rotation_size_bytes,
          retentionDays: logs.retentionDays ?? logs.retention_days,
        }
      : undefined,
    omni: omniRaw
      ? {
          enabled: omniRaw.enabled ?? false,
          dashscopeApiKeyConfigured:
            omniRaw.dashscopeApiKeyConfigured ?? omniRaw.dashscope_api_key_configured,
          dashscopeApiKey: omniRaw.dashscopeApiKey ?? omniRaw.dashscope_api_key ?? undefined,
          microphoneDisabled:
            omniRaw.microphoneDisabled ?? omniRaw.microphone_disabled ?? false,
          voice: omniRaw.voice ?? undefined,
          model: omniRaw.model ?? "qwen3.5-omni-flash-realtime",
          endpoint:
            omniRaw.endpoint ?? "wss://dashscope-intl.aliyuncs.com/api-ws/v1/realtime",
          continuousListening:
            omniRaw.continuousListening ?? omniRaw.continuous_listening ?? true,
          storeRawAudio: omniRaw.storeRawAudio ?? omniRaw.store_raw_audio ?? false,
          auditLogPath: omniRaw.auditLogPath ?? omniRaw.audit_log_path ?? undefined,
          vadEnabled: omniRaw.vadEnabled ?? omniRaw.vad_enabled ?? true,
          vadThreshold: omniRaw.vadThreshold ?? omniRaw.vad_threshold ?? 0.5,
        }
      : undefined,
  }
}

function toConfigPayload(config: AppConfig): RawAppConfig {
  const intelligence = config.intelligence
  const omni = config.omni
  return {
    schema_version: config.schemaVersion,
    path: config.path,
    server: config.server,
    auth: {
      token: config.auth.token,
      token_configured: config.auth.tokenConfigured,
    },
    tmux: config.tmux,
    connections: (config.connections ?? []).map(toConfigConnectionPayload),
    ui: {
      theme: config.ui.theme,
      window_theme: config.ui.windowTheme,
      font_size: config.ui.fontSize ?? 16,
      terminal_font_size: config.ui.terminalFontSize,
      terminal_font_weight: config.ui.terminalFontWeight,
    },
    intelligence: {
      enabled: intelligence.enabled,
      active_provider: intelligence.activeProvider ?? "",
      providers: intelligence.providers.map((provider) => ({
        name: provider.name,
        provider: provider.provider,
        model: provider.model,
        base_url: provider.baseURL ?? "",
        api_key: provider.apiKey ?? "",
      })),
      max_bytes: intelligence.maxBytes,
      timeout_sec: intelligence.timeoutSec,
      min_session_interval_sec: intelligence.minSessionIntervalSec,
      max_concurrency: intelligence.maxConcurrency,
      cache_ttl_sec: intelligence.cacheTTLSec,
    },
    logs: config.logs
      ? {
          level: config.logs.level,
          rotation_size_bytes: config.logs.rotationSizeBytes,
          retention_days: config.logs.retentionDays,
        }
      : undefined,
    omni: omni
      ? {
          enabled: omni.enabled,
          dashscope_api_key: omni.dashscopeApiKey ?? null,
          microphone_disabled: omni.microphoneDisabled,
          voice: omni.voice ?? null,
          model: omni.model,
          endpoint: omni.endpoint,
          continuous_listening: omni.continuousListening,
          store_raw_audio: omni.storeRawAudio,
          audit_log_path: omni.auditLogPath ?? null,
          vad_enabled: omni.vadEnabled,
          vad_threshold: omni.vadThreshold,
        }
      : undefined,
  }
}

type RawIntelligenceProviderConfig = {
  name: string
  provider: string
  model: string
  baseURL?: string
  apiKeyConfigured?: boolean
  apiKey?: string
  base_url?: string
  api_key_configured?: boolean
  api_key?: string | null
}

type RawOmniConfig = {
  enabled?: boolean
  dashscopeApiKeyConfigured?: boolean
  dashscopeApiKey?: string
  microphoneDisabled?: boolean
  voice?: string | null
  model?: string
  endpoint?: string
  continuousListening?: boolean
  storeRawAudio?: boolean
  auditLogPath?: string
  vadEnabled?: boolean
  vadThreshold?: number
  dashscope_api_key_configured?: boolean
  dashscope_api_key?: string | null
  microphone_disabled?: boolean
  continuous_listening?: boolean
  store_raw_audio?: boolean
  audit_log_path?: string | null
  vad_enabled?: boolean
  vad_threshold?: number
}

type RawAppConfig = Partial<Omit<AppConfig, "auth" | "connections" | "ui" | "intelligence" | "logs" | "omni">> & {
  schema_version?: number
  auth?: Partial<AppConfig["auth"]> & { token_configured?: boolean }
  connections?: RawConnectionConfig[]
  ui?: Partial<AppConfig["ui"]> & {
    window_theme?: string
    font_size?: number
    terminal_font_size?: number
    terminal_font_weight?: string
  }
  intelligence?: {
    enabled?: boolean
    activeProvider?: string
    active_provider?: string
    providers?: RawIntelligenceProviderConfig[]
    maxBytes?: number
    max_bytes?: number
    timeoutSec?: number
    timeout_sec?: number
    minSessionIntervalSec?: number
    min_session_interval_sec?: number
    maxConcurrency?: number
    max_concurrency?: number
    cacheTTLSec?: number
    cache_ttl_sec?: number
  }
  logs?: NonNullable<AppConfig["logs"]> & {
    rotation_size_bytes?: number
    retention_days?: number
  }
  omni?: RawOmniConfig
  voice?: RawOmniConfig
}

export interface ConnectionsListResponse {
  data: ConnectionConfig[]
}

export interface SessionInfo {
  ID?: string
  Name?: string
  Attached?: boolean
  id?: string
  name?: string
  attached?: boolean
}

export interface SessionInfoData {
  id?: string
  name?: string
  attached?: boolean
  windowCount?: number
  attentionState?: "none" | "attention" | "explicit"
  attentionCount?: number
  intelligenceApp?: string
  intelligenceStatus?: string
  intelligenceSummary?: string
  intelligenceSource?: string
  intelligenceConfidence?: number
  intelligenceStale?: boolean
  intelligenceUpdatedAt?: string
  intelligenceError?: string
  intelligenceAppCounts?: Record<string, number>
}

export interface SessionsListResponse {
  targetName: string
  mode: string
  adapterPath?: string
  data: SessionInfoData[]
}

export interface OperationResponse {
  targetName: string
  session?: string
  window?: string
  pane?: string
  operation: string
  mode: string
  adapterPath?: string
  status: string
}

export interface HealthResponse {
  status: string
}

export interface IntelligenceProviderConfig {
  name: string
  provider: string
  model: string
  baseURL?: string
  apiKeyConfigured?: boolean
  apiKey?: string
}

export interface IntelligenceConfig {
  enabled: boolean
  activeProvider?: string
  providers: IntelligenceProviderConfig[]
  maxBytes: number
  timeoutSec: number
  minSessionIntervalSec: number
  maxConcurrency: number
  cacheTTLSec: number
}

export interface AppConfig {
  schemaVersion: number
  path: string
  server: {
    bind: string
  }
  auth: {
    token: string
    tokenConfigured?: boolean
  }
  tmux: {
    path: string
  }
  connections: ConnectionConfig[]
  ui: {
    theme: string
    windowTheme: string
    uiScaleStep?: number
    fontSize?: number
    terminalFontSize: number
    terminalFontWeight: string
  }
  intelligence: IntelligenceConfig
  logs?: {
    level: string
    rotationSizeBytes?: number
    retentionDays?: number
  }
  omni?: OmniConfig
}

export interface OmniSkillDef {
  id: string
  name: string
  enabled: boolean
  description: string
  fullPrompt?: string
  sourceFile?: string
  sourceOrder?: number
}

export interface OmniConfig {
  enabled: boolean
  dashscopeApiKeyConfigured?: boolean
  dashscopeApiKey?: string
  microphoneDisabled: boolean
  voice?: string
  skillDefinitions?: OmniSkillDef[]
  model: string
  endpoint: string
  continuousListening: boolean
  storeRawAudio: boolean
  auditLogPath?: string
  vadEnabled: boolean
  vadThreshold: number
}

export interface OmniConversationMessage {
  id: string
  conversationId: string
  role: string
  kind: string
  text: string
  eventJson?: string
  targetName?: string
  sessionName?: string
  windowName?: string
  paneIndex?: number
  createdAt: string
}

export interface OmniHistoryListResponse {
  data: OmniConversationMessage[]
}

export interface ErrorLogsResponse {
  enabled: boolean
  path?: string | null
  lines: string[]
  truncated: boolean
  maxLines: number
}

export interface SkillsListResponse {
  data: OmniSkillDef[]
}

export interface Project {
  id: string
  name: string
  path: string
  description: string
  createdAt: string
  updatedAt: string
  sessionName: string
  status: string
  workdir: string
  layoutJson: string
  detailsJson: string
  progressJson: string
  aiHtml: string
  aiStatus: string
  aiError: string
  lastSyncedAt: string | null
  schemaVersion: number
}

export interface ProjectListResponse {
  data: Project[]
}

export interface NewProject {
  name: string
  path?: string
  description?: string
  sessionName?: string
  workdir?: string
  layoutJson?: string
  detailsJson?: string
  progressJson?: string
}

export interface UpdateProject {
  name?: string
  path?: string
  description?: string
  sessionName?: string
  workdir?: string
  layoutJson?: string
  detailsJson?: string
  progressJson?: string
}

export interface ProjectActionResponse {
  project: Project
  operation: string
}

export interface AiUsageEvent {
  id: string
  projectId?: string | null
  provider: string
  model: string
  targetName: string
  sessionName: string
  status: string
  durationMs: number
  promptTokens?: number | null
  completionTokens?: number | null
  totalTokens?: number | null
  estimatedCost?: number | null
  errorMessage?: string | null
  windowNumber?: number | null
  responseJson?: string | null
  createdAt: string
}

export interface AiUsageSummary {
  totalEvents: number
  totalSuccess: number
  totalError: number
  totalDurationMs: number
  totalPromptTokens: number
  totalCompletionTokens: number
  totalTokens: number
  totalEstimatedCost: number
}

export interface AiStatsResponse {
  data: AiUsageEvent[]
  summary: AiUsageSummary
}

export interface AiStatsCleanupResponse {
  deleted: number
}

export async function fetchHealth(): Promise<HealthResponse> {
  const result = (await window.emux?.config.get()) as IpcResult<HealthResponse> | undefined
  if (!result) {
    return { status: "ok" }
  }
  return ipcInvoke(result)
}

export async function listSkills(): Promise<OmniSkillDef[]> {
  const result = (await window.emux?.skills.list()) as IpcResult<SkillsListResponse> | undefined
  if (!result) {
    return []
  }
  const data = await ipcInvoke(result)
  return data.data ?? []
}

export async function getSkill(id: string): Promise<OmniSkillDef> {
  const result = (await window.emux?.skills.get(id)) as IpcResult<OmniSkillDef> | undefined
  if (!result) {
    throw new ApiError("not_found", "Skill not found")
  }
  return ipcInvoke(result)
}

export async function createSkill(skill: OmniSkillDef): Promise<OmniSkillDef> {
  const result = (await window.emux?.skills.create(
    skill.id,
    skill.name,
    skill.enabled,
    skill.description,
    skill.fullPrompt ?? skill.description,
    (skill as { script?: string }).script,
  )) as IpcResult<OmniSkillDef> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Skills not available")
  }
  return ipcInvoke(result)
}

export async function updateSkill(id: string, skill: OmniSkillDef): Promise<OmniSkillDef> {
  const result = (await window.emux?.skills.update(
    id,
    skill.name,
    skill.enabled,
    skill.description,
    skill.fullPrompt ?? skill.description,
    (skill as { script?: string }).script,
  )) as IpcResult<OmniSkillDef> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Skills not available")
  }
  return ipcInvoke(result)
}

export async function deleteSkill(id: string): Promise<void> {
  const result = (await window.emux?.skills.delete(id)) as IpcResult<void> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Skills not available")
  }
  await ipcInvoke(result)
}

export async function listConnections(): Promise<ConnectionConfig[]> {
  const result = (await window.emux?.connections.list()) as IpcResult<ConnectionsListResponse> | undefined
  if (!result) {
    return []
  }
  const data = await ipcInvoke(result)
  return (data.data ?? [])
    .map(normalizeConnectionConfig)
    .filter((connection) => connection.name.length > 0)
}

export async function createConnection(
  data: ConnectionConfig,
): Promise<ConnectionConfig> {
  const result = (await window.emux?.connections.create(data)) as IpcResult<RawConnectionConfig> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Connections not available")
  }
  const raw = await ipcInvoke(result)
  return normalizeConnectionConfig(raw)
}

export async function getConnection(name: string): Promise<ConnectionConfig> {
  const result = (await window.emux?.connections.get(name)) as IpcResult<RawConnectionConfig> | undefined
  if (!result) {
    throw new ApiError("not_found", "Connection not found")
  }
  const raw = await ipcInvoke(result)
  return normalizeConnectionConfig(raw)
}

export async function updateConnection(
  name: string,
  data: ConnectionConfig,
): Promise<ConnectionConfig> {
  const result = (await window.emux?.connections.update(data)) as IpcResult<RawConnectionConfig> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Connections not available")
  }
  const raw = await ipcInvoke(result)
  return normalizeConnectionConfig(raw)
}

export async function deleteConnection(name: string): Promise<void> {
  const result = (await window.emux?.connections.delete(name)) as IpcResult<void> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Connections not available")
  }
  await ipcInvoke(result)
}

export interface WindowInfo {
  ID: string
  Name: string
  Index: number
  Active: boolean
  PaneCount: number
  ActivePaneID: string
  ActivePaneTitle: string
  AttentionState?: "none" | "attention" | "explicit"
  AttentionCount?: number
  IntelligenceApp?: string
  IntelligenceStatus?: string
  IntelligenceSummary?: string
  IntelligenceSource?: string
  IntelligenceConfidence?: number
  IntelligenceStale?: boolean
  IntelligenceUpdatedAt?: string
  IntelligenceError?: string
  IntelligenceAppCounts?: Record<string, number>
}

type RawWindowInfo = Partial<WindowInfo> & {
  id?: string
  name?: string
  index?: number
  active?: boolean
  paneCount?: number
  activePaneId?: string
  activePaneTitle?: string
  attentionState?: "none" | "attention" | "explicit"
  attentionCount?: number
  intelligenceApp?: string
  intelligenceStatus?: string
  intelligenceSummary?: string
  intelligenceSource?: string
  intelligenceConfidence?: number
  intelligenceStale?: boolean
  intelligenceUpdatedAt?: string
  intelligenceError?: string
  intelligenceAppCounts?: Record<string, number>
}

export interface WindowsListResponse {
  targetName: string
  session: string
  mode: string
  adapterPath?: string
  data: WindowInfo[]
}

export interface PaneInfo {
  ID: string
  Title: string
  Index: number
  Active: boolean
  Width: number
  Height: number
  Left: number
  Top: number
  AttentionState?: "none" | "attention" | "explicit"
  IntelligenceApp?: string
  IntelligenceStatus?: string
  IntelligenceSummary?: string
  IntelligenceSource?: string
  IntelligenceConfidence?: number
  IntelligenceStale?: boolean
  IntelligenceUpdatedAt?: string
  IntelligenceError?: string
}

type RawPaneInfo = Partial<PaneInfo> & {
  id?: string
  title?: string
  index?: number
  active?: boolean
  width?: number
  height?: number
  left?: number
  top?: number
  attentionState?: "none" | "attention" | "explicit"
  intelligenceApp?: string
  intelligenceStatus?: string
  intelligenceSummary?: string
  intelligenceSource?: string
  intelligenceConfidence?: number
  intelligenceStale?: boolean
  intelligenceUpdatedAt?: string
  intelligenceError?: string
}

export interface PanesListResponse {
  targetName: string
  session: string
  window: string
  mode: string
  adapterPath?: string
  data: PaneInfo[]
}

function normalizeWindowInfo(window: RawWindowInfo): WindowInfo {
  return {
    ID: window.ID ?? window.id ?? "",
    Name: window.Name ?? window.name ?? "",
    Index: window.Index ?? window.index ?? 0,
    Active: window.Active ?? window.active ?? false,
    PaneCount: window.PaneCount ?? window.paneCount ?? 0,
    ActivePaneID: window.ActivePaneID ?? window.activePaneId ?? "",
    ActivePaneTitle: window.ActivePaneTitle ?? window.activePaneTitle ?? "",
    AttentionState: window.AttentionState ?? window.attentionState,
    AttentionCount: window.AttentionCount ?? window.attentionCount,
    IntelligenceApp: window.IntelligenceApp ?? window.intelligenceApp,
    IntelligenceStatus: window.IntelligenceStatus ?? window.intelligenceStatus,
    IntelligenceSummary: window.IntelligenceSummary ?? window.intelligenceSummary,
    IntelligenceSource: window.IntelligenceSource ?? window.intelligenceSource,
    IntelligenceConfidence: window.IntelligenceConfidence ?? window.intelligenceConfidence,
    IntelligenceStale: window.IntelligenceStale ?? window.intelligenceStale,
    IntelligenceUpdatedAt: window.IntelligenceUpdatedAt ?? window.intelligenceUpdatedAt,
    IntelligenceError: window.IntelligenceError ?? window.intelligenceError,
    IntelligenceAppCounts: window.IntelligenceAppCounts ?? window.intelligenceAppCounts,
  }
}

function normalizePaneInfo(pane: RawPaneInfo): PaneInfo {
  return {
    ID: pane.ID ?? pane.id ?? "",
    Title: pane.Title ?? pane.title ?? "",
    Index: pane.Index ?? pane.index ?? 0,
    Active: pane.Active ?? pane.active ?? false,
    Width: pane.Width ?? pane.width ?? 0,
    Height: pane.Height ?? pane.height ?? 0,
    Left: pane.Left ?? pane.left ?? 0,
    Top: pane.Top ?? pane.top ?? 0,
    AttentionState: pane.AttentionState ?? pane.attentionState,
    IntelligenceApp: pane.IntelligenceApp ?? pane.intelligenceApp,
    IntelligenceStatus: pane.IntelligenceStatus ?? pane.intelligenceStatus,
    IntelligenceSummary: pane.IntelligenceSummary ?? pane.intelligenceSummary,
    IntelligenceSource: pane.IntelligenceSource ?? pane.intelligenceSource,
    IntelligenceConfidence: pane.IntelligenceConfidence ?? pane.intelligenceConfidence,
    IntelligenceStale: pane.IntelligenceStale ?? pane.intelligenceStale,
    IntelligenceUpdatedAt: pane.IntelligenceUpdatedAt ?? pane.intelligenceUpdatedAt,
    IntelligenceError: pane.IntelligenceError ?? pane.intelligenceError,
  }
}

type WindowsListRawResponse = Omit<WindowsListResponse, "data"> & { data?: RawWindowInfo[] }

export async function listWindows(
  targetName: string,
  sessionName: string,
): Promise<WindowsListResponse> {
  const result = (await window.emux?.windows.list(targetName, sessionName)) as IpcResult<WindowsListRawResponse> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Windows not available")
  }
  const response = await ipcInvoke(result)
  return {
    ...response,
    data: (response.data ?? []).map(normalizeWindowInfo),
  }
}

type PanesListRawResponse = Omit<PanesListResponse, "data"> & { data?: RawPaneInfo[] }

export async function listPanes(
  targetName: string,
  sessionName: string,
  windowId: string,
): Promise<PanesListResponse> {
  const result = (await window.emux?.panes.list(targetName, sessionName, windowId)) as IpcResult<PanesListRawResponse> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Panes not available")
  }
  const response = await ipcInvoke(result)
  return {
    ...response,
    data: (response.data ?? []).map(normalizePaneInfo),
  }
}

type NormalizedSession = {
  id: string
  name: string
  attached: boolean
  windowCount: number
  attentionState?: "none" | "attention" | "explicit"
  attentionCount?: number
  intelligenceApp?: string
  intelligenceStatus?: string
  intelligenceSummary?: string
  intelligenceSource?: string
  intelligenceConfidence?: number
  intelligenceStale?: boolean
  intelligenceUpdatedAt?: string
  intelligenceError?: string
  intelligenceAppCounts?: Record<string, number>
}

type RawSessionItem = {
  ID?: string
  Name?: string
  Attached?: boolean
  WindowCount?: number
  windowCount?: number
  id?: string
  name?: string
  attached?: boolean
  AttentionState?: "none" | "attention" | "explicit"
  attentionState?: "none" | "attention" | "explicit"
  AttentionCount?: number
  attentionCount?: number
  IntelligenceApp?: string
  intelligenceApp?: string
  IntelligenceStatus?: string
  intelligenceStatus?: string
  IntelligenceSummary?: string
  intelligenceSummary?: string
  IntelligenceSource?: string
  intelligenceSource?: string
  IntelligenceConfidence?: number
  intelligenceConfidence?: number
  IntelligenceStale?: boolean
  intelligenceStale?: boolean
  IntelligenceUpdatedAt?: string
  intelligenceUpdatedAt?: string
  IntelligenceError?: string
  intelligenceError?: string
  IntelligenceAppCounts?: Record<string, number>
  intelligenceAppCounts?: Record<string, number>
}

type SessionsListRawResponse = {
  targetName: string
  mode: string
  adapterPath?: string
  data: RawSessionItem[]
}

export async function listSessions(targetName: string): Promise<SessionsListResponse> {
  const result = (await window.emux?.sessions.list(targetName)) as IpcResult<SessionsListRawResponse> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Sessions not available")
  }
  const response = await ipcInvoke(result)
  return {
    ...response,
    data: (response.data ?? [])
      .map((s): NormalizedSession => {
        if (typeof s === "string") {
          return { id: "", name: s, attached: false, windowCount: 0 }
        }
        return {
          id: s.id ?? s.ID ?? "",
          name: s.name ?? s.Name ?? "",
          attached: s.attached ?? s.Attached ?? false,
          windowCount: s.windowCount ?? s.WindowCount ?? 0,
          attentionState: s.attentionState ?? s.AttentionState,
          attentionCount: s.attentionCount ?? s.AttentionCount,
          intelligenceApp: s.intelligenceApp ?? s.IntelligenceApp,
          intelligenceStatus: s.intelligenceStatus ?? s.IntelligenceStatus,
          intelligenceSummary: s.intelligenceSummary ?? s.IntelligenceSummary,
          intelligenceSource: s.intelligenceSource ?? s.IntelligenceSource,
          intelligenceConfidence: s.intelligenceConfidence ?? s.IntelligenceConfidence,
          intelligenceStale: s.intelligenceStale ?? s.IntelligenceStale,
          intelligenceUpdatedAt: s.intelligenceUpdatedAt ?? s.IntelligenceUpdatedAt,
          intelligenceError: s.intelligenceError ?? s.IntelligenceError,
          intelligenceAppCounts: s.intelligenceAppCounts ?? s.IntelligenceAppCounts,
        }
      })
      .filter((s) => s.name.length > 0),
  }
}

export async function createSession(targetName: string, name: string): Promise<OperationResponse> {
  const result = (await window.emux?.sessions.create(targetName, name)) as IpcResult<OperationResponse> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Sessions not available")
  }
  return ipcInvoke(result)
}

export async function killSession(targetName: string, session: string): Promise<OperationResponse> {
  const result = (await window.emux?.sessions.delete(targetName, session)) as IpcResult<OperationResponse> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Sessions not available")
  }
  return ipcInvoke(result)
}

export async function renameSession(
  targetName: string,
  session: string,
  newName: string,
): Promise<OperationResponse> {
  const result = (await window.emux?.sessions.rename(targetName, session, newName)) as IpcResult<OperationResponse> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Sessions not available")
  }
  return ipcInvoke(result)
}

export async function createWindow(
  targetName: string,
  session: string,
  name?: string,
): Promise<OperationResponse> {
  const result = (await window.emux?.windows.create(targetName, session, name)) as IpcResult<OperationResponse> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Windows not available")
  }
  return ipcInvoke(result)
}

export async function killWindow(
  targetName: string,
  session: string,
  windowId: string,
): Promise<OperationResponse> {
  const result = (await window.emux?.windows.delete(targetName, session, windowId)) as IpcResult<OperationResponse> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Windows not available")
  }
  return ipcInvoke(result)
}

export async function splitPane(
  targetName: string,
  session: string,
  windowId: string,
  pane: string,
  horizontal: boolean,
): Promise<OperationResponse> {
  const direction = horizontal ? "horizontal" : "vertical"
  const result = (await window.emux?.panes.split(targetName, session, windowId, pane, direction)) as IpcResult<OperationResponse> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Panes not available")
  }
  return ipcInvoke(result)
}

export async function killPane(
  targetName: string,
  session: string,
  windowId: string,
  pane: string,
): Promise<OperationResponse> {
  const result = (await window.emux?.panes.delete(targetName, session, windowId, pane)) as IpcResult<OperationResponse> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Panes not available")
  }
  return ipcInvoke(result)
}

export async function sendKeysToPane(
  targetName: string,
  session: string,
  windowId: string,
  pane: string,
  keys: string[],
): Promise<void> {
  const result = (await window.emux?.panes.sendKeys(targetName, session, windowId, pane, keys)) as IpcResult<void> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Panes not available")
  }
  return ipcInvoke(result)
}

export async function capturePane(
  targetName: string,
  session: string,
  windowId: string,
  pane: string,
  maxBytes?: number,
): Promise<{ output: string }> {
  const result = (await window.emux?.panes.capture(targetName, session, windowId, pane, maxBytes)) as IpcResult<{ output: string }> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Panes not available")
  }
  return ipcInvoke(result)
}

export async function clearPane(
  targetName: string,
  session: string,
  windowId: string,
  pane: string,
): Promise<void> {
  const result = (await window.emux?.panes.clear(targetName, session, windowId, pane)) as IpcResult<void> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Panes not available")
  }
  return ipcInvoke(result)
}

export async function renameWindow(
  targetName: string,
  session: string,
  windowId: string,
  newName: string,
): Promise<void> {
  const result = (await window.emux?.windows.rename(targetName, session, windowId, newName)) as IpcResult<void> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Windows not available")
  }
  return ipcInvoke(result)
}

export interface ConnectionHealth {
  name: string
  status: "online" | "offline"
  checkedAt: string
  errorCode?: string
  message?: string
}

export interface ConnectionHealthListResponse {
  data: ConnectionHealth[]
}

type RawConnectionHealth = Partial<ConnectionHealth> & {
  targetName?: string
  alive?: boolean
  error?: string
}

function normalizeConnectionHealth(health: RawConnectionHealth): ConnectionHealth {
  return {
    name: health.name ?? health.targetName ?? "",
    status: health.status ?? (health.alive ? "online" : "offline"),
    checkedAt: health.checkedAt ?? new Date().toISOString(),
    errorCode: health.errorCode,
    message: health.message ?? health.error,
  }
}

export async function listConnectionHealth(): Promise<ConnectionHealth[]> {
  const result = (await window.emux?.connections.listHealth()) as
    | IpcResult<ConnectionHealthListResponse | RawConnectionHealth[]>
    | undefined
  if (!result) {
    return []
  }
  const data = await ipcInvoke(result)
  const healthItems = Array.isArray(data) ? data : data.data ?? []
  return healthItems.map(normalizeConnectionHealth)
}

export async function getConnectionHealth(name: string): Promise<ConnectionHealth> {
  const result = (await window.emux?.connections.health(name)) as
    | IpcResult<RawConnectionHealth>
    | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Connection health not available")
  }
  return normalizeConnectionHealth(await ipcInvoke(result))
}

function defaultAppConfig(): AppConfig {
  return normalizeAppConfig({})
}

export async function getConfig(): Promise<AppConfig> {
  const result = (await window.emux?.config.get()) as IpcResult<RawAppConfig> | undefined
  if (!result) {
    // Non-Electron environment (e.g. `make dev` Vite dev server): return
    // sensible defaults so the UI renders normally without IPC.
    return defaultAppConfig()
  }
  const raw = await ipcInvoke(result)
  return normalizeAppConfig(raw)
}

export async function updateConfig(data: AppConfig): Promise<AppConfig> {
  const result = (await window.emux?.config.update(toConfigPayload(data))) as IpcResult<RawAppConfig> | undefined
  if (!result) {
    // Non-Electron environment: pretend the update succeeded and return the
    // data unchanged so callers (e.g. theme toggle) don't error out.
    return data
  }
  const raw = await ipcInvoke(result)
  return normalizeAppConfig(raw)
}

export interface SessionIntelligence {
  app: string
  status: string
  summary: string
  source: string
  confidence: number
  stale: boolean
  updatedAt: string
  error?: string
}

export interface AnalyzeSessionResponse {
  targetName: string
  session: string
  status: string
  updated: number
  skipped: number
  errors: number
  intelligence?: SessionIntelligence & { appCounts?: Record<string, number> }
}

export async function analyzeSession(
  targetName: string,
  session: string,
): Promise<AnalyzeSessionResponse> {
  const result = (await window.emux?.sessions.analyze(targetName, session)) as IpcResult<OperationResponse> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Sessions not available")
  }
  const op = await ipcInvoke(result)
  return {
    targetName: op.targetName,
    session: op.session ?? "",
    status: op.status,
    updated: 0,
    skipped: 0,
    errors: 0,
  }
}

export async function fetchErrorLogs(): Promise<ErrorLogsResponse> {
  const result = (await window.emux?.logs.errors.get()) as IpcResult<ErrorLogsResponse> | undefined
  if (!result) {
    return {
      enabled: false,
      path: null,
      lines: [],
      truncated: false,
      maxLines: 1000,
    }
  }
  const data = await ipcInvoke(result)
  const rawLines = data.lines ?? []
  const filteredLines = filterErrorLines(rawLines)
  return {
    enabled: data.enabled ?? false,
    path: data.path ?? null,
    lines: filteredLines,
    truncated: data.truncated ?? false,
    maxLines: data.maxLines ?? 1000,
  }
}

export async function clearErrorLogs(): Promise<void> {
  const result = (await window.emux?.logs.errors.clear()) as IpcResult<void> | undefined
  if (!result) {
    return
  }
  await ipcInvoke(result)
}

export async function listProjects(): Promise<Project[]> {
  const result = (await window.emux?.projects.list()) as IpcResult<ProjectListResponse> | undefined
  if (!result) {
    return []
  }
  const data = await ipcInvoke(result)
  return data.data ?? []
}

export async function createProject(data: NewProject): Promise<Project> {
  const result = (await window.emux?.projects.create(data.name, data.path ?? ".", data.description)) as IpcResult<Project> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Projects not available")
  }
  return ipcInvoke(result)
}

export async function getProject(id: string): Promise<Project> {
  const result = (await window.emux?.projects.get(id)) as IpcResult<Project> | undefined
  if (!result) {
    throw new ApiError("not_found", "Project not found")
  }
  return ipcInvoke(result)
}

export async function updateProject(id: string, data: UpdateProject): Promise<Project> {
  const result = (await window.emux?.projects.update(id, data.name, data.path, data.description)) as IpcResult<Project> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Projects not available")
  }
  return ipcInvoke(result)
}

export async function deleteProject(id: string, killSession = false): Promise<void> {
  const result = (await window.emux?.projects.delete(id)) as IpcResult<void> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Projects not available")
  }
  await ipcInvoke(result)
}

export async function launchProject(id: string): Promise<ProjectActionResponse> {
  const result = (await window.emux?.projects.launch(id)) as IpcResult<OperationResponse> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Projects not available")
  }
  const op = await ipcInvoke(result)
  const projectResult = (await window.emux?.projects.get(id)) as IpcResult<Project> | undefined
  if (!projectResult || !projectResult.ok) {
    throw new ApiError("internal_error", "Failed to get launched project")
  }
  return {
    project: projectResult.data,
    operation: op.operation,
  }
}

export async function syncProjectFromTmux(id: string): Promise<ProjectActionResponse> {
  const result = (await window.emux?.projects.syncFromTmux(id)) as IpcResult<OperationResponse> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Projects not available")
  }
  const op = await ipcInvoke(result)
  const projectResult = (await window.emux?.projects.get(id)) as IpcResult<Project> | undefined
  if (!projectResult || !projectResult.ok) {
    throw new ApiError("internal_error", "Failed to get synced project")
  }
  return {
    project: projectResult.data,
    operation: op.operation,
  }
}

export async function generateProjectAiHtml(id: string): Promise<Project> {
  const result = (await window.emux?.projects.generateAiHtml(id)) as IpcResult<OperationResponse> | undefined
  if (!result) {
    throw new ApiError("not_implemented", "Projects not available")
  }
  await ipcInvoke(result)
  const projectResult = (await window.emux?.projects.get(id)) as IpcResult<Project> | undefined
  if (!projectResult || !projectResult.ok) {
    throw new ApiError("internal_error", "Failed to get project after AI HTML generation")
  }
  return projectResult.data
}

export interface AiStatsQuery {
  limit?: number
  projectId?: string
  status?: string
}

export async function listAiStats(query: AiStatsQuery = {}): Promise<AiStatsResponse> {
  const result = (await window.emux?.logs.ai.stats(query.limit, query.status)) as IpcResult<AiStatsResponse> | undefined
  if (!result) {
    return {
      data: [],
      summary: {
        totalEvents: 0,
        totalSuccess: 0,
        totalError: 0,
        totalDurationMs: 0,
        totalPromptTokens: 0,
        totalCompletionTokens: 0,
        totalTokens: 0,
        totalEstimatedCost: 0,
      },
    }
  }
  return ipcInvoke(result)
}

export async function cleanupAiStats(
  query: Pick<AiStatsQuery, "projectId"> = {},
): Promise<AiStatsCleanupResponse> {
  const result = (await window.emux?.logs.ai.statsCleanup()) as IpcResult<AiStatsCleanupResponse> | undefined
  if (!result) {
    return { deleted: 0 }
  }
  return ipcInvoke(result)
}

export interface OmniHistoryQuery {
  conversationId: string
  limit?: number
  before?: string
}

export async function getOmniHistory(query: OmniHistoryQuery): Promise<OmniConversationMessage[]> {
  const result = (await window.emux?.voice.history(query.conversationId, query.limit)) as IpcResult<OmniHistoryListResponse> | undefined
  if (!result) {
    return []
  }
  const data = await ipcInvoke(result)
  return data.data ?? []
}

export async function clearOmniHistory(): Promise<void> {
  const result = (await window.emux?.voice.historyClear()) as IpcResult<{ data: unknown[] }> | undefined
  if (!result) {
    return
  }
  await ipcInvoke(result)
}

export interface AiLogEntry {
  id: string
  conversationId: string
  eventKind: string
  model: string
  status: string
  promptText?: string | null
  toolName?: string | null
  toolCallId?: string | null
  toolArgumentsJson?: string | null
  toolResultJson?: string | null
  metricsJson?: string | null
  durationMs: number | null
  rawEventJson?: string | null
  errorMessage?: string | null
  createdAt: string
}

export interface AiLogListResponse {
  data: AiLogEntry[]
  nextCursor: string | null
}

export interface AiLogsQuery {
  limit?: number
  before?: string
}

export async function listAiLogs(query: AiLogsQuery = {}): Promise<AiLogListResponse> {
  const result = (await window.emux?.logs.ai.get(query.limit, query.before)) as IpcResult<AiLogListResponse> | undefined
  if (!result) {
    return {
      data: [],
      nextCursor: null,
    }
  }
  return ipcInvoke(result)
}

export async function clearAiLogs(): Promise<void> {
  const result = (await window.emux?.logs.ai.clear()) as IpcResult<void> | undefined
  if (!result) {
    return
  }
  await ipcInvoke(result)
}

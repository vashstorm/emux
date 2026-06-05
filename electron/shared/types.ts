/**
 * IPC Type Definitions
 * Shared between the Electron main process and renderer API client.
 */

export interface ConnectionConfig {
  id?: string;
  targetName: string;
  type: "local" | string;
  host?: string;
  port?: number;
  user?: string;
  privateKeyPath?: string;
  knownHostsPath?: string;
}

export interface ConnectionHealth {
  targetName: string;
  alive: boolean;
  error?: string;
}

export interface SessionInfoData {
  id?: string;
  name?: string;
  attached?: boolean;
  windowCount?: number;
  attentionState?: "none" | "attention" | "explicit";
  attentionCount?: number;
  intelligenceApp?: string;
  intelligenceStatus?: string;
  intelligenceSummary?: string;
  intelligenceSource?: string;
  intelligenceConfidence?: number;
  intelligenceStale?: boolean;
  intelligenceUpdatedAt?: string;
  intelligenceError?: string;
  intelligenceAppCounts?: Record<string, number>;
}

export interface WindowInfo {
  ID: string;
  Name: string;
  Index: number;
  Active: boolean;
  PaneCount: number;
  ActivePaneID: string;
  ActivePaneTitle: string;
  AttentionState?: "none" | "attention" | "explicit";
  AttentionCount?: number;
  IntelligenceApp?: string;
  IntelligenceStatus?: string;
  IntelligenceSummary?: string;
  IntelligenceSource?: string;
  IntelligenceConfidence?: number;
  IntelligenceStale?: boolean;
  IntelligenceUpdatedAt?: string;
  IntelligenceError?: string;
  IntelligenceAppCounts?: Record<string, number>;
}

export interface PaneInfo {
  ID: string;
  Title: string;
  Index: number;
  Active: boolean;
  Width: number;
  Height: number;
  Left: number;
  Top: number;
  AttentionState?: "none" | "attention" | "explicit";
  IntelligenceApp?: string;
  IntelligenceStatus?: string;
  IntelligenceSummary?: string;
  IntelligenceSource?: string;
  IntelligenceConfidence?: number;
  IntelligenceStale?: boolean;
  IntelligenceUpdatedAt?: string;
  IntelligenceError?: string;
}

export interface IntelligenceProviderConfig {
  name: string;
  provider: string;
  model: string;
  baseURL?: string;
  apiKeyConfigured?: boolean;
  apiKey?: string;
}

export interface IntelligenceConfig {
  enabled: boolean;
  activeProvider?: string;
  providers: IntelligenceProviderConfig[];
  maxBytes: number;
  timeoutSec: number;
  minSessionIntervalSec: number;
  maxConcurrency: number;
  cacheTTLSec: number;
}

export interface OmniConfig {
  enabled: boolean;
  provider: string;
  model: string;
  apiKeyConfigured?: boolean;
  apiKey?: string;
  baseURL?: string;
}

export interface ServerConfig {
  bind: string;
}

export interface AuthConfig {
  token: string;
  tokenConfigured?: boolean;
}

export interface TmuxConfig {
  path: string;
}

export interface UIConfig {
  theme: string;
  windowTheme: string;
  uiScaleStep: number;
  terminalFontSize: number;
  terminalFontWeight: string;
}

export interface AppConfig {
  schemaVersion: number;
  path: string;
  server: ServerConfig;
  auth: AuthConfig;
  tmux: TmuxConfig;
  connections: ConnectionConfig[];
  ui: UIConfig;
  intelligence?: IntelligenceConfig;
  omni?: OmniConfig;
}

export interface Project {
  id: string;
  name: string;
  path: string;
  description?: string;
  sessionName: string;
  status: string;
  workdir: string;
  layoutJson: string;
  detailsJson: string;
  progressJson: string;
  aiHtml: string;
  aiStatus: string;
  aiError: string;
  lastSyncedAt: string | null;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface Skill {
  id: string;
  name: string;
  enabled: boolean;
  description: string;
  fullPrompt?: string;
  sourceFile?: string;
  sourceOrder?: number;
  script?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiUsageEvent {
  id: string;
  projectId?: string;
  provider: string;
  model: string;
  targetName: string;
  sessionName: string;
  status: "success" | "error";
  durationMs: number;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  estimatedCost?: number;
  errorMessage?: string;
  windowNumber?: number;
  responseJson?: string;
  createdAt: string;
}

export interface AiLogEntry {
  id: string;
  conversationId: string;
  eventKind: string;
  model: string;
  status: string;
  promptText?: string;
  toolName?: string;
  toolCallId?: string;
  toolArgumentsJson?: string;
  toolResultJson?: string;
  metricsJson?: string;
  durationMs?: number;
  rawEventJson?: string;
  errorMessage?: string;
  createdAt: string;
}

export interface OmniConversationMessage {
  id: string;
  conversationId: string;
  role: "user" | "assistant" | "system";
  kind: "transcript" | "command" | "result" | "error";
  text: string;
  eventJson?: string;
  targetName?: string;
  sessionName?: string;
  windowName?: string;
  paneIndex?: number;
  createdAt: string;
}

export interface ErrorLogLines {
  enabled: boolean;
  path: string | null;
  maxLines: number;
  lines: string[];
  truncated: boolean;
}

export interface OperationResponse {
  targetName: string;
  session?: string;
  window?: string;
  pane?: string;
  operation: string;
  mode: string;
  adapterPath?: string;
  status: string;
}

export interface SessionsListResponse {
  targetName: string;
  mode: string;
  adapterPath?: string;
  data: SessionInfoData[];
}

export interface WindowsListResponse {
  targetName: string;
  session: string;
  mode: string;
  data: WindowInfo[];
}

export interface PanesListResponse {
  targetName: string;
  session: string;
  window: string;
  data: PaneInfo[];
}

export interface ConnectionsListResponse {
  data: ConnectionConfig[];
}

export interface ProjectsListResponse {
  data: Project[];
}

export interface SkillsListResponse {
  data: Skill[];
}

export interface AiStatsResponse {
  data: AiUsageEvent[];
  summary: {
    totalEvents: number;
    totalSuccess: number;
    totalError: number;
    totalTokens: number;
    estimatedCost: number;
  };
}

export interface AiLogsResponse {
  data: AiLogEntry[];
  nextCursor: string | null;
}

export interface VoiceHistoryResponse {
  data: OmniConversationMessage[];
}

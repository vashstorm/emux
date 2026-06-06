/**
 * IPC Channel Contracts
 * Closed union of named IPC channels - each channel has explicit input/output types
 * No generic invoke() - every channel is explicitly typed
 */

import type {
  AppConfig,
  ConnectionConfig,
  ConnectionHealth,
  SessionInfoData,
  WindowInfo,
  PaneInfo,
  Project,
  Skill,
  AiUsageEvent,
  AiLogEntry,
  AiStatsResponse,
  AiLogsResponse,
  OmniConversationMessage,
  ErrorLogLines,
  OperationResponse,
  SessionsListResponse,
  WindowsListResponse,
  PanesListResponse,
  ConnectionsListResponse,
  ProjectsListResponse,
  SkillsListResponse,
  VoiceHistoryResponse,
} from "./types.js";
import type { IpcErrorPayload } from "./errors.js";

/**
 * IPC Channel Names - closed union
 * Each channel represents a specific operation domain
 */
export type IpcChannel =
  | "config:get"
  | "config:update"
  | "connections:list"
  | "connections:create"
  | "connections:get"
  | "connections:update"
  | "connections:delete"
  | "connections:health"
  | "connections:listHealth"
  | "sessions:list"
  | "sessions:create"
  | "sessions:delete"
  | "sessions:rename"
  | "sessions:analyze"
  | "windows:list"
  | "windows:create"
  | "windows:delete"
  | "windows:rename"
  | "panes:list"
  | "panes:split"
  | "panes:delete"
  | "panes:sendKeys"
  | "panes:capture"
  | "panes:clear"
  | "panes:delete"
  | "projects:list"
  | "projects:create"
  | "projects:get"
  | "projects:update"
  | "projects:delete"
  | "projects:launch"
  | "projects:syncFromTmux"
  | "projects:generateAiHtml"
  | "skills:list"
  | "skills:create"
  | "skills:get"
  | "skills:update"
  | "skills:delete"
  | "logs:errors:get"
  | "logs:errors:clear"
  | "logs:ai:get"
  | "logs:ai:clear"
  | "logs:ai:stats"
  | "logs:ai:statsCleanup"
  | "voice:start"
  | "voice:stop"
  | "voice:sendAudio"
  | "voice:sendText"
  | "voice:sendMessage"
  | "voice:openMicrophoneSettings"
  | "voice:requestMicrophoneAccess"
  | "voice:history"
  | "voice:history:clear"
  | "app:ready"
  | "app:quit"
  | "app:getVersion"
  | "terminal:attach"
  | "terminal:input"
  | "terminal:resize"
  | "terminal:close";

/**
 * Terminal WebSocket Message Types
 * Client -> Main
 */
export type TerminalClientMessage =
  | { type: "input"; data: string }
  | { type: "resize"; cols: number; rows: number }
  | { type: "close" };

/**
 * Terminal WebSocket Message Types
 * Main -> Client
 */
export type TerminalServerMessage =
  | { type: "output"; data: string }
  | { type: "status"; status: string }
  | { type: "error"; error: IpcErrorPayload }
  | { type: "close" };

/**
 * IPC Result wrapper type
 * All IPC handlers return this type for consistent success/error handling
 */
export type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: IpcErrorPayload };

export function ipcResultOk<T>(data: T): IpcResult<T> {
  return { ok: true, data };
}

export function ipcResultErr<T>(error: IpcErrorPayload): IpcResult<T> {
  return { ok: false, error };
}

/**
 * Channel Payloads - Input types for each channel
 */

export type ConfigGetPayload = void;
export type ConfigUpdatePayload = Partial<AppConfig>;

export type ConnectionsListPayload = void;
export type ConnectionsCreatePayload = ConnectionConfig;
export type ConnectionsGetPayload = { name: string };
export type ConnectionsUpdatePayload = ConnectionConfig;
export type ConnectionsDeletePayload = { name: string };
export type ConnectionsHealthPayload = { name: string };
export type ConnectionsListHealthPayload = void;

export type SessionsListPayload = { targetName: string };
export type SessionsCreatePayload = { targetName: string; name?: string };
export type SessionsDeletePayload = { targetName: string; session: string };
export type SessionsRenamePayload = { targetName: string; session: string; newName: string };
export type SessionsAnalyzePayload = { targetName: string; session: string };

export type WindowsListPayload = { targetName: string; session: string };
export type WindowsCreatePayload = { targetName: string; session: string; name?: string };
export type WindowsDeletePayload = { targetName: string; session: string; window: string };
export type WindowsRenamePayload = { targetName: string; session: string; window: string; newName: string };
export type PanesListPayload = { targetName: string; session: string; window: string };
export type PanesSplitPayload = {
  targetName: string;
  session: string;
  window: string;
  pane: string;
  direction?: "horizontal" | "vertical";
  size?: number;
};
export type PanesDeletePayload = { targetName: string; session: string; window: string; pane: string };
export type PanesSendKeysPayload = {
  targetName: string;
  session: string;
  window: string;
  pane: string;
  keys: string[];
};
export type PanesCapturePayload = {
  targetName: string;
  session: string;
  window: string;
  pane: string;
  maxBytes?: number;
};
export type PanesClearPayload = { targetName: string; session: string; window: string; pane: string };
export type ProjectsListPayload = void;
export type ProjectsCreatePayload = { name: string; path: string; description?: string };
export type ProjectsGetPayload = { id: string };
export type ProjectsUpdatePayload = { id: string; name?: string; path?: string; description?: string };
export type ProjectsDeletePayload = { id: string };
export type ProjectsLaunchPayload = { id: string };
export type ProjectsSyncFromTmuxPayload = { id: string };
export type ProjectsGenerateAiHtmlPayload = { id: string };

export type SkillsListPayload = void;
export type SkillsCreatePayload = {
  id?: string;
  name: string;
  enabled?: boolean;
  description?: string;
  fullPrompt?: string;
  script?: string;
};
export type SkillsGetPayload = { id: string };
export type SkillsUpdatePayload = {
  id: string;
  name?: string;
  enabled?: boolean;
  description?: string;
  fullPrompt?: string;
  sourceFile?: string;
  sourceOrder?: number;
  script?: string;
};
export type SkillsDeletePayload = { id: string };

export type LogsErrorsGetPayload = void;
export type LogsErrorsClearPayload = void;
export type LogsAiGetPayload = { limit?: number; before?: string; status?: string };
export type LogsAiClearPayload = void;
export type LogsAiStatsPayload = { limit?: number; status?: string };
export type LogsAiStatsCleanupPayload = void;

export type VoiceStartPayload = void;
export type VoiceStopPayload = void;
export type VoiceSendAudioPayload = { data: number[] };
export type VoiceSendTextPayload = { text: string };
export type VoiceSendMessagePayload = { message: Record<string, unknown> };
export type VoiceOpenMicrophoneSettingsPayload = void;
export type VoiceRequestMicrophoneAccessPayload = void;
export type VoiceHistoryPayload = { conversationId?: string; limit?: number };
export type VoiceHistoryClearPayload = void;

export type AppReadyPayload = void;
export type AppQuitPayload = void;
export type AppGetVersionPayload = void;

export type TerminalAttachPayload = { targetName: string; target: string; cols?: number; rows?: number };
export type TerminalInputPayload = { sessionId: string; data: string };
export type TerminalResizePayload = { sessionId: string; cols: number; rows: number };
export type TerminalClosePayload = { sessionId: string };

/**
 * Channel Handlers - Mapping channels to their payload/result types
 */

export interface IpcHandlers {
  // Config
  "config:get": { payload: ConfigGetPayload; result: AppConfig };
  "config:update": { payload: ConfigUpdatePayload; result: AppConfig };

  // Connections
  "connections:list": { payload: ConnectionsListPayload; result: ConnectionsListResponse };
  "connections:create": { payload: ConnectionsCreatePayload; result: ConnectionConfig };
  "connections:get": { payload: ConnectionsGetPayload; result: ConnectionConfig };
  "connections:update": { payload: ConnectionsUpdatePayload; result: ConnectionConfig };
  "connections:delete": { payload: ConnectionsDeletePayload; result: void };
  "connections:health": { payload: ConnectionsHealthPayload; result: ConnectionHealth };
  "connections:listHealth": { payload: ConnectionsListHealthPayload; result: ConnectionHealth[] };

  // Sessions
  "sessions:list": { payload: SessionsListPayload; result: SessionsListResponse };
  "sessions:create": { payload: SessionsCreatePayload; result: OperationResponse };
  "sessions:delete": { payload: SessionsDeletePayload; result: void };
  "sessions:rename": { payload: SessionsRenamePayload; result: OperationResponse };
  "sessions:analyze": { payload: SessionsAnalyzePayload; result: OperationResponse };

  // Windows
  "windows:list": { payload: WindowsListPayload; result: WindowsListResponse };
  "windows:create": { payload: WindowsCreatePayload; result: OperationResponse };
  "windows:delete": { payload: WindowsDeletePayload; result: void };
  "windows:rename": { payload: WindowsRenamePayload; result: void };
  // Panes
  "panes:list": { payload: PanesListPayload; result: PanesListResponse };
  "panes:split": { payload: PanesSplitPayload; result: OperationResponse };
  "panes:delete": { payload: PanesDeletePayload; result: void };
  "panes:sendKeys": { payload: PanesSendKeysPayload; result: void };
  "panes:capture": { payload: PanesCapturePayload; result: { output: string } };
  "panes:clear": { payload: PanesClearPayload; result: void };
  // Projects
  "projects:list": { payload: ProjectsListPayload; result: ProjectsListResponse };
  "projects:create": { payload: ProjectsCreatePayload; result: Project };
  "projects:get": { payload: ProjectsGetPayload; result: Project };
  "projects:update": { payload: ProjectsUpdatePayload; result: Project };
  "projects:delete": { payload: ProjectsDeletePayload; result: void };
  "projects:launch": { payload: ProjectsLaunchPayload; result: OperationResponse };
  "projects:syncFromTmux": { payload: ProjectsSyncFromTmuxPayload; result: OperationResponse };
  "projects:generateAiHtml": { payload: ProjectsGenerateAiHtmlPayload; result: OperationResponse };

  // Skills
  "skills:list": { payload: SkillsListPayload; result: SkillsListResponse };
  "skills:create": { payload: SkillsCreatePayload; result: Skill };
  "skills:get": { payload: SkillsGetPayload; result: Skill };
  "skills:update": { payload: SkillsUpdatePayload; result: Skill };
  "skills:delete": { payload: SkillsDeletePayload; result: void };

  // Logs
  "logs:errors:get": { payload: LogsErrorsGetPayload; result: ErrorLogLines };
  "logs:errors:clear": { payload: LogsErrorsClearPayload; result: void };
  "logs:ai:get": { payload: LogsAiGetPayload; result: AiLogsResponse };
  "logs:ai:clear": { payload: LogsAiClearPayload; result: void };
  "logs:ai:stats": { payload: LogsAiStatsPayload; result: AiStatsResponse };
  "logs:ai:statsCleanup": { payload: LogsAiStatsCleanupPayload; result: { deleted: number } };

  // Voice
  "voice:start": { payload: VoiceStartPayload; result: { sessionId: string; conversationId: string } };
  "voice:stop": { payload: VoiceStopPayload; result: void };
  "voice:sendAudio": { payload: VoiceSendAudioPayload; result: void };
  "voice:sendText": { payload: VoiceSendTextPayload; result: void };
  "voice:sendMessage": { payload: VoiceSendMessagePayload; result: void };
  "voice:openMicrophoneSettings": { payload: VoiceOpenMicrophoneSettingsPayload; result: { opened: boolean } };
  "voice:requestMicrophoneAccess": { payload: VoiceRequestMicrophoneAccessPayload; result: { granted: boolean | null } };
  "voice:history": { payload: VoiceHistoryPayload; result: VoiceHistoryResponse };
  "voice:history:clear": { payload: VoiceHistoryClearPayload; result: { data: OmniConversationMessage[] } };

  // App
  "app:ready": { payload: AppReadyPayload; result: void };
  "app:quit": { payload: AppQuitPayload; result: void };
  "app:getVersion": { payload: AppGetVersionPayload; result: { version: string } };

  // Terminal
  "terminal:attach": { payload: TerminalAttachPayload; result: { sessionId: string; target: string } };
  "terminal:input": { payload: TerminalInputPayload; result: void };
  "terminal:resize": { payload: TerminalResizePayload; result: void };
  "terminal:close": { payload: TerminalClosePayload; result: void };
}

/**
 * Type-safe IPC invoke function signature
 * Each channel has explicit input/output types enforced at compile time
 */
export type IpcInvokeFn = <C extends IpcChannel>(
  channel: C,
  payload: IpcHandlers[C]["payload"]
) => Promise<IpcHandlers[C]["result"]>;

/**
 * Compile-time test: Verify all channels have handlers
 * If this compiles, all channels are properly defined
 */
type _AssertAllChannelsHandled = IpcHandlers[IpcChannel];
export type { _AssertAllChannelsHandled };

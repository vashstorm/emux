import { contextBridge, ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'
import type {
  AppConfig,
  ConnectionConfig,
  ConnectionHealth,
  SessionsListResponse,
  WindowsListResponse,
  PanesListResponse,
  ConnectionsListResponse,
  ProjectsListResponse,
  SkillsListResponse,
  AiLogsResponse,
  AiStatsResponse,
  VoiceHistoryResponse,
  OperationResponse,
  Project,
  Skill,
} from '../shared/types.js'
import type { IpcChannel } from '../shared/ipc.js'
import type { IpcResult } from '../shared/ipc.js'

const invoke = async <T>(channel: IpcChannel, payload?: unknown): Promise<T> => {
  return await ipcRenderer.invoke(channel, payload) as T
}

type OutputHandler = (event: IpcRendererEvent, message: unknown) => void
type RendererOutputCallback = (message: unknown) => void

const terminalOutputHandlers = new Map<RendererOutputCallback, OutputHandler>()
const voiceOutputHandlers = new Map<string, OutputHandler>()

const emuxApi = {
  config: {
    get: (): Promise<IpcResult<AppConfig>> => invoke('config:get', undefined),
    update: (config: Partial<AppConfig>): Promise<IpcResult<AppConfig>> =>
      invoke('config:update', config),
  },

  connections: {
    list: (): Promise<IpcResult<ConnectionsListResponse>> =>
      invoke('connections:list', undefined),
    create: (connection: ConnectionConfig): Promise<IpcResult<ConnectionConfig>> =>
      invoke('connections:create', connection),
    get: (name: string): Promise<IpcResult<ConnectionConfig>> =>
      invoke('connections:get', { name }),
    update: (connection: ConnectionConfig): Promise<IpcResult<ConnectionConfig>> =>
      invoke('connections:update', connection),
    delete: (name: string): Promise<IpcResult<void>> =>
      invoke('connections:delete', { name }),
    health: (name: string): Promise<IpcResult<ConnectionHealth>> =>
      invoke('connections:health', { name }),
    listHealth: (): Promise<IpcResult<ConnectionHealth[]>> =>
      invoke('connections:listHealth', undefined),
  },

  sessions: {
    list: (targetName: string): Promise<IpcResult<SessionsListResponse>> =>
      invoke('sessions:list', { targetName }),
    create: (
      targetName: string,
      name?: string
    ): Promise<IpcResult<OperationResponse>> =>
      invoke('sessions:create', { targetName, name }),
    delete: (
      targetName: string,
      session: string
    ): Promise<IpcResult<void>> =>
      invoke('sessions:delete', { targetName, session }),
    rename: (
      targetName: string,
      session: string,
      newName: string
    ): Promise<IpcResult<OperationResponse>> =>
      invoke('sessions:rename', { targetName, session, newName }),
    analyze: (
      targetName: string,
      session: string
    ): Promise<IpcResult<OperationResponse>> =>
      invoke('sessions:analyze', { targetName, session }),
  },

  windows: {
    list: (
      targetName: string,
      session: string
    ): Promise<IpcResult<WindowsListResponse>> =>
      invoke('windows:list', { targetName, session }),
    create: (
      targetName: string,
      session: string,
      name?: string
    ): Promise<IpcResult<OperationResponse>> =>
      invoke('windows:create', { targetName, session, name }),
    delete: (
      targetName: string,
      session: string,
      windowId: string
    ): Promise<IpcResult<void>> =>
      invoke('windows:delete', { targetName, session, window: windowId }),
    rename: (
      targetName: string,
      session: string,
      windowId: string,
      newName: string
    ): Promise<IpcResult<void>> =>
      invoke('windows:rename', { targetName, session, window: windowId, newName }),
  },

  panes: {
    list: (
      targetName: string,
      session: string,
      windowId: string
    ): Promise<IpcResult<PanesListResponse>> =>
      invoke('panes:list', { targetName, session, window: windowId }),
    sendKeys: (
      targetName: string,
      session: string,
      windowId: string,
      paneId: string,
      keys: string[]
    ): Promise<IpcResult<void>> =>
      invoke('panes:sendKeys', { targetName, session, window: windowId, pane: paneId, keys }),
    capture: (
      targetName: string,
      session: string,
      windowId: string,
      paneId: string,
      maxBytes?: number
    ): Promise<IpcResult<{ output: string }>> =>
      invoke('panes:capture', { targetName, session, window: windowId, pane: paneId, maxBytes }),
    clear: (
      targetName: string,
      session: string,
      windowId: string,
      paneId: string
    ): Promise<IpcResult<void>> =>
      invoke('panes:clear', { targetName, session, window: windowId, pane: paneId }),
    split: (
      targetName: string,
      session: string,
      windowId: string,
      paneId: string,
      direction?: 'horizontal' | 'vertical',
      size?: number
    ): Promise<IpcResult<OperationResponse>> =>
      invoke('panes:split', {
        targetName,
        session,
        window: windowId,
        pane: paneId,
        direction,
        size,
      }),
    delete: (
      targetName: string,
      session: string,
      windowId: string,
      paneId: string
    ): Promise<IpcResult<void>> =>
      invoke('panes:delete', {
        targetName,
        session,
        window: windowId,
        pane: paneId,
      }),
  },

  projects: {
    list: (): Promise<IpcResult<ProjectsListResponse>> =>
      invoke('projects:list', undefined),
    create: (
      name: string,
      path: string,
      description?: string
    ): Promise<IpcResult<Project>> =>
      invoke('projects:create', { name, path, description }),
    get: (id: string): Promise<IpcResult<Project>> =>
      invoke('projects:get', { id }),
    update: (
      id: string,
      name?: string,
      path?: string,
      description?: string
    ): Promise<IpcResult<Project>> =>
      invoke('projects:update', { id, name, path, description }),
    delete: (id: string): Promise<IpcResult<void>> =>
      invoke('projects:delete', { id }),
    launch: (id: string): Promise<IpcResult<OperationResponse>> =>
      invoke('projects:launch', { id }),
    syncFromTmux: (id: string): Promise<IpcResult<OperationResponse>> =>
      invoke('projects:syncFromTmux', { id }),
    generateAiHtml: (id: string): Promise<IpcResult<OperationResponse>> =>
      invoke('projects:generateAiHtml', { id }),
  },

  skills: {
    list: (): Promise<IpcResult<SkillsListResponse>> =>
      invoke('skills:list', undefined),
    create: (
      id: string,
      name: string,
      enabled?: boolean,
      description?: string,
      fullPrompt?: string,
      script?: string
    ): Promise<IpcResult<Skill>> =>
      invoke('skills:create', { id, name, enabled, description, fullPrompt, script }),
    get: (id: string): Promise<IpcResult<Skill>> =>
      invoke('skills:get', { id }),
    update: (
      id: string,
      name?: string,
      enabled?: boolean,
      description?: string,
      fullPrompt?: string,
      script?: string
    ): Promise<IpcResult<Skill>> =>
      invoke('skills:update', { id, name, enabled, description, fullPrompt, script }),
    delete: (id: string): Promise<IpcResult<void>> =>
      invoke('skills:delete', { id }),
  },

  logs: {
    errors: {
      get: (): Promise<IpcResult<{ lines: string[] }>> =>
        invoke('logs:errors:get', undefined),
      clear: (): Promise<IpcResult<void>> =>
        invoke('logs:errors:clear', undefined),
    },
    ai: {
      get: (
        limit?: number,
        before?: string,
        status?: string
      ): Promise<IpcResult<AiLogsResponse>> =>
        invoke('logs:ai:get', { limit, before, status }),
      clear: (): Promise<IpcResult<void>> =>
        invoke('logs:ai:clear', undefined),
      stats: (
        limit?: number,
        status?: string
      ): Promise<IpcResult<AiStatsResponse>> =>
        invoke('logs:ai:stats', { limit, status }),
      statsCleanup: (): Promise<IpcResult<{ deleted: number }>> =>
        invoke('logs:ai:statsCleanup', undefined),
    },
  },

  voice: {
    history: (
      conversationId?: string,
      limit?: number
    ): Promise<IpcResult<VoiceHistoryResponse>> =>
      invoke('voice:history', { conversationId, limit }),
    historyClear: (): Promise<IpcResult<{ data: unknown[] }>> =>
      invoke('voice:history:clear', undefined),
    start: (): Promise<IpcResult<{ sessionId: string; conversationId: string }>> =>
      invoke('voice:start', undefined),
    stop: (): Promise<IpcResult<void>> => invoke('voice:stop', undefined),
    sendAudioChunk: (chunk: number[]): Promise<IpcResult<void>> =>
      invoke('voice:sendAudio', { data: chunk }),
    sendText: (text: string): Promise<IpcResult<void>> =>
      invoke('voice:sendText', { text }),
    sendMessage: (message: Record<string, unknown>): Promise<IpcResult<void>> =>
      invoke('voice:sendMessage', { message }),
    openMicrophoneSettings: (): Promise<IpcResult<{ opened: boolean }>> =>
      invoke('voice:openMicrophoneSettings', undefined),
    requestMicrophoneAccess: (): Promise<IpcResult<{ granted: boolean | null }>> =>
      invoke('voice:requestMicrophoneAccess', undefined),
    onOutput: (callback: (message: unknown) => void): void => {
      const id = 'voice-main'
      if (!voiceOutputHandlers.has(id)) {
        const handler = (_event: unknown, message: unknown) => callback(message)
        voiceOutputHandlers.set(id, handler)
        ipcRenderer.on('voice:output', handler)
      }
    },
    offOutput: (callback: (message: unknown) => void): void => {
      const id = 'voice-main'
      const handler = voiceOutputHandlers.get(id)
      if (handler) {
        ipcRenderer.removeListener('voice:output', handler)
        voiceOutputHandlers.delete(id)
      }
    },
  },

  terminal: {
    attach: (
      targetName: string,
      target: string,
      cols?: number,
      rows?: number
    ): Promise<IpcResult<{ sessionId: string; target: string }>> =>
      invoke('terminal:attach', { targetName, target, cols, rows }),
    input: (sessionId: string, data: string): Promise<IpcResult<void>> =>
      invoke('terminal:input', { sessionId, data }),
    resize: (sessionId: string, cols: number, rows: number): Promise<IpcResult<void>> =>
      invoke('terminal:resize', { sessionId, cols, rows }),
    close: (sessionId: string): Promise<IpcResult<void>> =>
      invoke('terminal:close', { sessionId }),
    onOutput: (callback: (message: unknown) => void): void => {
      if (!terminalOutputHandlers.has(callback)) {
        const handler = (_event: unknown, message: unknown) => callback(message)
        terminalOutputHandlers.set(callback, handler)
        ipcRenderer.on('terminal:output', handler)
      }
    },
    offOutput: (callback: (message: unknown) => void): void => {
      const handler = terminalOutputHandlers.get(callback)
      if (handler) {
        ipcRenderer.removeListener('terminal:output', handler)
        terminalOutputHandlers.delete(callback)
      }
    },
  },

  app: {
    ready: (): Promise<IpcResult<void>> => invoke('app:ready', undefined),
    quit: (): Promise<IpcResult<void>> => invoke('app:quit', undefined),
    getVersion: (): Promise<IpcResult<{ version: string }>> =>
      invoke('app:getVersion', undefined),
  },
}

contextBridge.exposeInMainWorld('emux', emuxApi)

console.log('[preload] window.emux API exposed via contextBridge')

/**
 * IPC Handler Registration
 * Stubs for all IPC channels defined in electron/shared/ipc.ts
 * Each handler validates sender before processing
 */

import { ipcMain, BrowserWindow, shell, systemPreferences, app } from 'electron'
import type { IpcChannel, IpcHandlers } from '../shared/ipc.js'
import { ipcResultOk, ipcResultErr } from '../shared/ipc.js'
import { IpcError, getIpcErrorMessage } from '../shared/errors.js'
import type { AppState } from './app-state.js'
import log from 'electron-log/main'
import {
  createConfigHandlers,
  createConnectionsHandlers,
  createSessionsHandlers,
  createWindowsHandlers,
  createPanesHandlers,
} from './ipc/handlers/index.js'
import { initTerminalIpc, setupTerminalIpcHandlers } from './terminal/ipc-handlers.js'
import type { ProjectService } from './services/projects.js'
import type { SkillService } from './services/skills.js'
import type { LogService } from './services/logs.js'
import type { AiStatsService } from './services/ai-stats.js'
import { voiceExecutor } from './voice/executor.js'
import { voiceHistoryService } from './voice/history.js'
import { getAppState } from './app-state.js'

export interface IpcHandlerServices {
  projectService?: ProjectService
  skillService?: SkillService
  logService?: LogService
  aiStatsService?: AiStatsService
}

let mainWindowRef: BrowserWindow | null = null
let servicesRef: IpcHandlerServices = {}
let voiceOutputForwardersRegistered = false

export function setIpcHandlerServices(services: IpcHandlerServices): void {
  servicesRef = services
}

/**
 * Update the main window reference when the window is recreated (macOS activate)
 */
export function updateMainWindowRef(mainWindow: BrowserWindow): void {
  mainWindowRef = mainWindow
  log.info('IPC main window reference updated')
}

/**
 * Validate that the event sender is from the main window
 * This prevents malicious renderer processes from sending IPC to main
 */
function validateSender(event: Electron.IpcMainInvokeEvent): boolean {
  if (!mainWindowRef) {
    log.warn('IPC: No main window reference')
    return false
  }
  return event.sender === mainWindowRef.webContents
}

/**
 * Helper to wrap handlers with sender validation
 */
function wrapWithValidation<T>(
  handler: (event: Electron.IpcMainInvokeEvent, payload: T) => Promise<unknown>
) {
  return async (event: Electron.IpcMainInvokeEvent, payload: T): Promise<unknown> => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    return handler(event, payload)
  }
}

function sendVoiceOutput(message: Record<string, unknown>): void {
  if (!mainWindowRef || mainWindowRef.isDestroyed()) {
    return
  }
  mainWindowRef.webContents.send('voice:output', message)
}

function classifyVoiceStartError(message: string): 'unauthorized' | 'bad_request' {
  return /DashScope connection failed|DashScope API key|Authorization|endpoint region|401|403|unauthorized/i.test(message)
    ? 'unauthorized'
    : 'bad_request'
}

async function openMacOSMicrophoneSettings(): Promise<boolean> {
  if (process.platform !== 'darwin') {
    return false
  }

  const urls = [
    'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
    'x-apple.systempreferences:com.apple.SystemPreferences?Privacy_Microphone',
  ]

  for (const url of urls) {
    try {
      await shell.openExternal(url)
      return true
    } catch (err) {
      log.warn(`Failed to open microphone settings URL ${url}:`, err)
    }
  }

  return false
}

async function requestMacOSMicrophoneAccess(): Promise<boolean | null> {
  if (process.platform !== 'darwin') {
    return null
  }

  const before = systemPreferences.getMediaAccessStatus('microphone')
  const granted = await systemPreferences.askForMediaAccess('microphone')
  const after = systemPreferences.getMediaAccessStatus('microphone')
  log.info(`Microphone media access request completed: before=${before}, granted=${granted}, after=${after}`)
  return granted
}

function registerVoiceOutputForwarders(): void {
  if (voiceOutputForwardersRegistered) {
    return
  }
  voiceOutputForwardersRegistered = true

  voiceExecutor.on('output', (message: Record<string, unknown>) => {
    sendVoiceOutput(message)
  })
  voiceExecutor.on('close', () => {
    sendVoiceOutput({ type: 'session_timeout', remainingSeconds: 0 })
  })
  voiceExecutor.on('error', (error: Error) => {
    sendVoiceOutput({ type: 'error', code: classifyVoiceStartError(error.message), message: error.message })
  })
}

/**
 * Register all IPC handlers
 * Each handler validates that the request comes from the main window
 */
export function registerIpcHandlers(appState: AppState, mainWindow: BrowserWindow, services?: IpcHandlerServices): void {
  if (services) {
    servicesRef = services
  }
  mainWindowRef = mainWindow
  log.info('Registering IPC handlers with sender validation')
  registerVoiceOutputForwarders()

  const configHandlers = createConfigHandlers(appState)
  const connectionsHandlers = createConnectionsHandlers(appState)
  const sessionsHandlers = createSessionsHandlers(appState)
  const windowsHandlers = createWindowsHandlers(appState)
  const panesHandlers = createPanesHandlers(appState)

  // Config handlers
  ipcMain.handle('config:get', wrapWithValidation(async (_event, _payload) => {
    return await configHandlers['config:get']()
  }))

  ipcMain.handle('config:update', wrapWithValidation(async (_event, payload) => {
    return await configHandlers['config:update'](payload)
  }))

  // Connections handlers
  ipcMain.handle('connections:list', wrapWithValidation(async (_event, payload) => {
    return await connectionsHandlers['connections:list'](payload)
  }))

  ipcMain.handle('connections:create', wrapWithValidation(async (_event, payload) => {
    return await connectionsHandlers['connections:create'](payload)
  }))

  ipcMain.handle('connections:get', wrapWithValidation(async (_event, payload) => {
    return await connectionsHandlers['connections:get'](payload)
  }))

  ipcMain.handle('connections:update', wrapWithValidation(async (_event, payload) => {
    return await connectionsHandlers['connections:update'](payload)
  }))

  ipcMain.handle('connections:delete', wrapWithValidation(async (_event, payload) => {
    return await connectionsHandlers['connections:delete'](payload)
  }))

  ipcMain.handle('connections:health', wrapWithValidation(async (_event, payload) => {
    return await connectionsHandlers['connections:health'](payload)
  }))

  ipcMain.handle('connections:listHealth', wrapWithValidation(async (_event, payload) => {
    return await connectionsHandlers['connections:listHealth'](payload)
  }))

  // Sessions handlers
  ipcMain.handle('sessions:list', wrapWithValidation(async (_event, payload) => {
    return await sessionsHandlers['sessions:list'](payload)
  }))

  ipcMain.handle('sessions:create', wrapWithValidation(async (_event, payload) => {
    return await sessionsHandlers['sessions:create'](payload)
  }))

  ipcMain.handle('sessions:delete', wrapWithValidation(async (_event, payload) => {
    return await sessionsHandlers['sessions:delete'](payload)
  }))

  ipcMain.handle('sessions:rename', wrapWithValidation(async (_event, payload) => {
    return await sessionsHandlers['sessions:rename'](payload)
  }))

  ipcMain.handle('sessions:analyze', wrapWithValidation(async (_event, payload) => {
    return await sessionsHandlers['sessions:analyze'](payload)
  }))

  // Windows handlers
  ipcMain.handle('windows:list', wrapWithValidation(async (_event, payload) => {
    return await windowsHandlers['windows:list'](payload)
  }))

  ipcMain.handle('windows:create', wrapWithValidation(async (_event, payload) => {
    return await windowsHandlers['windows:create'](payload)
  }))

  ipcMain.handle('windows:delete', wrapWithValidation(async (_event, payload) => {
    return await windowsHandlers['windows:delete'](payload)
  }))

  ipcMain.handle('windows:rename', wrapWithValidation(async (_event, payload) => {
    return await windowsHandlers['windows:rename'](payload)
  }))

  // Panes handlers
  ipcMain.handle('panes:list', wrapWithValidation(async (_event, payload) => {
    return await panesHandlers['panes:list'](payload)
  }))

  ipcMain.handle('panes:sendKeys', wrapWithValidation(async (_event, payload) => {
    return await panesHandlers['panes:sendKeys'](payload)
  }))

  ipcMain.handle('panes:capture', wrapWithValidation(async (_event, payload) => {
    return await panesHandlers['panes:capture'](payload)
  }))

  ipcMain.handle('panes:clear', wrapWithValidation(async (_event, payload) => {
    return await panesHandlers['panes:clear'](payload)
  }))

  ipcMain.handle('panes:split', wrapWithValidation(async (_event, payload) => {
    return await panesHandlers['panes:split'](payload)
  }))

  ipcMain.handle('panes:delete', wrapWithValidation(async (_event, payload) => {
    return await panesHandlers['panes:delete'](payload)
  }))

  // Projects handlers
  ipcMain.handle('projects:list', async (event) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.projectService) {
        return ipcResultOk({ data: [] })
      }
      const projects = servicesRef.projectService.list()
      return ipcResultOk({ data: projects })
    } catch (err) {
      return ipcResultErr({ code: 'bad_request', message: err instanceof Error ? err.message : String(err) })
    }
  })

  ipcMain.handle('projects:create', async (event, payload) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.projectService) {
        throw new Error('Project service not initialized')
      }
      const project = servicesRef.projectService.create(payload)
      return ipcResultOk(project)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (message.includes('already exists')) {
        return ipcResultErr({ code: 'conflict', message })
      }
      return ipcResultErr({ code: 'bad_request', message })
    }
  })

  ipcMain.handle('projects:get', async (event, payload) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.projectService) {
        throw new Error('Project service not initialized')
      }
      const project = servicesRef.projectService.getById(payload.id)
      if (!project) {
        return ipcResultErr({ code: 'not_found', message: `Project ${payload.id} not found` })
      }
      return ipcResultOk(project)
    } catch (err) {
      return ipcResultErr({ code: 'bad_request', message: err instanceof Error ? err.message : String(err) })
    }
  })

  ipcMain.handle('projects:update', async (event, payload) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.projectService) {
        throw new Error('Project service not initialized')
      }
      const project = servicesRef.projectService.update(payload.id, payload)
      return ipcResultOk(project)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (message.includes('not found')) {
        return ipcResultErr({ code: 'not_found', message })
      }
      if (message.includes('already exists')) {
        return ipcResultErr({ code: 'conflict', message })
      }
      return ipcResultErr({ code: 'bad_request', message })
    }
  })

  ipcMain.handle('projects:delete', async (event, payload) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.projectService) {
        throw new Error('Project service not initialized')
      }
      servicesRef.projectService.delete(payload.id)
      return ipcResultOk(undefined)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (message.includes('not found')) {
        return ipcResultErr({ code: 'not_found', message })
      }
      return ipcResultErr({ code: 'bad_request', message })
    }
  })

  ipcMain.handle('projects:launch', async (event, payload) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.projectService) {
        throw new Error('Project service not initialized')
      }
      const result = await servicesRef.projectService.launch(payload.id)
      return ipcResultOk(result)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (message.includes('not found')) {
        return ipcResultErr({ code: 'not_found', message })
      }
      return ipcResultErr({ code: 'bad_request', message })
    }
  })

  ipcMain.handle('projects:syncFromTmux', async (event, payload) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.projectService) {
        throw new Error('Project service not initialized')
      }
      const result = await servicesRef.projectService.syncFromTmux(payload.id)
      return ipcResultOk(result)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (message.includes('not found')) {
        return ipcResultErr({ code: 'not_found', message })
      }
      return ipcResultErr({ code: 'bad_request', message })
    }
  })

  ipcMain.handle('projects:generateAiHtml', async (event, payload) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.projectService) {
        throw new Error('Project service not initialized')
      }
      const result = await servicesRef.projectService.generateAiHtml(payload.id)
      return ipcResultOk(result)
    } catch (err) {
      return ipcResultErr({ code: 'bad_request', message: err instanceof Error ? err.message : String(err) })
    }
  })

  // Skills handlers
  ipcMain.handle('skills:list', async (event) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.skillService) {
        return ipcResultOk({ data: [] })
      }
      const skills = servicesRef.skillService.list()
      return ipcResultOk({ data: skills })
    } catch (err) {
      return ipcResultErr({ code: 'bad_request', message: err instanceof Error ? err.message : String(err) })
    }
  })

  ipcMain.handle('skills:create', async (event, payload) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.skillService) {
        throw new Error('Skill service not initialized')
      }
      const skill = servicesRef.skillService.create(payload)
      return ipcResultOk(skill)
    } catch (err) {
      return ipcResultErr({ code: 'bad_request', message: err instanceof Error ? err.message : String(err) })
    }
  })

  ipcMain.handle('skills:get', async (event, payload) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.skillService) {
        throw new Error('Skill service not initialized')
      }
      const skill = servicesRef.skillService.getById(payload.id)
      if (!skill) {
        return ipcResultErr({ code: 'not_found', message: `Skill ${payload.id} not found` })
      }
      return ipcResultOk(skill)
    } catch (err) {
      return ipcResultErr({ code: 'bad_request', message: err instanceof Error ? err.message : String(err) })
    }
  })

  ipcMain.handle('skills:update', async (event, payload) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.skillService) {
        throw new Error('Skill service not initialized')
      }
      const skill = servicesRef.skillService.update(payload.id, payload)
      return ipcResultOk(skill)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (message.includes('not found')) {
        return ipcResultErr({ code: 'not_found', message })
      }
      return ipcResultErr({ code: 'bad_request', message })
    }
  })

  ipcMain.handle('skills:delete', async (event, payload) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.skillService) {
        throw new Error('Skill service not initialized')
      }
      servicesRef.skillService.delete(payload.id)
      return ipcResultOk(undefined)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (message.includes('not found')) {
        return ipcResultErr({ code: 'not_found', message })
      }
      return ipcResultErr({ code: 'bad_request', message })
    }
  })

  // Logs handlers
  ipcMain.handle('logs:errors:get', async (event) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.logService) {
        return ipcResultOk({ enabled: false, path: null, maxLines: 0, lines: [], truncated: false })
      }
      const logs = servicesRef.logService.getErrorLogs()
      return ipcResultOk(logs)
    } catch (err) {
      return ipcResultErr({ code: 'bad_request', message: err instanceof Error ? err.message : String(err) })
    }
  })

  ipcMain.handle('logs:errors:clear', async (event) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.logService) {
        throw new Error('Log service not initialized')
      }
      servicesRef.logService.clearErrorLogs()
      return ipcResultOk(undefined)
    } catch (err) {
      return ipcResultErr({ code: 'bad_request', message: err instanceof Error ? err.message : String(err) })
    }
  })

  ipcMain.handle('logs:ai:get', async (event, payload) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.logService) {
        return ipcResultOk({ data: [], nextCursor: null })
      }
      const logs = servicesRef.logService.getAiLogs(payload)
      return ipcResultOk(logs)
    } catch (err) {
      return ipcResultErr({ code: 'bad_request', message: err instanceof Error ? err.message : String(err) })
    }
  })

  ipcMain.handle('logs:ai:clear', async (event) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.logService) {
        throw new Error('Log service not initialized')
      }
      servicesRef.logService.clearAiLogs()
      return ipcResultOk(undefined)
    } catch (err) {
      return ipcResultErr({ code: 'bad_request', message: err instanceof Error ? err.message : String(err) })
    }
  })

  ipcMain.handle('logs:ai:stats', async (event, payload) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.aiStatsService) {
        return ipcResultOk({ data: [], summary: { totalEvents: 0, totalSuccess: 0, totalError: 0, totalTokens: 0, estimatedCost: 0 } })
      }
      const stats = servicesRef.aiStatsService.getStats(payload)
      return ipcResultOk(stats)
    } catch (err) {
      return ipcResultErr({ code: 'bad_request', message: err instanceof Error ? err.message : String(err) })
    }
  })

  ipcMain.handle('logs:ai:statsCleanup', async (event) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      if (!servicesRef.aiStatsService) {
        throw new Error('AI stats service not initialized')
      }
      const result = servicesRef.aiStatsService.cleanupExpired()
      return ipcResultOk(result)
    } catch (err) {
      return ipcResultErr({ code: 'bad_request', message: err instanceof Error ? err.message : String(err) })
    }
  })

  // Voice handlers
  ipcMain.handle('voice:start', async (event) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      const result = await voiceExecutor.startSession()
      return ipcResultOk(result)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return ipcResultErr({ code: classifyVoiceStartError(message), message })
    }
  })

  ipcMain.handle('voice:stop', async (event) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      await voiceExecutor.stopSession()
      return ipcResultOk(undefined)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return ipcResultErr({ code: 'bad_request', message })
    }
  })

  ipcMain.handle('voice:sendAudio', async (event, payload) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      const audioData = Uint8Array.from(payload.data)
      const result = voiceExecutor.sendAudio(audioData)
      if (!result.allowed) {
        return ipcResultErr({ code: result.code || 'bad_request', message: result.message || 'Operation not allowed' })
      }
      return ipcResultOk(undefined)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return ipcResultErr({ code: 'bad_request', message })
    }
  })

  ipcMain.handle('voice:sendText', async (event, payload) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      const text = typeof payload?.text === 'string' ? payload.text : ''
      const result = voiceExecutor.sendText(text)
      if (!result.allowed) {
        return ipcResultErr({ code: result.code || 'bad_request', message: result.message || 'Operation not allowed' })
      }
      return ipcResultOk(undefined)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return ipcResultErr({ code: 'bad_request', message })
    }
  })

  ipcMain.handle('voice:sendMessage', async (event, payload) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      const message = payload?.message
      if (!message || typeof message !== 'object' || Array.isArray(message)) {
        return ipcResultErr({ code: 'bad_request', message: 'Invalid voice message payload' })
      }
      const result = voiceExecutor.sendMessage(message)
      if (!result.allowed) {
        return ipcResultErr({ code: result.code || 'bad_request', message: result.message || 'Operation not allowed' })
      }
      return ipcResultOk(undefined)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return ipcResultErr({ code: 'bad_request', message })
    }
  })

  ipcMain.handle('voice:openMicrophoneSettings', async (event) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      const opened = await openMacOSMicrophoneSettings()
      if (!opened) {
        return ipcResultErr({ code: 'bad_request', message: 'Microphone permissions can only be opened automatically on macOS' })
      }
      return ipcResultOk({ opened })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return ipcResultErr({ code: 'bad_request', message })
    }
  })

  ipcMain.handle('voice:requestMicrophoneAccess', async (event) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      const granted = await requestMacOSMicrophoneAccess()
      return ipcResultOk({ granted })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return ipcResultErr({ code: 'bad_request', message })
    }
  })

  ipcMain.handle('voice:history', async (event, payload) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      const result = voiceExecutor.getHistory(payload)
      return ipcResultOk(result)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return ipcResultErr({ code: 'bad_request', message })
    }
  })

  ipcMain.handle('voice:history:clear', async (event) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    try {
      voiceExecutor.clearHistory()
      return ipcResultOk({ data: [] })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return ipcResultErr({ code: 'bad_request', message })
    }
  })

  // App handlers
  ipcMain.handle('app:ready', async (event) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    return ipcResultOk(undefined)
  })

  ipcMain.handle('app:quit', async (event) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    app.quit()
    return ipcResultOk(undefined)
  })

  ipcMain.handle('app:getVersion', async (event) => {
    if (!validateSender(event)) {
      throw new IpcError('unauthorized', 'Invalid IPC sender')
    }
    return ipcResultOk({ version: '0.1.0' })
  })

  initTerminalIpc(mainWindow, appState.tmuxAdapter?.getPath())
  setupTerminalIpcHandlers()

  log.info('IPC handlers registered successfully')
}

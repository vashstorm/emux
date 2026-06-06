import type { AppState } from '../../app-state.js'
import type { TmuxAdapter } from '../../tmux/adapter.js'
import { TmuxError } from '../../tmux/errors.js'
import { IpcErrorCode } from '../../../shared/errors.js'
import type {
  WindowsListPayload,
  WindowsCreatePayload,
  WindowsDeletePayload,
  WindowsRenamePayload,
} from '../../../shared/ipc.js'
import type { WindowInfo, OperationResponse } from '../../../shared/types.js'
import { ipcResultOk, ipcResultErr, type IpcResult } from '../../../shared/ipc.js'
import log from 'electron-log/main'
import { getStoredConnectionName, getStoredConnectionType } from './connection-utils.js'
import { AiUsageRepository } from '../../storage/ai-usage.js'
import type { AiUsageEvent } from '../../storage/ai-usage.js'

export function createWindowsHandlers(appState: AppState) {
  const tmuxAdapter = appState.tmuxAdapter
  const configStore = appState.configStore

  const windowsList = async (payload: WindowsListPayload): Promise<IpcResult<{ targetName: string; session: string; mode: string; data: WindowInfo[] }>> => {
    try {
      if (!tmuxAdapter) {
        return ipcResultErr({ code: 'tmux_not_found', message: 'Tmux adapter not initialized' })
      }
      const connectionType = getConnectionType(payload.targetName)
      if (connectionType !== 'local') {
        return ipcResultErr({ code: 'bad_request', message: 'Only local connections are supported in V1' })
      }
      const windows = await tmuxAdapter.listWindows(payload.session)
      const enrichedWindows = enrichWindowsWithAnalysis(windows, payload.targetName, payload.session)
      return ipcResultOk({ targetName: payload.targetName, session: payload.session, mode: 'local', data: enrichedWindows })
    } catch (err) {
      log.error('Windows list error:', err)
      if (err instanceof TmuxError) {
        return mapTmuxError(err)
      }
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  const windowsCreate = async (payload: WindowsCreatePayload): Promise<IpcResult<OperationResponse>> => {
    try {
      if (!tmuxAdapter) {
        return ipcResultErr({ code: 'tmux_not_found', message: 'Tmux adapter not initialized' })
      }
      const connectionType = getConnectionType(payload.targetName)
      if (connectionType !== 'local') {
        return ipcResultErr({ code: 'bad_request', message: 'Only local connections are supported in V1' })
      }
      const windowName = payload.name || `window-${Date.now()}`
      const window = await tmuxAdapter.newWindow(payload.session, windowName)
      log.info('Window created:', windowName, 'in session:', payload.session)
      return ipcResultOk({
        targetName: payload.targetName,
        session: payload.session,
        window: windowName,
        operation: 'create',
        status: 'success',
        mode: 'local',
      })
    } catch (err) {
      log.error('Windows create error:', err)
      if (err instanceof TmuxError) {
        return mapTmuxError(err)
      }
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  const windowsDelete = async (payload: WindowsDeletePayload): Promise<IpcResult<void>> => {
    try {
      if (!tmuxAdapter) {
        return ipcResultErr({ code: 'tmux_not_found', message: 'Tmux adapter not initialized' })
      }
      const connectionType = getConnectionType(payload.targetName)
      if (connectionType !== 'local') {
        return ipcResultErr({ code: 'bad_request', message: 'Only local connections are supported in V1' })
      }
      const target = `${payload.session}:${payload.window}`
      await tmuxAdapter.killWindow(target)
      log.info('Window deleted:', payload.window, 'in session:', payload.session)
      return ipcResultOk(undefined)
    } catch (err) {
      log.error('Windows delete error:', err)
      if (err instanceof TmuxError) {
        return mapTmuxError(err)
      }
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  const windowsRename = async (payload: WindowsRenamePayload): Promise<IpcResult<void>> => {
    try {
      if (!tmuxAdapter) {
        return ipcResultErr({ code: 'tmux_not_found', message: 'Tmux adapter not initialized' })
      }
      const connectionType = getConnectionType(payload.targetName)
      if (connectionType !== 'local') {
        return ipcResultErr({ code: 'bad_request', message: 'Only local connections are supported in V1' })
      }
      const target = `${payload.session}:${payload.window}`
      await tmuxAdapter.renameWindow(target, payload.newName)
      log.info('Window renamed:', payload.window, 'to', payload.newName, 'in session:', payload.session)
      return ipcResultOk(undefined)
    } catch (err) {
      log.error('Windows rename error:', err)
      if (err instanceof TmuxError) {
        return mapTmuxError(err)
      }
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  function getConnectionType(targetName: string): string | undefined {
    if (!configStore) return undefined
    const config = configStore.snapshot()
    const connection = config.connections?.find(c => getStoredConnectionName(c) === targetName)
    return connection ? getStoredConnectionType(connection) : undefined
  }

  function mapTmuxError(err: TmuxError): IpcResult<never> {
    const code: IpcErrorCode = err.code === 'not_found' ? 'not_found' : 'bad_request'
    return ipcResultErr({ code, message: err.message })
  }

  function enrichWindowsWithAnalysis(
    windows: WindowInfo[],
    targetName: string,
    session: string
  ): WindowInfo[] {
    if (!appState.storage || !configStore) {
      return windows
    }

    try {
      const cacheTtlSec = configStore.snapshot().intelligence.cache_ttl_sec || 300
      const cutoff = new Date(Date.now() - Math.max(1, cacheTtlSec) * 1000).toISOString()
      const events = new AiUsageRepository(appState.storage).listWindowAnalysisEvents(
        targetName,
        session,
        cutoff
      )
      const latestByWindow = new Map<number, AiUsageEvent>()

      for (const event of events) {
        if (event.window_number === null || latestByWindow.has(event.window_number)) {
          continue
        }
        if (!isTmuxWindowAnalysisEvent(event)) {
          continue
        }
        latestByWindow.set(event.window_number, event)
      }

      return windows.map((window) => {
        const event = latestByWindow.get(window.Index)
        if (!event) return window
        const content = parseAnalysisContent(event)

        return {
          ...window,
          IntelligenceApp: content.application,
          IntelligenceStatus: content.status || event.status,
          IntelligenceSummary: content.summary,
          IntelligenceSource: 'tmux_analysis',
          IntelligenceConfidence: event.status === 'success' ? 0.8 : 0,
          IntelligenceStale: false,
          IntelligenceUpdatedAt: event.created_at,
          IntelligenceError: event.status === 'error' ? event.error_message || content.summary : undefined,
        }
      })
    } catch (err) {
      log.warn('Failed to enrich windows with Tmux Analysis:', err)
      return windows
    }
  }

  function isTmuxWindowAnalysisEvent(event: AiUsageEvent): boolean {
    const parsed = parseJsonObject(event.response_json)
    const operation = asString(parsed?.operation)
    const content = isRecord(parsed?.content) ? parsed.content : null
    return operation === 'tmux_window_analysis' || asString(content?.operation) === 'tmux_window_analysis'
  }

  function parseAnalysisContent(event: AiUsageEvent): {
    application?: string
    status?: string
    summary?: string
  } {
    const parsed = parseJsonObject(event.response_json)
    const content = isRecord(parsed?.content) ? parsed.content : parsed
    return {
      application: asString(content?.application),
      status: asString(content?.status),
      summary: asString(content?.summary) || event.error_message || undefined,
    }
  }

  function parseJsonObject(value: string | null): Record<string, unknown> | null {
    if (!value) return null
    try {
      const parsed = JSON.parse(value)
      return isRecord(parsed) ? parsed : null
    } catch {
      return null
    }
  }

  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
  }

  function asString(value: unknown): string | undefined {
    return typeof value === 'string' && value.trim().length > 0 ? value : undefined
  }

  return {
    'windows:list': windowsList,
    'windows:create': windowsCreate,
    'windows:delete': windowsDelete,
    'windows:rename': windowsRename,
  }
}

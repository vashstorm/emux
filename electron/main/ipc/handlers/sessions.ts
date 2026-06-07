import type { AppState } from '../../app-state.js'
import type { TmuxAdapter } from '../../tmux/adapter.js'
import { TmuxError } from '../../tmux/errors.js'
import { IpcError, IpcErrorCode } from '../../../shared/errors.js'
import type {
  SessionsListPayload,
  SessionsCreatePayload,
  SessionsDeletePayload,
  SessionsRenamePayload,
  SessionsAnalyzePayload,
} from '../../../shared/ipc.js'
import type { SessionInfoData, OperationResponse } from '../../../shared/types.js'
import { ipcResultOk, ipcResultErr, type IpcResult } from '../../../shared/ipc.js'
import log from 'electron-log/main'
import { getStoredConnectionName, getStoredConnectionType } from './connection-utils.js'
import { AiUsageRepository } from '../../storage/ai-usage.js'
import { AiLogRepository } from '../../storage/ai-logs.js'
import { TmuxAnalysisService } from '../../services/tmux-analysis.js'

export function createSessionsHandlers(appState: AppState) {
  const tmuxAdapter = appState.tmuxAdapter
  const configStore = appState.configStore

  const sessionsList = async (payload: SessionsListPayload): Promise<IpcResult<{ targetName: string; mode: string; data: SessionInfoData[] }>> => {
    try {
      if (!tmuxAdapter) {
        return ipcResultErr({ code: 'tmux_not_found', message: 'Tmux adapter not initialized' })
      }
      const connectionType = getConnectionType(payload.targetName)
      if (connectionType !== 'local') {
        return ipcResultErr({ code: 'bad_request', message: 'Only local connections are supported in V1' })
      }
      const sessions = await tmuxAdapter.listSessions()
      return ipcResultOk({ targetName: payload.targetName, mode: 'local', data: sessions })
    } catch (err) {
      log.error('Sessions list error:', err)
      if (err instanceof TmuxError) {
        return mapTmuxError(err)
      }
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  const sessionsCreate = async (payload: SessionsCreatePayload): Promise<IpcResult<OperationResponse>> => {
    try {
      if (!tmuxAdapter) {
        return ipcResultErr({ code: 'tmux_not_found', message: 'Tmux adapter not initialized' })
      }
      const connectionType = getConnectionType(payload.targetName)
      if (connectionType !== 'local') {
        return ipcResultErr({ code: 'bad_request', message: 'Only local connections are supported in V1' })
      }
      const sessionName = payload.name || `session-${Date.now()}`
      const session = await tmuxAdapter.newSession(sessionName)
      log.info('Session created:', sessionName)
      return ipcResultOk({
        targetName: payload.targetName,
        session: sessionName,
        operation: 'create',
        status: 'success',
        mode: 'local',
      })
    } catch (err) {
      log.error('Sessions create error:', err)
      if (err instanceof TmuxError) {
        return mapTmuxError(err)
      }
      return ipcResultErr({ code: 'bad_request', message: err instanceof Error ? err.message : String(err) })
    }
  }

  const sessionsDelete = async (payload: SessionsDeletePayload): Promise<IpcResult<void>> => {
    try {
      if (!tmuxAdapter) {
        return ipcResultErr({ code: 'tmux_not_found', message: 'Tmux adapter not initialized' })
      }
      const connectionType = getConnectionType(payload.targetName)
      if (connectionType !== 'local') {
        return ipcResultErr({ code: 'bad_request', message: 'Only local connections are supported in V1' })
      }
      await tmuxAdapter.killSession(payload.session)
      log.info('Session deleted:', payload.session)
      return ipcResultOk(undefined)
    } catch (err) {
      log.error('Sessions delete error:', err)
      if (err instanceof TmuxError) {
        return mapTmuxError(err)
      }
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  const sessionsRename = async (payload: SessionsRenamePayload): Promise<IpcResult<OperationResponse>> => {
    try {
      if (!tmuxAdapter) {
        return ipcResultErr({ code: 'tmux_not_found', message: 'Tmux adapter not initialized' })
      }
      const connectionType = getConnectionType(payload.targetName)
      if (connectionType !== 'local') {
        return ipcResultErr({ code: 'bad_request', message: 'Only local connections are supported in V1' })
      }
      await tmuxAdapter.renameSession(payload.session, payload.newName)
      log.info('Session renamed:', payload.session, '->', payload.newName)
      return ipcResultOk({
        targetName: payload.targetName,
        session: payload.newName,
        operation: 'rename',
        status: 'success',
        mode: 'local',
      })
    } catch (err) {
      log.error('Sessions rename error:', err)
      if (err instanceof TmuxError) {
        return mapTmuxError(err)
      }
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  const sessionsAnalyze = async (payload: SessionsAnalyzePayload): Promise<IpcResult<OperationResponse>> => {
    try {
      if (!tmuxAdapter) {
        return ipcResultErr({ code: 'tmux_not_found', message: 'Tmux adapter not initialized' })
      }
      if (!appState.storage) {
        return ipcResultErr({ code: 'bad_request', message: 'Storage not initialized' })
      }
      if (!configStore) {
        return ipcResultErr({ code: 'bad_request', message: 'Config store not initialized' })
      }
      const connectionType = getConnectionType(payload.targetName)
      if (connectionType !== 'local') {
        return ipcResultErr({ code: 'bad_request', message: 'Only local connections are supported in V1' })
      }
      const usageRepo = new AiUsageRepository(appState.storage)
      const aiLogRepo = new AiLogRepository(appState.storage)
      const analysisService = new TmuxAnalysisService(tmuxAdapter, usageRepo, aiLogRepo)
      const config = configStore.snapshot()
      const result = await analysisService.analyzeSession({
        targetName: payload.targetName,
        session: payload.session,
        config: config.intelligence,
      })
      log.info('Session analyzed:', payload.session, result.status)
      return ipcResultOk(result)
    } catch (err) {
      log.error('Sessions analyze error:', err)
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

  return {
    'sessions:list': sessionsList,
    'sessions:create': sessionsCreate,
    'sessions:delete': sessionsDelete,
    'sessions:rename': sessionsRename,
    'sessions:analyze': sessionsAnalyze,
  }
}

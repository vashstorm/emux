import type { AppState } from '../../app-state.js'
import type { TmuxAdapter } from '../../tmux/adapter.js'
import { TmuxError } from '../../tmux/errors.js'
import { IpcErrorCode } from '../../../shared/errors.js'
import type {
  WindowsListPayload,
  WindowsCreatePayload,
  WindowsDeletePayload,
} from '../../../shared/ipc.js'
import type { WindowInfo, OperationResponse } from '../../../shared/types.js'
import { ipcResultOk, ipcResultErr, type IpcResult } from '../../../shared/ipc.js'
import log from 'electron-log/main'
import { getStoredConnectionTargetName, getStoredConnectionType } from './connection-utils.js'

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
      return ipcResultOk({ targetName: payload.targetName, session: payload.session, mode: 'local', data: windows })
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

  function getConnectionType(targetName: string): string | undefined {
    if (!configStore) return undefined
    const config = configStore.snapshot()
    const connection = config.connections?.find(c => getStoredConnectionTargetName(c) === targetName)
    return connection ? getStoredConnectionType(connection) : undefined
  }

  function mapTmuxError(err: TmuxError): IpcResult<never> {
    const code: IpcErrorCode = err.code === 'not_found' ? 'not_found' : 'bad_request'
    return ipcResultErr({ code, message: err.message })
  }

  return {
    'windows:list': windowsList,
    'windows:create': windowsCreate,
    'windows:delete': windowsDelete,
  }
}

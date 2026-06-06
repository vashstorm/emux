import type { AppState } from '../../app-state.js'
import type { TmuxAdapter } from '../../tmux/adapter.js'
import { TmuxError } from '../../tmux/errors.js'
import { IpcErrorCode } from '../../../shared/errors.js'
import type {
  PanesListPayload,
  PanesSplitPayload,
  PanesDeletePayload,
  PanesSendKeysPayload,
  PanesCapturePayload,
  PanesClearPayload,
} from '../../../shared/ipc.js'
import type { PaneInfo, OperationResponse } from '../../../shared/types.js'
import { ipcResultOk, ipcResultErr, type IpcResult } from '../../../shared/ipc.js'
import log from 'electron-log/main'
import { getStoredConnectionName, getStoredConnectionType } from './connection-utils.js'

export function createPanesHandlers(appState: AppState) {
  const tmuxAdapter = appState.tmuxAdapter
  const configStore = appState.configStore

  const panesList = async (payload: PanesListPayload): Promise<IpcResult<{ targetName: string; session: string; window: string; data: PaneInfo[] }>> => {
    try {
      if (!tmuxAdapter) {
        return ipcResultErr({ code: 'tmux_not_found', message: 'Tmux adapter not initialized' })
      }
      const connectionType = getConnectionType(payload.targetName)
      if (connectionType !== 'local') {
        return ipcResultErr({ code: 'bad_request', message: 'Only local connections are supported in V1' })
      }
      const panes = await tmuxAdapter.listPanes(payload.session, payload.window)
      return ipcResultOk({ targetName: payload.targetName, session: payload.session, window: payload.window, data: panes })
    } catch (err) {
      log.error('Panes list error:', err)
      if (err instanceof TmuxError) {
        return mapTmuxError(err)
      }
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  const panesSplit = async (payload: PanesSplitPayload): Promise<IpcResult<OperationResponse>> => {
    try {
      if (!tmuxAdapter) {
        return ipcResultErr({ code: 'tmux_not_found', message: 'Tmux adapter not initialized' })
      }
      const connectionType = getConnectionType(payload.targetName)
      if (connectionType !== 'local') {
        return ipcResultErr({ code: 'bad_request', message: 'Only local connections are supported in V1' })
      }
      const horizontal = payload.direction === 'horizontal'
      const target = `${payload.session}:${payload.window}.${payload.pane}`
      const pane = await tmuxAdapter.splitWindow(target, horizontal)
      log.info('Pane split:', target)
      return ipcResultOk({
        targetName: payload.targetName,
        session: payload.session,
        window: payload.window,
        pane: pane.ID,
        operation: 'split',
        status: 'success',
        mode: 'local',
      })
    } catch (err) {
      log.error('Panes split error:', err)
      if (err instanceof TmuxError) {
        return mapTmuxError(err)
      }
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  const panesSendKeys = async (payload: PanesSendKeysPayload): Promise<IpcResult<void>> => {
    try {
      if (!tmuxAdapter) {
        return ipcResultErr({ code: 'tmux_not_found', message: 'Tmux adapter not initialized' })
      }
      const connectionType = getConnectionType(payload.targetName)
      if (connectionType !== 'local') {
        return ipcResultErr({ code: 'bad_request', message: 'Only local connections are supported in V1' })
      }
      const target = `${payload.session}:${payload.window}.${payload.pane}`
      await tmuxAdapter.sendKeys(target, payload.keys)
      log.info('Pane send keys:', target)
      return ipcResultOk(undefined)
    } catch (err) {
      log.error('Panes send keys error:', err)
      if (err instanceof TmuxError) {
        return mapTmuxError(err)
      }
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  const panesCapture = async (payload: PanesCapturePayload): Promise<IpcResult<{ output: string }>> => {
    try {
      if (!tmuxAdapter) {
        return ipcResultErr({ code: 'tmux_not_found', message: 'Tmux adapter not initialized' })
      }
      const connectionType = getConnectionType(payload.targetName)
      if (connectionType !== 'local') {
        return ipcResultErr({ code: 'bad_request', message: 'Only local connections are supported in V1' })
      }
      const target = `${payload.session}:${payload.window}.${payload.pane}`
      const output = await tmuxAdapter.capturePane(target, payload.maxBytes)
      log.info('Pane captured:', target)
      return ipcResultOk({ output })
    } catch (err) {
      log.error('Panes capture error:', err)
      if (err instanceof TmuxError) {
        return mapTmuxError(err)
      }
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  const panesClear = async (payload: PanesClearPayload): Promise<IpcResult<void>> => {
    try {
      if (!tmuxAdapter) {
        return ipcResultErr({ code: 'tmux_not_found', message: 'Tmux adapter not initialized' })
      }
      const connectionType = getConnectionType(payload.targetName)
      if (connectionType !== 'local') {
        return ipcResultErr({ code: 'bad_request', message: 'Only local connections are supported in V1' })
      }
      const target = `${payload.session}:${payload.window}.${payload.pane}`
      await tmuxAdapter.clearHistory(target)
      log.info('Pane cleared:', target)
      return ipcResultOk(undefined)
    } catch (err) {
      log.error('Panes clear error:', err)
      if (err instanceof TmuxError) {
        return mapTmuxError(err)
      }
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  const panesDelete = async (payload: PanesDeletePayload): Promise<IpcResult<void>> => {
    try {
      if (!tmuxAdapter) {
        return ipcResultErr({ code: 'tmux_not_found', message: 'Tmux adapter not initialized' })
      }
      const connectionType = getConnectionType(payload.targetName)
      if (connectionType !== 'local') {
        return ipcResultErr({ code: 'bad_request', message: 'Only local connections are supported in V1' })
      }
      const target = `${payload.session}:${payload.window}.${payload.pane}`
      await tmuxAdapter.killPane(target)
      log.info('Pane deleted:', target)
      return ipcResultOk(undefined)
    } catch (err) {
      log.error('Panes delete error:', err)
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
    'panes:list': panesList,
    'panes:sendKeys': panesSendKeys,
    'panes:capture': panesCapture,
    'panes:clear': panesClear,
    'panes:split': panesSplit,
    'panes:delete': panesDelete,
  }
}

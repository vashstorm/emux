import type { AppState } from '../../app-state.js'
import type { TmuxAdapter } from '../../tmux/adapter.js'
import { TmuxError } from '../../tmux/errors.js'
import { IpcError, IpcErrorCode } from '../../../shared/errors.js'
import type {
  ConnectionsListPayload,
  ConnectionsCreatePayload,
  ConnectionsGetPayload,
  ConnectionsUpdatePayload,
  ConnectionsDeletePayload,
  ConnectionsHealthPayload,
  ConnectionsListHealthPayload,
} from '../../../shared/ipc.js'
import type { ConnectionConfig, ConnectionHealth } from '../../../shared/types.js'
import { ipcResultOk, ipcResultErr, type IpcResult } from '../../../shared/ipc.js'
import log from 'electron-log/main'
import {
  getStoredConnectionName,
  getStoredConnectionType,
  toRendererConnection,
  toStoredConnection,
} from './connection-utils.js'

export function createConnectionsHandlers(appState: AppState) {
  const configStore = appState.configStore
  const tmuxAdapter = appState.tmuxAdapter

  const connectionsList = async (_payload: ConnectionsListPayload): Promise<IpcResult<{ data: ConnectionConfig[] }>> => {
    try {
      if (!configStore) {
        return ipcResultErr({ code: 'not_found', message: 'Config not initialized' })
      }
      const config = configStore.snapshot()
      return ipcResultOk({ data: (config.connections || []).map(toRendererConnection) })
    } catch (err) {
      log.error('Connections list error:', err)
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  const connectionsGet = async (payload: ConnectionsGetPayload): Promise<IpcResult<ConnectionConfig>> => {
    try {
      if (!configStore) {
        return ipcResultErr({ code: 'not_found', message: 'Config not initialized' })
      }
      const config = configStore.snapshot()
      const connection = config.connections?.find(c => getStoredConnectionName(c) === payload.name)
      if (!connection) {
        return ipcResultErr({ code: 'not_found', message: `Connection ${payload.name} not found` })
      }
      return ipcResultOk(toRendererConnection(connection))
    } catch (err) {
      log.error('Connections get error:', err)
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  const connectionsCreate = async (payload: ConnectionsCreatePayload): Promise<IpcResult<ConnectionConfig>> => {
    try {
      if (!configStore) {
        return ipcResultErr({ code: 'not_found', message: 'Config not initialized' })
      }
      if (payload.type !== 'local') {
        return ipcResultErr({ code: 'bad_request', message: 'Only local connections are supported in V1' })
      }
      const config = configStore.snapshot()
      const existing = config.connections?.find(c => getStoredConnectionName(c) === payload.name)
      if (existing) {
        return ipcResultErr({ code: 'conflict', message: `Connection ${payload.name} already exists` })
      }
      const newConnection: ConnectionConfig = {
        name: payload.name,
        type: 'local',
      }
      const newConnections = [...(config.connections || []), toStoredConnection(newConnection)]
      await configStore.update((c) => {
        c.connections = newConnections
      })
      log.info('Connection created:', payload.name)
      return ipcResultOk(newConnection)
    } catch (err) {
      log.error('Connections create error:', err)
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  const connectionsUpdate = async (payload: ConnectionsUpdatePayload): Promise<IpcResult<ConnectionConfig>> => {
    try {
      if (!configStore) {
        return ipcResultErr({ code: 'not_found', message: 'Config not initialized' })
      }
      if (payload.type !== 'local') {
        return ipcResultErr({ code: 'bad_request', message: 'Only local connections are supported in V1' })
      }
      const config = configStore.snapshot()
      const index = config.connections?.findIndex(c => getStoredConnectionName(c) === payload.name)
      if (index === undefined || index < 0) {
        return ipcResultErr({ code: 'not_found', message: `Connection ${payload.name} not found` })
      }
      const existingConnection = config.connections[index]
      if (!existingConnection) {
        return ipcResultErr({ code: 'not_found', message: `Connection ${payload.name} not found` })
      }
      const updatedConnection = {
        ...toRendererConnection(existingConnection),
        ...payload,
      }
      const newConnections = [...(config.connections || [])]
      newConnections[index] = toStoredConnection(updatedConnection)
      await configStore.update((c) => {
        c.connections = newConnections
      })
      log.info('Connection updated:', payload.name)
      return ipcResultOk(updatedConnection)
    } catch (err) {
      log.error('Connections update error:', err)
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  const connectionsDelete = async (payload: ConnectionsDeletePayload): Promise<IpcResult<void>> => {
    try {
      if (!configStore) {
        return ipcResultErr({ code: 'not_found', message: 'Config not initialized' })
      }
      const config = configStore.snapshot()
      const index = config.connections?.findIndex(c => getStoredConnectionName(c) === payload.name)
      if (index === undefined || index < 0) {
        return ipcResultErr({ code: 'not_found', message: `Connection ${payload.name} not found` })
      }
      const newConnections = (config.connections || []).filter(
        c => getStoredConnectionName(c) !== payload.name
      )
      await configStore.update((c) => {
        c.connections = newConnections
      })
      log.info('Connection deleted:', payload.name)
      return ipcResultOk(undefined)
    } catch (err) {
      log.error('Connections delete error:', err)
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  const connectionsHealth = async (payload: ConnectionsHealthPayload): Promise<IpcResult<ConnectionHealth>> => {
    try {
      const connectionType = getConnectionType(payload.name)
      if (connectionType !== 'local') {
        return ipcResultErr({ code: 'bad_request', message: 'Only local connections are supported in V1' })
      }
      if (!tmuxAdapter) {
        return ipcResultOk({ name: payload.name, alive: false, error: 'Tmux adapter not initialized' })
      }
      try {
        const sessions = await tmuxAdapter.listSessions()
        return ipcResultOk({ name: payload.name, alive: true })
      } catch (err) {
        if (err instanceof TmuxError && err.code === 'not_found') {
          return ipcResultOk({ name: payload.name, alive: false, error: 'tmux not found or not available' })
        }
        return ipcResultOk({ name: payload.name, alive: false, error: String(err) })
      }
    } catch (err) {
      log.error('Connections health error:', err)
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  const connectionsListHealth = async (_payload: ConnectionsListHealthPayload): Promise<IpcResult<ConnectionHealth[]>> => {
    try {
      if (!configStore) {
        return ipcResultErr({ code: 'not_found', message: 'Config not initialized' })
      }
      const config = configStore.snapshot()
      const connections = config.connections || []
      const healthPromises = connections.map(async (conn): Promise<ConnectionHealth> => {
        const name = getStoredConnectionName(conn)
        if (getStoredConnectionType(conn) !== 'local') {
          return { name, alive: false, error: 'Unsupported connection type' }
        }
        if (!tmuxAdapter) {
          return { name, alive: false, error: 'Tmux adapter not initialized' }
        }
        try {
          await tmuxAdapter.listSessions()
          return { name, alive: true }
        } catch (err) {
          if (err instanceof TmuxError && err.code === 'not_found') {
            return { name, alive: false, error: 'tmux not found' }
          }
          return { name, alive: false, error: String(err) }
        }
      })
      const results = await Promise.all(healthPromises)
      return ipcResultOk(results)
    } catch (err) {
      log.error('Connections listHealth error:', err)
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  function getConnectionType(targetName: string): string | undefined {
    if (!configStore) return undefined
    const config = configStore.snapshot()
    const connection = config.connections?.find(c => getStoredConnectionName(c) === targetName)
    return connection ? getStoredConnectionType(connection) : undefined
  }

  return {
    'connections:list': connectionsList,
    'connections:get': connectionsGet,
    'connections:create': connectionsCreate,
    'connections:update': connectionsUpdate,
    'connections:delete': connectionsDelete,
    'connections:health': connectionsHealth,
    'connections:listHealth': connectionsListHealth,
  }
}

import type { AppState } from '../../app-state.js'
import type { ConfigStore } from '../../config/store.js'
import type { Config } from '../../config/types.js'
import { preserveSecretFields } from '../../config/store.js'
import { ConfigError, ConfigErrorCode } from '../../config/validation.js'
import { IpcError, IpcErrorCode } from '../../../shared/errors.js'
import type { ConfigGetPayload, ConfigUpdatePayload } from '../../../shared/ipc.js'
import type { AppConfig } from '../../../shared/types.js'
import { ipcResultOk, ipcResultErr, type IpcResult } from '../../../shared/ipc.js'
import log from 'electron-log/main'

export function createConfigHandlers(appState: AppState) {
  const configGet = async (): Promise<IpcResult<AppConfig>> => {
    try {
      const store = appState.configStore
      if (!store) {
        log.warn('Config handler: no config store available')
        return ipcResultErr({ code: 'not_found', message: 'Config not initialized' })
      }
      const sanitized = store.getSanitized() as unknown as AppConfig
      return ipcResultOk(sanitized)
    } catch (err) {
      log.error('Config get error:', err)
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  const configUpdate = async (payload: ConfigUpdatePayload): Promise<IpcResult<AppConfig>> => {
    try {
      const store = appState.configStore
      if (!store) {
        log.warn('Config handler: no config store available')
        return ipcResultErr({ code: 'not_found', message: 'Config not initialized' })
      }
      const current = store.snapshot()
      const partial = payload as unknown as Partial<Config>
      const updated: Config = {
        ...current,
        ...partial,
        server: { ...current.server, ...partial.server },
        auth: { ...current.auth, ...partial.auth },
        tmux: { ...current.tmux, ...partial.tmux },
        ui: { ...current.ui, ...partial.ui },
        intelligence: { ...current.intelligence, ...partial.intelligence },
        logs: { ...current.logs, ...partial.logs },
        omni: { ...current.omni, ...partial.omni },
      }
      preserveSecretFields(current, updated)
      await store.replace(updated)
      const sanitized = store.getSanitized() as unknown as AppConfig
      log.info('Config updated successfully')
      return ipcResultOk(sanitized)
    } catch (err) {
      if (err instanceof ConfigError && err.code === ConfigErrorCode.ConfigModified) {
        log.warn('Config update conflict detected')
        return ipcResultErr({ code: 'conflict', message: 'Config was modified externally' })
      }
      log.error('Config update error:', err)
      if (err instanceof IpcError) {
        return ipcResultErr({ code: err.code as IpcErrorCode, message: err.message })
      }
      return ipcResultErr({ code: 'internal_error', message: String(err) })
    }
  }

  return {
    'config:get': configGet,
    'config:update': configUpdate,
  }
}

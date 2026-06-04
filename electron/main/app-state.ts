import type { Config } from './config/types.js'
import type { ConfigStore } from './config/store.js'
import type { TmuxAdapter } from './tmux/adapter.js'
import type { DatabaseConnection } from './storage/db.js'
import log from 'electron-log/main'

export interface ActiveTerminal {
  targetName: string
  session: string
  window: string
  pane: string
}

export interface AppState {
  config: Config | null
  configStore: ConfigStore | null
  tmuxAdapter: TmuxAdapter | null
  storage: DatabaseConnection | null
  activeTerminals: Map<string, ActiveTerminal>
  authToken: string | null
  serverPort: number | null
  isReady: boolean
}

let appStateInstance: AppState | null = null

export function createAppState(): AppState {
  return {
    config: null,
    configStore: null,
    tmuxAdapter: null,
    storage: null,
    activeTerminals: new Map(),
    authToken: null,
    serverPort: null,
    isReady: false,
  }
}

export function getAppState(): AppState {
  if (!appStateInstance) {
    appStateInstance = createAppState()
  }
  return appStateInstance
}

export function setAppConfig(config: Config): void {
  const state = getAppState()
  state.config = config
  log.info('App config set')
}

export function setConfigStore(store: ConfigStore): void {
  const state = getAppState()
  state.configStore = store
  state.config = store.snapshot()
  log.info('Config store set in app state')
}

export function setTmuxAdapter(adapter: TmuxAdapter): void {
  const state = getAppState()
  state.tmuxAdapter = adapter
  log.info('Tmux adapter set in app state')
}

export function setStorage(connection: DatabaseConnection): void {
  const state = getAppState()
  state.storage = connection
  log.info('Storage connection set in app state')
}

export function setAuthToken(token: string): void {
  const state = getAppState()
  state.authToken = token
  log.info('Auth token set')
}

export function setServerPort(port: number): void {
  const state = getAppState()
  state.serverPort = port
  log.info(`Server port set to ${port}`)
}

export function setReady(ready: boolean): void {
  const state = getAppState()
  state.isReady = ready
  log.info(`App ready: ${ready}`)
}

export async function initializeAppState(): Promise<AppState> {
  const state = getAppState()
  log.info('Initializing app state...')
  
  state.isReady = true
  log.info('App state initialized')
  
  return state
}

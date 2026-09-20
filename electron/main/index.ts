import { app, BrowserWindow } from 'electron'
import log from 'electron-log/main'
import { join } from 'path'
import { createMainWindow } from './window.js'
import { registerIpcHandlers, updateMainWindowRef } from './ipc-handlers.js'
import { updateTerminalMainWindow } from './terminal/ipc-handlers.js'
import { initializeAppState, setConfigStore, setTmuxAdapter, setStorage, getAppState } from './app-state.js'
import {
  setupGracefulShutdown,
  registerCleanupHandler,
  addTimerHandle,
  closeAllTerminalSessions,
  closeAllVoiceConnections,
  closeDatabase,
  cleanupTimers,
  shouldQuitWhenAllWindowsClosed,
} from './lifecycle.js'
import { loadConfig } from './config/store.js'
import { TmuxAdapter } from './tmux/adapter.js'
import { openDatabase } from './storage/db.js'
import { runMigrations } from './storage/migrations.js'
import { startPeriodicCleanup } from './storage/cleanup.js'
import { ProjectRepository } from './storage/projects.js'
import { AiLogRepository } from './storage/ai-logs.js'
import { AiUsageRepository } from './storage/ai-usage.js'
import { ProjectService } from './services/projects.js'
import { SkillService } from './services/skills.js'
import { LogService } from './services/logs.js'
import { AiStatsService } from './services/ai-stats.js'
import { voiceExecutor } from './voice/executor.js'
import { voiceHistoryService } from './voice/history.js'
import { OmniHistoryRepository } from './storage/voice-history.js'

log.initialize()
log.transports.file.level = 'info'
log.transports.console.level = 'debug'

log.info('Emux Electron starting...')
log.info(`App path: ${app.getAppPath()}`)
log.info(`User data path: ${app.getPath('userData')}`)

let mainWindow: BrowserWindow | null = null

app.whenReady().then(async () => {
  log.info('App ready, initializing...')

  try {
    const appState = await initializeAppState()
    log.info('App state initialized')

    log.info('Loading config...')
    const requestedConfigPath = process.env.EMUX_CONFIG_PATH ?? process.env.EMUX_PLAYWRIGHT_CONFIG_PATH
    const configStore = await loadConfig(requestedConfigPath)
    setConfigStore(configStore)
    log.info('Config loaded from:', configStore.getPath())

    const config = configStore.snapshot()
    const tmuxAdapter = new TmuxAdapter(undefined, config.tmux.path)
    setTmuxAdapter(tmuxAdapter)
    log.info('Tmux adapter initialized with path:', tmuxAdapter.getPath())

    log.info('Opening database...')
    const dbPath = process.env.EMUX_PLAYWRIGHT_TEMP_DIR
      ? join(process.env.EMUX_PLAYWRIGHT_TEMP_DIR, 'emux.db')
      : undefined
    const dbConnection = openDatabase(dbPath)
    runMigrations(dbConnection)
    setStorage(dbConnection)
    log.info('Database opened')

    const cleanupHandle = startPeriodicCleanup(dbConnection)
    addTimerHandle(cleanupHandle)
    log.info('Periodic cleanup started')

    const aiLogRepo = new AiLogRepository(dbConnection)
    const projectService = new ProjectService(
      new ProjectRepository(dbConnection),
      tmuxAdapter,
      configStore,
      new AiUsageRepository(dbConnection),
      fetch,
    )
    const skillService = new SkillService(configStore.getPath())
    const logService = new LogService(aiLogRepo)
    const aiStatsService = new AiStatsService(new AiUsageRepository(dbConnection))

    const omniHistoryRepo = new OmniHistoryRepository(dbConnection)
    voiceHistoryService.setRepository(omniHistoryRepo)
    voiceExecutor.configure(configStore, skillService, aiLogRepo)
    log.info('Voice services initialized')

    mainWindow = createMainWindow()
    log.info('Main window created')

    registerIpcHandlers(appState, mainWindow, {
      projectService,
      skillService,
      logService,
      aiStatsService,
    })
    log.info('IPC handlers registered')

    registerCleanupHandler(closeAllTerminalSessions)
    log.info('Terminal cleanup handler registered')

    registerCleanupHandler(closeAllVoiceConnections)
    log.info('Voice cleanup handler registered')

    registerCleanupHandler(closeDatabase)
    log.info('Database cleanup handler registered')

    registerCleanupHandler(cleanupTimers)
    log.info('Timer cleanup handler registered')

    mainWindow.on('closed', () => {
      mainWindow = null
    })

    log.info('Emux Electron started successfully')
  } catch (error) {
    log.error('Failed to initialize app:', error)
    app.quit()
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow()
      updateMainWindowRef(mainWindow)
      updateTerminalMainWindow(mainWindow)
      log.info('Main window recreated on activate')
    }
  })
})

app.on('window-all-closed', () => {
  log.info('All windows closed')
  if (shouldQuitWhenAllWindowsClosed(process.platform, app.isPackaged)) {
    app.quit()
  }
})

setupGracefulShutdown()

process.on('uncaughtException', (error) => {
  log.error('Uncaught exception:', error)
  process.exit(1)
})

process.on('unhandledRejection', (reason) => {
  log.error('Unhandled rejection:', reason)
})

export { mainWindow }

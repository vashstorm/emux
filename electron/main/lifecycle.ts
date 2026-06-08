import { app } from 'electron'
import log from 'electron-log/main'
import { shutdownTerminalSessions } from './terminal/ipc-handlers.js'
import { getAppState } from './app-state.js'
import { voiceExecutor } from './voice/executor.js'
import type { CleanupHandle } from './storage/cleanup.js'

type CleanupFn = () => Promise<void> | void

const cleanupHandlers: CleanupFn[] = []
const timerHandles: CleanupHandle[] = []
let cleanupPromise: Promise<void> | null = null
const DEV_SHUTDOWN_MESSAGE = 'emux-dev-shutdown'

export function shouldQuitWhenAllWindowsClosed(platform: NodeJS.Platform, isPackaged: boolean): boolean {
  return platform !== 'darwin' || !isPackaged
}

export function registerCleanupHandler(handler: CleanupFn): void {
  cleanupHandlers.push(handler)
  log.info(`Registered cleanup handler (total: ${cleanupHandlers.length})`)
}

export function addTimerHandle(handle: CleanupHandle): void {
  timerHandles.push(handle)
  log.info(`Registered timer handle (total: ${timerHandles.length})`)
}

async function runCleanupHandlers(): Promise<void> {
  if (!cleanupPromise) {
    cleanupPromise = (async () => {
      log.info(`Running ${cleanupHandlers.length} cleanup handlers...`)
      for (const handler of cleanupHandlers) {
        try {
          await handler()
        } catch (error) {
          log.error('Cleanup handler error:', error)
        }
      }
      log.info('All cleanup handlers completed')
    })()
  }

  await cleanupPromise
}

export function setupGracefulShutdown(): void {
  log.info('Setting up graceful shutdown handlers')

  let willQuit = false

  app.on('before-quit', (event) => {
    if (willQuit) {
      return
    }
    log.info('Before quit event received')
    event.preventDefault()

    willQuit = true
    runCleanupHandlers()
      .then(() => {
        app.quit()
      })
      .catch((error) => {
        log.error('Cleanup failed, forcing exit:', error)
        app.exit(1)
      })
  })

  app.on('will-quit', () => {
    log.info('App will quit')
  })

  process.on('SIGINT', () => {
    log.info('Received SIGINT')
    app.quit()
  })

  process.on('SIGTERM', () => {
    log.info('Received SIGTERM')
    app.quit()
  })

  process.on('message', (message) => {
    if (
      typeof message === 'object' &&
      message !== null &&
      'type' in message &&
      message.type === DEV_SHUTDOWN_MESSAGE
    ) {
      log.info('Received dev shutdown request')
      app.quit()
    }
  })

  log.info('Graceful shutdown handlers registered')
}

export async function closeAllTerminalSessions(): Promise<void> {
  log.info('Closing all terminal sessions...')
  await shutdownTerminalSessions()
}

export async function closeAllVoiceConnections(): Promise<void> {
  log.info('Closing all voice connections...')
  try {
    await voiceExecutor.stopSession()
    log.info('Voice connections closed')
  } catch (error) {
    log.error('Error closing voice connections:', error)
  }
}

export async function cleanupTimers(): Promise<void> {
  log.info('Cleaning up timers...')

  // Stop all registered timer handles exactly once
  for (const handle of timerHandles) {
    handle.stop()
  }
  timerHandles.length = 0
}

export async function closeDatabase(): Promise<void> {
  log.info('Closing database...')
  const state = getAppState()
  if (state.storage) {
    try {
      state.storage.close()
      log.info('Database closed')
    } catch (error) {
      log.error('Error closing database:', error)
    }
  }
}

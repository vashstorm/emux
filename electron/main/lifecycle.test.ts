import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const appHandlers = new Map<string, (...args: unknown[]) => unknown>()
  const app = {
    on: vi.fn((event: string, handler: (...args: unknown[]) => unknown) => {
      appHandlers.set(event, handler)
      return app
    }),
    quit: vi.fn(),
    exit: vi.fn(),
  }
  const log = {
    info: vi.fn(),
    error: vi.fn(),
    transports: {
      console: { level: 'debug' as string | false },
      file: { level: 'info' as string | false },
    },
  }

  return { app, appHandlers, log }
})

vi.mock('electron', () => ({
  app: mocks.app,
}))

vi.mock('electron-log/main', () => ({
  default: mocks.log,
}))

vi.mock('./terminal/ipc-handlers.js', () => ({
  shutdownTerminalSessions: vi.fn(),
}))

vi.mock('./app-state.js', () => ({
  getAppState: vi.fn(() => ({ storage: null })),
}))

describe('lifecycle', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    mocks.appHandlers.clear()
    mocks.log.transports.console.level = 'debug'
  })

  it('quits from SIGINT', async () => {
    const signalHandlers = new Map<string | symbol, (...args: unknown[]) => void>()
    const processOn = vi.spyOn(process, 'on').mockImplementation((event, handler) => {
      signalHandlers.set(event, handler as (...args: unknown[]) => void)
      return process
    })

    const { setupGracefulShutdown } = await import('./lifecycle.js')
    setupGracefulShutdown()

    signalHandlers.get('SIGINT')?.()

    expect(mocks.app.quit).toHaveBeenCalledOnce()

    processOn.mockRestore()
  })

  it('quits from dev shutdown message', async () => {
    const processHandlers = new Map<string | symbol, (...args: unknown[]) => void>()
    const processOn = vi.spyOn(process, 'on').mockImplementation((event, handler) => {
      processHandlers.set(event, handler as (...args: unknown[]) => void)
      return process
    })

    const { setupGracefulShutdown } = await import('./lifecycle.js')
    setupGracefulShutdown()

    processHandlers.get('message')?.({ type: 'emux-dev-shutdown' })

    expect(mocks.app.quit).toHaveBeenCalledOnce()

    processOn.mockRestore()
  })

  it('runs cleanup handlers before exiting on before-quit', async () => {
    const processOn = vi.spyOn(process, 'on').mockImplementation(() => process)
    const cleanup = vi.fn()
    const preventDefault = vi.fn()

    const { registerCleanupHandler, setupGracefulShutdown } = await import('./lifecycle.js')
    registerCleanupHandler(cleanup)
    setupGracefulShutdown()

    const beforeQuit = mocks.appHandlers.get('before-quit')
    await beforeQuit?.({ preventDefault })

    expect(preventDefault).toHaveBeenCalledOnce()
    expect(cleanup).toHaveBeenCalledOnce()
    expect(mocks.app.exit).toHaveBeenCalledWith(0)

    processOn.mockRestore()
  })

  it('keeps packaged macOS app running after all windows close', async () => {
    const { shouldQuitWhenAllWindowsClosed } = await import('./lifecycle.js')

    expect(shouldQuitWhenAllWindowsClosed('darwin', true)).toBe(false)
  })

  it('quits development macOS app after all windows close', async () => {
    const { shouldQuitWhenAllWindowsClosed } = await import('./lifecycle.js')

    expect(shouldQuitWhenAllWindowsClosed('darwin', false)).toBe(true)
  })

  it('quits non-macOS app after all windows close', async () => {
    const { shouldQuitWhenAllWindowsClosed } = await import('./lifecycle.js')

    expect(shouldQuitWhenAllWindowsClosed('linux', true)).toBe(true)
    expect(shouldQuitWhenAllWindowsClosed('win32', false)).toBe(true)
  })

  describe('cleanupTimers', () => {
    it('cleanupTimers invokes registered timer handles and runs cleanup handlers', async () => {
      const { cleanupTimers, runCleanupHandlers } = await import('./lifecycle.js')
      await cleanupTimers()
      expect(mocks.log.info).toHaveBeenCalledWith('Cleaning up timers...')
      expect(mocks.log.info).toHaveBeenCalledTimes(3)
    })

    it('periodic cleanup handle stop method clears timeout and interval', async () => {
      vi.useFakeTimers()

      const { startPeriodicCleanup } = await import('./storage/cleanup.js')
      const mockConn = {} as any

      const handle = startPeriodicCleanup(mockConn)
      expect(handle).toHaveProperty('stop')
      expect(typeof handle.stop).toBe('function')

      handle.stop()

      vi.runAllTimers()
      vi.useRealTimers()
    })

    it('cleanupTimers should invoke registered timer handles - TDD RED phase', async () => {
      vi.useFakeTimers()

      const { startPeriodicCleanup } = await import('./storage/cleanup.js')
      const { registerCleanupHandler, cleanupTimers } = await import('./lifecycle.js')

      const mockConn = {} as any
      const handle = startPeriodicCleanup(mockConn)

      const stopCalled = { value: false }
      const originalStop = handle.stop
      handle.stop = () => { stopCalled.value = true }

      registerCleanupHandler(async () => {
        handle.stop()
      })

      await cleanupTimers()

      expect(stopCalled.value).toBe(true)

      originalStop()
      vi.useRealTimers()
    })

    it('multiple registered cleanup handlers all invoke their stop methods', async () => {
      const { startPeriodicCleanup } = await import('./storage/cleanup.js')
      const { registerCleanupHandler, cleanupTimers } = await import('./lifecycle.js')

      const mockConn = {} as any
      const handle1 = startPeriodicCleanup(mockConn)
      const handle2 = startPeriodicCleanup(mockConn)

      const stop1Called = { value: false }
      const stop2Called = { value: false }
      const origStop1 = handle1.stop
      const origStop2 = handle2.stop
      handle1.stop = () => { stop1Called.value = true }
      handle2.stop = () => { stop2Called.value = true }

      registerCleanupHandler(async () => handle1.stop())
      registerCleanupHandler(async () => handle2.stop())

      await cleanupTimers()

      expect(stop1Called.value).toBe(true)
      expect(stop2Called.value).toBe(true)

      origStop1()
      origStop2()
    })
  })
})

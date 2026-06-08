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

    // Flush microtask queue so the async app.quit() in .then() resolves
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(preventDefault).toHaveBeenCalledOnce()
    expect(cleanup).toHaveBeenCalledOnce()
    expect(mocks.app.quit).toHaveBeenCalledOnce()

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
    it('cleanupTimers stops registered timer handles', async () => {
      const { cleanupTimers } = await import('./lifecycle.js')
      await cleanupTimers()
      expect(mocks.log.info).toHaveBeenCalledWith('Cleaning up timers...')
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

    it('cleanupTimers stops timer handles added via addTimerHandle', async () => {
      vi.useFakeTimers()

      const { startPeriodicCleanup } = await import('./storage/cleanup.js')
      const { addTimerHandle, cleanupTimers } = await import('./lifecycle.js')

      const mockConn = {} as any
      const handle = startPeriodicCleanup(mockConn)

      const stopCalled = { value: false }
      const originalStop = handle.stop
      handle.stop = () => { stopCalled.value = true }

      addTimerHandle(handle)
      await cleanupTimers()

      expect(stopCalled.value).toBe(true)

      originalStop()
      vi.useRealTimers()
    })

    it('cleanupTimers stops multiple timer handles', async () => {
      const { startPeriodicCleanup } = await import('./storage/cleanup.js')
      const { addTimerHandle, cleanupTimers } = await import('./lifecycle.js')

      const mockConn = {} as any
      const handle1 = startPeriodicCleanup(mockConn)
      const handle2 = startPeriodicCleanup(mockConn)

      const stop1Called = { value: false }
      const stop2Called = { value: false }
      const origStop1 = handle1.stop
      const origStop2 = handle2.stop
      handle1.stop = () => { stop1Called.value = true }
      handle2.stop = () => { stop2Called.value = true }

      addTimerHandle(handle1)
      addTimerHandle(handle2)
      await cleanupTimers()

      expect(stop1Called.value).toBe(true)
      expect(stop2Called.value).toBe(true)

      origStop1()
      origStop2()
    })
  })
})

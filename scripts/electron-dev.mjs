#!/usr/bin/env node

import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { createLogger, createServer as createViteServer, build as viteBuild } from 'vite'
import { resolveConfig } from 'electron-vite'
import colors from 'picocolors'

const require = createRequire(import.meta.url)
const logger = createLogger()

let electronProcess = null
let rendererServer = null
let shuttingDown = false
let forceKillTimer = null

function getElectronPath() {
  return require('electron')
}

function getElectronArgs() {
  const args = []
  const isDev = process.env.NODE_ENV_ELECTRON_VITE === 'development'

  if (process.env.REMOTE_DEBUGGING_PORT && isDev) {
    args.push(`--remote-debugging-port=${process.env.REMOTE_DEBUGGING_PORT}`)
  }
  if (process.env.V8_INSPECTOR_PORT && isDev) {
    args.push(`--inspect=${process.env.V8_INSPECTOR_PORT}`)
  }
  if (process.env.V8_INSPECTOR_BRK_PORT && isDev) {
    args.push(`--inspect-brk=${process.env.V8_INSPECTOR_BRK_PORT}`)
  }
  if (process.env.NO_SANDBOX === '1') {
    args.push('--no-sandbox')
  }
  if (process.env.ELECTRON_CLI_ARGS) {
    args.push(...JSON.parse(process.env.ELECTRON_CLI_ARGS))
  }

  return args
}

function startElectron() {
  const electronPath = getElectronPath()
  const entry = process.env.ELECTRON_ENTRY || '.'
  electronProcess = spawn(electronPath, [entry, ...getElectronArgs()], {
    detached: true,
    stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
  })

  return new Promise((resolve) => {
    electronProcess.once('close', (code, signal) => {
      if (forceKillTimer) {
        clearTimeout(forceKillTimer)
        forceKillTimer = null
      }
      electronProcess = null
      resolve({ code, signal })
    })
  })
}

async function buildMainAndPreload(config) {
  if (config.main) {
    await viteBuild(config.main)
    logger.info(colors.green('\nbuild the electron main process successfully'))
  }

  if (config.preload) {
    logger.info(colors.gray('\n-----\n'))
    await viteBuild(config.preload)
    logger.info(colors.green('\nbuild the electron preload files successfully'))
  }
}

async function startRenderer(config) {
  if (!config.renderer) {
    return null
  }

  logger.info(colors.gray('\n-----\n'))
  const server = await createViteServer(config.renderer)
  if (!server.httpServer) {
    throw new Error('HTTP server not available')
  }

  await server.listen()

  const serverConfig = server.config.server
  const protocol = serverConfig.https ? 'https:' : 'http:'
  const host = typeof serverConfig.host === 'string' && !['0.0.0.0', '::'].includes(serverConfig.host)
    ? serverConfig.host
    : 'localhost'
  const url = `${protocol}//${host}:${serverConfig.port}`

  process.env.ELECTRON_RENDERER_URL = url
  process.env.VITE_DEV_SERVER_URL = url

  const serverLogger = server.config.logger
  serverLogger.info(colors.green('dev server running for the electron renderer process at:\n'), {
    clear: !serverLogger.hasWarned,
  })
  server.printUrls()

  return server
}

async function stopRenderer() {
  if (rendererServer) {
    await rendererServer.close()
    rendererServer = null
  }
}

async function shutdown(signal) {
  if (shuttingDown) {
    return
  }
  shuttingDown = true

  if (electronProcess) {
    if (electronProcess.connected) {
      electronProcess.send({ type: 'emux-dev-shutdown' })
    }

    forceKillTimer = setTimeout(() => {
      if (!electronProcess || electronProcess.killed) {
        return
      }

      if (electronProcess.pid && process.platform !== 'win32') {
        process.kill(-electronProcess.pid, signal)
      } else {
        electronProcess.kill(signal)
      }
    }, 8000)
  }
}

async function main() {
  process.env.NODE_ENV_ELECTRON_VITE = 'development'

  process.on('SIGINT', () => {
    void shutdown('SIGINT')
  })
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM')
  })

  const resolved = await resolveConfig({}, 'serve', 'development')
  if (!resolved.config) {
    throw new Error('Failed to resolve electron-vite config')
  }

  await buildMainAndPreload(resolved.config)
  rendererServer = await startRenderer(resolved.config)

  logger.info(colors.green('\nstart electron app...\n'))
  const result = await startElectron()

  await stopRenderer()

  if (shuttingDown || result.signal) {
    process.exit(0)
  }
  process.exit(result.code ?? 0)
}

main().catch(async (error) => {
  await stopRenderer()
  logger.error(colors.red(`error during start dev server and electron app:\n${error.stack || error.message}`), {
    error,
  })
  process.exit(1)
})

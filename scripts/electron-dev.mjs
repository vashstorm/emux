#!/usr/bin/env node

import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { createLogger, createServer as createViteServer, build as viteBuild } from 'vite'
import { resolveConfig } from 'electron-vite'
import colors from 'picocolors'

const require = createRequire(import.meta.url)
const logger = createLogger()

let electronProcess = null
let rendererServer = null
let shuttingDown = false
let forceKillTimer = null

const MICROPHONE_USAGE_DESCRIPTION = 'Emux uses the microphone for local voice control with the AI Assistant.'
const DEV_BUNDLE_IDENTIFIER = 'dev.tshouse.emux.dev'
const DEV_BUNDLE_NAME = 'Emux Dev'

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

function getElectronAppPath(electronPath) {
  const marker = '.app/Contents/MacOS/'
  const markerIndex = electronPath.indexOf(marker)
  if (markerIndex === -1) {
    return null
  }

  return electronPath.slice(0, markerIndex + '.app'.length)
}

function runPlistBuddy(plistPath, command) {
  return spawnSync('/usr/libexec/PlistBuddy', ['-c', command, plistPath], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

function setPlistString(plistPath, key, value) {
  if (readPlistString(plistPath, key) === value) {
    return false
  }

  const escapedValue = value.replaceAll('"', '\\"')
  const setResult = runPlistBuddy(plistPath, `Set :${key} "${escapedValue}"`)
  if (setResult.status === 0) {
    return true
  }

  const addResult = runPlistBuddy(plistPath, `Add :${key} string "${escapedValue}"`)
  if (addResult.status !== 0) {
    const message = addResult.stderr || setResult.stderr || `failed to update ${key}`
    throw new Error(message.trim())
  }

  return true
}

function readPlistString(plistPath, key) {
  const result = runPlistBuddy(plistPath, `Print :${key}`)
  return result.status === 0 ? result.stdout.trim() : null
}

function adHocSignApp(appPath) {
  const result = spawnSync('codesign', ['--force', '--deep', '--sign', '-', appPath], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  if (result.status !== 0) {
    const message = result.stderr || result.stdout || 'codesign failed'
    throw new Error(message.trim())
  }
}

function copyAppBundle(sourceAppPath, devAppPath) {
  const result = spawnSync('ditto', [sourceAppPath, devAppPath], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  if (result.status !== 0) {
    const message = result.stderr || result.stdout || 'ditto failed'
    throw new Error(message.trim())
  }
}

function registerLaunchServicesApp(appPath) {
  const result = spawnSync(
    '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister',
    ['-f', appPath],
    {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  )

  if (result.status !== 0) {
    const message = result.stderr || result.stdout || 'LaunchServices registration failed'
    throw new Error(message.trim())
  }
}

function shouldRefreshDevApp(sourceAppPath, devAppPath) {
  if (!existsSync(devAppPath)) {
    return true
  }

  try {
    const sourceExecutable = join(sourceAppPath, 'Contents', 'MacOS', 'Electron')
    const devExecutable = join(devAppPath, 'Contents', 'MacOS', 'Electron')
    const helperPlist = join(devAppPath, 'Contents', 'Frameworks', 'Electron Helper.app', 'Contents', 'Info.plist')
    const helperIdentifier = readPlistString(helperPlist, 'CFBundleIdentifier')
    return statSync(sourceExecutable).mtimeMs > statSync(devExecutable).mtimeMs ||
      helperIdentifier !== 'com.github.Electron.helper'
  } catch {
    return true
  }
}

function prepareMacOSDevelopmentApp(electronPath) {
  if (process.platform !== 'darwin') {
    return { executablePath: electronPath, appPath: null }
  }

  const sourceAppPath = getElectronAppPath(electronPath)
  if (!sourceAppPath) {
    logger.warn(colors.yellow('Could not locate Electron.app for macOS microphone usage description'))
    return { executablePath: electronPath, appPath: null }
  }

  const devAppPath = join(process.cwd(), 'out', `${DEV_BUNDLE_NAME}.app`)
  if (shouldRefreshDevApp(sourceAppPath, devAppPath)) {
    rmSync(devAppPath, { recursive: true, force: true })
    mkdirSync(join(process.cwd(), 'out'), { recursive: true })
    copyAppBundle(sourceAppPath, devAppPath)
  }

  const plistPath = join(devAppPath, 'Contents', 'Info.plist')
  if (!existsSync(plistPath)) {
    logger.warn(colors.yellow(`Electron Info.plist not found: ${plistPath}`))
    return { executablePath: electronPath, appPath: null }
  }

  const updated = [
    setPlistString(plistPath, 'CFBundleIdentifier', DEV_BUNDLE_IDENTIFIER),
    setPlistString(plistPath, 'CFBundleName', DEV_BUNDLE_NAME),
    setPlistString(plistPath, 'CFBundleDisplayName', DEV_BUNDLE_NAME),
    setPlistString(plistPath, 'NSMicrophoneUsageDescription', MICROPHONE_USAGE_DESCRIPTION),
  ].some(Boolean)

  if (updated) {
    adHocSignApp(devAppPath)
    logger.info(colors.green('updated Electron dev app identity and microphone permission metadata'))
  }

  registerLaunchServicesApp(devAppPath)
  return { executablePath: join(devAppPath, 'Contents', 'MacOS', 'Electron'), appPath: devAppPath }
}

function startElectron() {
  const electronApp = prepareMacOSDevelopmentApp(getElectronPath())
  const entry = process.env.ELECTRON_ENTRY || '.'
  electronProcess = spawn(electronApp.executablePath, [entry, ...getElectronArgs()], {
    detached: true,
    stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
  })

  return new Promise((resolve) => {
    let resolved = false
    const cleanup = (code, signal) => {
      if (resolved) return
      resolved = true
      if (forceKillTimer) {
        clearTimeout(forceKillTimer)
        forceKillTimer = null
      }
      electronProcess = null
      resolve({ code, signal })
    }
    electronProcess.once('close', cleanup)
    electronProcess.once('exit', cleanup)
  })
}

function requestElectronQuit() {
  if (electronProcess?.connected) {
    electronProcess.send({ type: 'emux-dev-shutdown' })
  }
}

function forceKillElectron(signal) {
  if (!electronProcess || electronProcess.killed) {
    return
  }

  if (electronProcess.pid && process.platform !== 'win32') {
    process.kill(-electronProcess.pid, signal)
  } else {
    electronProcess.kill(signal)
  }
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
    requestElectronQuit()

    forceKillTimer = setTimeout(() => {
      forceKillElectron(signal)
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

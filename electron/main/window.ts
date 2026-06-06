import { BrowserWindow, app } from 'electron'
import { join } from 'path'
import log from 'electron-log/main'

const isDev = !app.isPackaged

function isAllowedRendererOrigin(origin?: string): boolean {
  if (!origin) {
    return false
  }

  try {
    const url = new URL(origin)
    if (url.protocol === 'file:') {
      return true
    }

    const isLocalDevHost =
      url.hostname === 'localhost' ||
      url.hostname === '127.0.0.1' ||
      url.hostname === '::1' ||
      url.hostname === '[::1]'

    return isDev && isLocalDevHost && (url.protocol === 'http:' || url.protocol === 'https:')
  } catch {
    return false
  }
}

function isAudioOnlyRequest(mediaTypes?: string[]): boolean {
  return mediaTypes !== undefined && mediaTypes.length > 0 && mediaTypes.every((mediaType) => mediaType === 'audio')
}

export function createMainWindow(): BrowserWindow {
  log.info('Creating main window')

  const mainWindow = new BrowserWindow({
    title: 'Emux',
    width: 1000,
    height: 720,
    minWidth: 760,
    minHeight: 520,
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      experimentalFeatures: false,
    },
    backgroundColor: '#1e1e1e',
    show: false,
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
    log.info('Main window shown')
  })

  if (isDev) {
    const devServerUrl = process.env.VITE_DEV_SERVER_URL
    if (devServerUrl) {
      log.info(`Loading dev server: ${devServerUrl}`)
      mainWindow.loadURL(devServerUrl)
    } else {
      log.warn('VITE_DEV_SERVER_URL not set, falling back to localhost:5173')
      mainWindow.loadURL('http://localhost:5173')
    }
  } else {
    const prodPath = join(__dirname, '../../web/dist/index.html')
    log.info(`Loading production file: ${prodPath}`)
    mainWindow.loadFile(prodPath)
  }

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
    log.error(`Failed to load: ${errorCode} - ${errorDescription}`)
  })

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    log.error(`Renderer process gone, reason: ${details.reason}`)
  })

  mainWindow.webContents.session.setPermissionCheckHandler((webContents, permission, _requestingOrigin, details) => {
    if (webContents !== mainWindow.webContents || permission !== 'media') {
      return false
    }

    return details.mediaType === 'audio' && isAllowedRendererOrigin(details.securityOrigin ?? details.requestingUrl)
  })

  mainWindow.webContents.session.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const mediaDetails = details as { mediaTypes?: string[]; securityOrigin?: string }
    if (
      webContents === mainWindow.webContents &&
      permission === 'media' &&
      isAudioOnlyRequest(mediaDetails.mediaTypes) &&
      isAllowedRendererOrigin(mediaDetails.securityOrigin ?? webContents.getURL())
    ) {
      callback(true)
      return
    }

    callback(false)
  })

  log.info('Main window created with security hardening')
  return mainWindow
}

import { app, BrowserWindow } from 'electron'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.join(__dirname, '..')

app.whenReady().then(async () => {
  console.log('Generating app icon from SVG...')
  
  const svgPath = path.join(rootDir, 'web/public/favicon.svg')
  if (!fs.existsSync(svgPath)) {
    console.error(`SVG file not found at: ${svgPath}`)
    app.quit()
    process.exit(1)
  }

  const svgContent = fs.readFileSync(svgPath, 'utf8')
  
  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <style>
    html, body {
      margin: 0;
      padding: 0;
      width: 1024px;
      height: 1024px;
      background: transparent !important;
      overflow: hidden;
    }
    svg {
      width: 1024px;
      height: 1024px;
      display: block;
    }
  </style>
</head>
<body>
  ${svgContent}
</body>
</html>
`

  const win = new BrowserWindow({
    width: 1024,
    height: 1024,
    show: false,
    frame: false,
    transparent: true,
    enableLargerThanScreen: true,
    webPreferences: {
      offscreen: true,
      nodeIntegration: false,
      contextIsolation: true
    }
  })

  // Load the HTML content as a data URL
  const dataUrl = 'data:text/html;charset=utf-8,' + encodeURIComponent(htmlContent)
  await win.loadURL(dataUrl)

  // Give Chromium a brief moment to render the SVG elements and gradients
  setTimeout(async () => {
    try {
      const image = await win.webContents.capturePage()
      const pngBuffer = image.toPNG()
      
      const buildDir = path.join(rootDir, 'build')
      if (!fs.existsSync(buildDir)) {
        fs.mkdirSync(buildDir, { recursive: true })
      }
      
      const iconPath = path.join(buildDir, 'icon.png')
      fs.writeFileSync(iconPath, pngBuffer)
      console.log(`Successfully generated transparent app icon at: ${iconPath}`)
      app.quit()
    } catch (err) {
      console.error('Failed to capture page:', err)
      app.quit()
      process.exit(1)
    }
  }, 1000)
})

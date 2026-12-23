import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'

export default function createWindow(): void {
  const window = new BrowserWindow({
    width: 1000,
    height: 760,
    minWidth: 640,
    minHeight: 580,
    title: 'Resume Controller',
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  window.on('close', () => {
    window.webContents.once('will-prevent-unload', () => window.webContents.send('closeRequested'))
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => {
    if (event.url !== window.webContents.getURL()) event.preventDefault()
  })
  const devURL = process.env.ELECTRON_RENDERER_URL
  const loading =
    !app.isPackaged && devURL
      ? window.loadURL(devURL)
      : window.loadFile(join(import.meta.dirname, '../renderer/index.html'))
  loading.catch((error) => {
    console.error('앱 화면을 불러오지 못했습니다:', error)
  })
}

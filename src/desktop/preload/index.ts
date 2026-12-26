import { ipcRenderer } from 'electron'
import { exposeElectronTRPC } from 'electron-trpc/preload'

exposeElectronTRPC()

ipcRenderer.on('closeRequested', () => window.dispatchEvent(new Event('closeRequested')))

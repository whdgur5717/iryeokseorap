import { app, BrowserWindow } from 'electron'
import { createIPCHandler } from 'electron-trpc/main'
import { TRPCError } from '@trpc/server'
import workspace from '../../../native/workspace.node'
import { router } from './trpc/router'
import createWindow from './window'

app.setName('이력서랍')

app
  .whenReady()
  .then(() => {
    const workspaces = new workspace.Workspaces(app.getPath('userData'))
    createIPCHandler({
      router,
      preload: false,
      createContext({ event }) {
        const window = BrowserWindow.fromWebContents(event.sender)
        if (!window || event.senderFrame !== event.sender.mainFrame) {
          throw new TRPCError({ code: 'FORBIDDEN' })
        }
        return { window, workspaces }
      },
    })
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
  .catch((error) => {
    console.error('앱을 시작하지 못했습니다:', error)
    app.quit()
  })

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

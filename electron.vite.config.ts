import { resolve } from 'node:path'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: { build: { rollupOptions: { input: resolve('src/desktop/main/index.ts') } } },
  preload: {
    build: {
      rollupOptions: {
        input: resolve('src/desktop/preload/index.ts'),
        output: { format: 'cjs', entryFileNames: 'index.cjs' },
      },
    },
  },
  renderer: {
    root: 'src/desktop/renderer',
    plugins: [tanstackRouter(), react()],
    server: { host: '127.0.0.1', port: 5173, strictPort: true },
    build: { rollupOptions: { input: resolve('src/desktop/renderer/index.html') } },
  },
})

import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    build: {
      rollupOptions: { external: ['better-sqlite3', 'ffmpeg-static'] }
    }
  },
  preload: {
    build: {
      rollupOptions: { input: resolve('src/main/preload/index.ts') }
    }
  },
  renderer: {
    server: { host: '127.0.0.1' },
    resolve: {
      alias: { '@renderer': resolve('src/renderer/src') }
    },
    plugins: [
      react(),
      {
        name: 'arch-studio-local-dev-csp',
        apply: 'serve',
        config: () => ({ html: { cspNonce: 'archstudio-local-development' } }),
        transformIndexHtml: (html) =>
          html
            .replace("script-src 'self'", "script-src 'self' 'nonce-archstudio-local-development'")
            .replace("connect-src 'self'", "connect-src 'self' ws://127.0.0.1:*")
      }
    ]
  }
})

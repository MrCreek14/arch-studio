import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

function emitStandaloneBundle(): Plugin {
  return {
    name: 'archstudio-standalone-output',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const htmlAsset = bundle['index.html']
      if (!htmlAsset || htmlAsset.type !== 'asset') return
      let html = String(htmlAsset.source)
      // 移除 crossorigin 属性并确保数据注入占位符完整保留
      html = html.replace(/\s+crossorigin(?:="[^"]*")?/gi, '')
      if (!html.includes('/*__ARCH_PAYLOAD_PLACEHOLDER__*/ null')) {
        html = html.replace(
          'window.__ARCH_PAYLOAD__=null',
          'window.__ARCH_PAYLOAD__=/*__ARCH_PAYLOAD_PLACEHOLDER__*/ null'
        )
      }
      delete bundle['index.html']
      this.emitFile({
        type: 'asset',
        fileName: 'standalone-player.html',
        source: html
      })
    }
  }
}

export default defineConfig({
  root: resolve(__dirname),
  base: './',
  plugins: [react(), viteSingleFile(), emitStandaloneBundle()],
  build: {
    outDir: resolve(__dirname, '../../resources'),
    emptyOutDir: false,
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false
  }
})

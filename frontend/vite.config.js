import { homeHtml } from './src/components/public/homeContent.js'
import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [{ name: 'public-home-html', transformIndexHtml: html => html.replace('<!--PUBLIC_HOME-->', homeHtml) }],
  server: {
    port: 5173,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp'
    },
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true
      },
      '/templates': {
        target: 'http://localhost:8000',
        changeOrigin: true
      },
      '/sitemap.xml': {
        target: 'http://localhost:8000',
        changeOrigin: true
      },
      '/robots.txt': {
        target: 'http://localhost:8000',
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      input: {
        home: fileURLToPath(new URL('./index.html', import.meta.url)),
        digitalDownloads: fileURLToPath(new URL('./guides/etsy-digital-downloads/index.html', import.meta.url)),
      },
      onwarn(warning, warn) {
        if (warning.code === 'EVAL') return
        warn(warning)
      }
    }
  }
})

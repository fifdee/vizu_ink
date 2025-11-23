import { defineConfig } from 'vite'
import legacy from '@vitejs/plugin-legacy'

export default defineConfig({
  plugins: [
    // legacy({
    //   targets: ['defaults', 'not IE 11']
    // })
  ],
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
      }
    }
  },
  resolve: {
    alias: [
      { find: /^onnxruntime-web/, replacement: '/src/utils/onnx-shim.js' }
    ]
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      external: [/^onnxruntime-web/],
      output: {
        globals: (id) => {
          if (id.match(/^onnxruntime-web/)) {
            return 'ort'
          }
        }
      },
      onwarn(warning, warn) {
        if (warning.code === 'EVAL') return
        warn(warning)
      }
    }
  },
  optimizeDeps: {
    exclude: ['@xenova/transformers']
  }
})

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// `vite build --mode replay` → dist-replay/: the read-only web replay. Its data (scripts/export-replay.py
// output in replay-public/) is copied in after the build by the build:replay script.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: './',
  define: { 'import.meta.env.VITE_REPLAY': JSON.stringify(mode === 'replay' ? '1' : '') },
  build: {
    outDir: mode === 'replay' ? 'dist-replay' : '../host/stuntdouble/static', // static/ is served by `sd serve`
    emptyOutDir: true,
  },
  server: {
    proxy: { '/api': { target: 'http://127.0.0.1:8357', changeOrigin: true } },
  },
}))

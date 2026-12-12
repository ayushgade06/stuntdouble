import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// `vite --mode replay` / `vite build --mode replay` → the read-only web replay. Its data (scripts/export-replay.py
// output in replay-public/) is served as the public dir, so dev and the dist-replay build read the same snapshot.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: './',
  publicDir: mode === 'replay' ? 'replay-public' : 'public',
  define: { 'import.meta.env.VITE_REPLAY': JSON.stringify(mode === 'replay' ? '1' : '') },
  build: {
    outDir: mode === 'replay' ? 'dist-replay' : '../host/stuntdouble/static', // static/ is served by `sd serve`
    emptyOutDir: true,
  },
  server: {
    // docs/ (bench results, the codelab) is imported with ?raw so the UI renders the repo's own documents.
    fs: { allow: ['..'] },
    proxy: { '/api': { target: 'http://127.0.0.1:8357', changeOrigin: true } },
  },
}))

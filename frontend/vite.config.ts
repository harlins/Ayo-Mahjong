import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const backend = process.env.BACKEND_PORT ?? '8765'
// Must match the backend's BASE_PATH (default /mahjong).
const base = '/' + (process.env.BASE_PATH ?? '/mahjong').replace(/^\/+|\/+$/g, '')
const basePrefix = base === '/' ? '' : base

// `vite build --mode standalone` (npm run build:standalone): the game runs fully in the browser (the engine is
// in src/engine), so the output in dist-standalone/ is plain static files with relative paths that work from any
// folder of any web host, or straight from disk.
export default defineConfig(({ mode }) =>
  mode === 'standalone'
    ? {
        base: './',
        plugins: [react()],
        define: { 'import.meta.env.VITE_STANDALONE': JSON.stringify('1') },
        // one ~520 kB bundle (167 kB gzip) is fine for a game page
        build: { outDir: 'dist-standalone', emptyOutDir: true, chunkSizeWarningLimit: 800 },
      }
    : {
        base: basePrefix + '/',
        plugins: [react()],
        server: {
          port: 5173,
          proxy: {
            [`${basePrefix}/api`]: `http://127.0.0.1:${backend}`,
            [`${basePrefix}/ws`]: { target: `ws://127.0.0.1:${backend}`, ws: true },
          },
        },
      },
)

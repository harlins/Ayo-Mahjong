import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const backend = process.env.BACKEND_PORT ?? '8765'
// Must match the backend's BASE_PATH (default /mahjong).
const base = '/' + (process.env.BASE_PATH ?? '/mahjong').replace(/^\/+|\/+$/g, '')
const basePrefix = base === '/' ? '' : base

export default defineConfig({
  base: basePrefix + '/',
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      [`${basePrefix}/api`]: `http://127.0.0.1:${backend}`,
      [`${basePrefix}/ws`]: { target: `ws://127.0.0.1:${backend}`, ws: true },
    },
  },
})

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

/** The web app manifest (installable PWA). start_url and scope are relative to the manifest, so the same file
 * works under /mahjong/ and /mahjong/ts/; the dev build gets its own name and id, so it installs apart from the
 * live game. */
function manifest(standalone: boolean, dev = false): Plugin {
  return {
    name: 'web-manifest',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.webmanifest',
        source: JSON.stringify(
          {
            id: dev ? './?app=dev' : './',
            name: dev ? 'Ayo Mahjong! (dev)' : 'Ayo Mahjong!',
            short_name: dev ? 'Mahjong dev' : 'Ayo Mahjong',
            description: 'Joker Mahjong Indonesia: you against three bots.',
            start_url: './',
            scope: './',
            display: 'standalone',
            orientation: 'any',
            background_color: '#164f30',
            theme_color: '#164f30',
            icons: [
              { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
              { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
              { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
              { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
            ],
          },
          null,
          2,
        ),
      })
    },
  }
}

const backend = process.env.BACKEND_PORT ?? '8765'
// Must match the backend's BASE_PATH (default /mahjong).
const base = '/' + (process.env.BASE_PATH ?? '/mahjong').replace(/^\/+|\/+$/g, '')
const basePrefix = base === '/' ? '' : base
// the build's time, sent with the usage statistics so they show which version people run
const build = { __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16)) }

// `vite build --mode standalone` (npm run build:standalone): the game runs fully in the browser (the engine is
// in src/engine), so the output in dist-standalone/ is plain static files with relative paths that work from any
// folder of any web host, or straight from disk.
// `--mode standalone-dev` (npm run build:dev, in the development worktree): the same standalone build, named
// "(dev)" so it installs apart from the live one; served at /mahjong/ts-dev/.
export default defineConfig(({ mode }) =>
  mode === 'standalone' || mode === 'standalone-dev'
    ? {
        base: './',
        plugins: [react(), manifest(true, mode === 'standalone-dev')],
        define: { 'import.meta.env.VITE_STANDALONE': JSON.stringify('1'), ...build },
        // one ~520 kB bundle (167 kB gzip) is fine for a game page
        build: { outDir: 'dist-standalone', emptyOutDir: true, chunkSizeWarningLimit: 800 },
      }
    : {
        base: basePrefix + '/',
        plugins: [react(), manifest(false)],
        define: build,
        server: {
          port: 5173,
          proxy: {
            [`${basePrefix}/api`]: `http://127.0.0.1:${backend}`,
            [`${basePrefix}/ws`]: { target: `ws://127.0.0.1:${backend}`, ws: true },
          },
        },
      },
)

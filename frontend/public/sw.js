// Service worker: installable app, instant start, updates in the background.
//
// Every open (and every time the app comes back to the foreground) the page is served at once from the cache,
// while the worker asks the server for index.html in the background. When it changed (a new build: new hashed
// JS/CSS names), the worker first downloads every file the new page needs, then swaps the cached page and tells
// the open pages, which offer a reload; otherwise the new version simply shows on the next open. The cached page
// is only replaced once all of its files are cached, so it always works offline too.
// The API and the WebSocket are never touched.
const CACHE = 'mahjong-v2'
const scopePath = new URL(self.registration.scope).pathname
let checking = null

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k)
      await self.clients.claim()
      await checkForUpdate() // cache the page and its files now, so the next open is instant and works offline
    })(),
  )
})

/** The build files a page loads: ./assets/x.js, /mahjong/assets/x.css, ... as absolute URLs. */
function assetsOf(html) {
  const out = new Set()
  for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const u = new URL(m[1], self.registration.scope)
    if (u.origin === location.origin && u.pathname.startsWith(scopePath)) out.add(u.href)
  }
  return [...out]
}

/** Fetch index.html; when it differs from the cached one, cache all its files, then the page itself. */
function checkForUpdate() {
  checking ??= (async () => {
    try {
      const cache = await caches.open(CACHE)
      const res = await fetch(scopePath, { cache: 'no-cache' })
      if (!res.ok) return
      const html = await res.clone().text()
      const old = await cache.match(scopePath)
      const oldHtml = old ? await old.text() : null
      if (html === oldHtml) return
      const files = assetsOf(html)
      await Promise.all(
        files.map(async (f) => {
          if (await cache.match(f)) return
          const r = await fetch(f, { cache: 'no-cache' })
          if (!r.ok) throw new Error(`${f}: ${r.status}`)
          await cache.put(f, r)
        }),
      )
      await cache.put(scopePath, res)
      // drop the old build's hashed files (open pages already have theirs loaded)
      const keep = new Set(files)
      for (const req of await cache.keys()) if (req.url.includes('/assets/') && !keep.has(req.url)) await cache.delete(req)
      if (oldHtml !== null) for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ type: 'update-ready' })
    } catch {
      // offline or a half-deployed build: try again next time
    } finally {
      checking = null
    }
  })()
  return checking
}

self.addEventListener('message', (e) => {
  if (e.data?.type === 'check-update') e.waitUntil(checkForUpdate())
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin || !url.pathname.startsWith(scopePath)) return
  if (/\/(api|ws)\//.test(url.pathname.slice(scopePath.length - 1))) return
  if (req.mode === 'navigate') {
    // only this app's own page: a deeper folder may be another app (/mahjong/ts/ under /mahjong/)
    if (url.pathname !== scopePath && url.pathname !== scopePath + 'index.html') return
    e.respondWith(
      (async () => {
        const cache = await caches.open(CACHE)
        const hit = await cache.match(scopePath)
        if (hit) {
          e.waitUntil(checkForUpdate())
          return hit
        }
        // first visit: straight from the network, and cache the page with its files for next time
        const res = await fetch(req)
        if (res.ok) e.waitUntil(checkForUpdate())
        return res
      })(),
    )
    return
  }
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      const hit = await cache.match(req)
      if (hit) {
        // hashed build files never change; icons and the manifest are refreshed quietly
        if (!url.pathname.includes('/assets/'))
          e.waitUntil(fetch(req).then((r) => (r.ok ? cache.put(req, r) : undefined)).catch(() => undefined))
        return hit
      }
      const res = await fetch(req)
      if (res.ok && url.pathname.includes('/assets/')) void cache.put(req, res.clone())
      return res
    })(),
  )
})

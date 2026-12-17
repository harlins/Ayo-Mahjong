// Service worker: makes the game installable and lets it start without a network after the first visit.
// Pages: network first (a new build shows at once), the cached copy when offline. Hashed build assets: cache
// first (their names change with every build). Everything else in scope (icons, manifest): cached copy at once,
// refreshed in the background. The API and the WebSocket are never touched.
const CACHE = 'mahjong-v1'

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k)
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  const scope = new URL(self.registration.scope).pathname
  if (url.origin !== location.origin || !url.pathname.startsWith(scope)) return
  if (/\/(api|ws)\//.test(url.pathname.slice(scope.length - 1))) return
  if (req.mode === 'navigate') {
    e.respondWith(
      (async () => {
        const cache = await caches.open(CACHE)
        try {
          const res = await fetch(req)
          if (res.ok) await cache.put(scope, res.clone())
          return res
        } catch {
          return (await cache.match(scope)) ?? Response.error()
        }
      })(),
    )
    return
  }
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      const hit = await cache.match(req)
      const refresh = fetch(req).then((res) => {
        if (res.ok) void cache.put(req, res.clone())
        return res
      })
      if (hit) {
        if (!url.pathname.includes('/assets/')) e.waitUntil(refresh.catch(() => undefined))
        return hit
      }
      return refresh
    })(),
  )
})

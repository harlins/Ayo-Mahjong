import { useSyncExternalStore } from 'react'
import { framed } from './install'

/**
 * Offline limit: every New game first tries to reach the server the app came from. Each failure counts; after
 * LIMIT games in a row without reaching it the game is locked until it gets through again (then the count
 * starts over). Not applied inside another page's frame (an embed has no server of its own to reach).
 * This is a client-side rule: clearing the site's data resets it.
 */
export const LIMIT = 10
const KEY = 'jmi.offlineGames'

const read = () => {
  const n = Number(localStorage.getItem(KEY) ?? 0)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}
let failed = read()
const listeners = new Set<() => void>()
const setFailed = (n: number) => {
  failed = n
  localStorage.setItem(KEY, String(n))
  listeners.forEach((f) => f())
}

/** Any answer from the server counts as reached (the service worker never answers a HEAD request). */
export async function reachServer(timeoutMs = 5000): Promise<boolean> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    await fetch(`${import.meta.env.BASE_URL}manifest.webmanifest?ping=${Date.now()}`, { method: 'HEAD', cache: 'no-store', signal: ctl.signal })
    return true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

/** Before a new game: true when it may start. */
export async function checkBeforeGame(): Promise<boolean> {
  if (framed()) return true
  if (await reachServer()) {
    if (failed) setFailed(0)
    return true
  }
  setFailed(failed + 1)
  return failed < LIMIT
}

/** Locked: try again (the lock screen's button, coming back online). */
export async function retryServer(): Promise<boolean> {
  const ok = await reachServer()
  if (ok) setFailed(0)
  return ok
}

const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
/** Games started in a row without reaching the server. */
export const useOfflineGames = () => useSyncExternalStore(subscribe, () => (framed() ? 0 : failed))

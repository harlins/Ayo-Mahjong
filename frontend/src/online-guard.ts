import { useSyncExternalStore } from 'react'
import { framed } from './install'
import { sendStats, type StatsExtra } from './stats'

/**
 * Offline limit: every New game first tries to reach the server (the usage-statistics call). LIMIT games in a row
 * can start without reaching it; the next one is refused and the game stays locked until it gets through again
 * (then the count starts over). A game already running is never interrupted. Taking the server down for good is
 * how the game can be retired. Not applied inside another page's frame (an embed has no server of its own to reach).
 * This is a client-side rule: clearing the site's data resets it.
 */
export const LIMIT = 10
const KEY = 'jmi.offlineGames'

export const isLocked = (used: number) => used > LIMIT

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

/** Before a new game: true when it may start. */
export async function checkBeforeGame(game: StatsExtra = {}): Promise<boolean> {
  if (framed()) return true
  // the same call counts the game in the usage statistics (stats.ts)
  if (await sendStats('game', game)) {
    if (failed) setFailed(0)
    return true
  }
  setFailed(failed + 1)
  return !isLocked(failed)
}

/** Locked: try again (the lock screen's button, coming back online). */
export async function retryServer(): Promise<boolean> {
  const ok = await sendStats('open')
  if (ok) setFailed(0)
  return ok
}

const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
/** Games started in a row without reaching the server. */
export const useOfflineGames = () => useSyncExternalStore(subscribe, () => (framed() ? 0 : failed))

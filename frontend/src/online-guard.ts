import { useSyncExternalStore } from 'react'
import { framed } from './install'
import { sendStats } from './stats'

/**
 * Offline limit: every New game first tries to reach the server the app came from (the usage-statistics call). Each failure counts; after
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

/** Before a new game: true when it may start. */
export async function checkBeforeGame(game: { ruleset?: string; mode?: string } = {}): Promise<boolean> {
  if (framed()) return true
  // the same call counts the game in the usage statistics (stats.ts)
  if (await sendStats('game', game)) {
    if (failed) setFailed(0)
    return true
  }
  setFailed(failed + 1)
  return failed < LIMIT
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

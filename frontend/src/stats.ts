import { deviceId } from './device'
import { framed, isIOS, isStandalone } from './install'

/**
 * Usage statistics (backend/app/server/stats.py): how many devices installed or play the game, and how
 * often. Sent: the random device id this browser keeps, the event, whether it runs as an installed app, the
 * platform (android / ios / desktop), the table and mode of a new game, and the build. Nothing personal.
 * Posted next to the page (./api/stats), so /mahjong/, /ts/ and /ts-dev/ are told apart. Not sent inside
 * another page's frame.
 */
export type StatsEvent = 'install' | 'open' | 'game'

const platform = () => (isIOS() ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : /Mobi/i.test(navigator.userAgent) ? 'other' : 'desktop')

/** true when the server answered (any answer: the offline limit only asks whether it is reachable). */
export async function sendStats(event: StatsEvent, extra: { ruleset?: string; mode?: string } = {}, timeoutMs = 5000): Promise<boolean> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    await fetch(`${import.meta.env.BASE_URL}api/stats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device: deviceId(), event, installed: isStandalone(), platform: platform(), version: __BUILD__, ...extra }),
      cache: 'no-store',
      keepalive: true,
      signal: ctl.signal,
    })
    return true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

if (typeof window !== 'undefined' && !framed()) {
  void sendStats('open')
  window.addEventListener('appinstalled', () => void sendStats('install'))
}

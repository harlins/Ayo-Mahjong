import { deviceId } from './device'
import type { HandRecord } from './types'
import { framed, isIOS, isStandalone } from './install'

/**
 * Usage statistics (backend/app/server/stats.py): how many devices installed or play the game, and how
 * often. Sent: the random device id this browser keeps, the event, whether it runs as an installed app, the
 * platform (android / ios / desktop), the table and mode of a new game, how many of its rounds were finished and
 * how each went (which seat won, the bots' levels), and the build. Nothing personal.
 * Posted next to the page (./api/stats): the development preview at demo.devoutsys.com/mahjong/. Not sent inside
 * another page's frame. Production on GitHub Pages, or any copy hosted elsewhere (no backend of its own), is built with VITE_STATS_URL, e.g.
 * https://demo.devoutsys.com/mahjong/ext/api/stats: it posts there as a plain-text body in no-cors mode, so the
 * server needs no CORS set-up and counts it by the page's host.
 */
const STATS_URL: string = import.meta.env.VITE_STATS_URL || `${import.meta.env.BASE_URL}api/stats`
const EXTERNAL = /^https?:/i.test(STATS_URL)
export type StatsEvent = 'install' | 'open' | 'game' | 'round'
export interface StatsExtra {
  ruleset?: string
  mode?: string
  /** a random id per game, so finished rounds can be linked to the game they belong to */
  game?: string
  /** rounds finished so far; done = the last round of a tournament */
  round?: number
  done?: boolean
  /** the bots' levels, seats 1-3 (you are seat 0): "easy,easy,hard" */
  levels?: string
  /** seats that won, "0" or "2,3"; empty for a draw */
  winners?: string
  zimo?: boolean
  /** the seat that threw the winning tile */
  loser?: number
  points?: number
  jokers?: boolean
  /** a finished tournament: the place of each seat, "2,1,4,3" */
  places?: string
}

/** How a finished round went, for the win rates: who won, how, and against which bots. */
export function roundResult(end: HandRecord, levels: string[], jokers: boolean, done: boolean): StatsExtra {
  const { winners, from_seat } = end.result
  return {
    levels: levels.slice(1, 4).join(','), winners: winners.map((w) => w.seat).join(','), jokers,
    ...(winners.length ? { zimo: winners[0].zimo, points: winners[0].points } : {}),
    ...(winners.length && from_seat !== null ? { loser: from_seat } : {}),
    // equal totals share the better place
    ...(done ? { places: end.scores.map((s) => 1 + end.scores.filter((x) => x > s).length).join(',') } : {}),
  }
}

const platform = () => (isIOS() ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : /Mobi/i.test(navigator.userAgent) ? 'other' : 'desktop')

/** true when the server answered (any answer: the offline limit only asks whether it is reachable). */
export async function sendStats(event: StatsEvent, extra: StatsExtra = {}, timeoutMs = 5000): Promise<boolean> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    await fetch(STATS_URL, {
      method: 'POST',
      headers: { 'Content-Type': EXTERNAL ? 'text/plain' : 'application/json' },
      ...(EXTERNAL ? { mode: 'no-cors' as const } : {}),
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

// Tile helpers; mirrors backend/app/engine/tiles.py
import type { Meld } from './types'

export const SUITS = ['M', 'P', 'S'] as const
export const WIND_CODES = ['E', 'S', 'W', 'N'] as const
export const WIND_ZH = ['東', '南', '西', '北']
export const WIND_EN = ['East', 'South', 'West', 'North']
export const WIND_ID = ['Timur', 'Selatan', 'Barat', 'Utara']

export function tileKind(id: number): number {
  return id < 136 ? Math.floor(id / 4) : 34 + (id - 136)
}

export function kindCode(k: number): string {
  if (k < 27) return `${(k % 9) + 1}${SUITS[Math.floor(k / 9)]}`
  if (k < 31) return WIND_CODES[k - 27]
  if (k < 34) return ['RD', 'GD', 'WD'][k - 31]
  if (k < 38) return `RF${k - 33}`
  return `BF${k - 37}`
}

export function kindName(k: number): string {
  if (k < 27) return `${(k % 9) + 1} ${['Characters', 'Dots', 'Bamboo'][Math.floor(k / 9)]}`
  if (k < 31) return `${WIND_EN[k - 27]} Wind`
  if (k < 34) return ['Red Dragon', 'Green Dragon', 'White Dragon'][k - 31]
  return `${k < 38 ? 'Red' : 'Black'} Flower ${((k - 34) % 4) + 1}`
}

export function sortTiles(ids: number[]): number[] {
  return [...ids].sort((a, b) => tileKind(a) - tileKind(b) || a - b)
}

type ScoreGroup = { type: string; kind: number; jokers: number }

/**
 * Split a winning hand's concealed tiles into the sets the score was counted with (pair first, then in
 * tile order), so 3-3 + 5-6-7 + 6-7-8 reads at a glance. Jokers fill the slots no natural tile covers.
 * Returns null when the groups do not account for every tile (e.g. 13 Orphans), so the caller can fall
 * back to the plain sorted hand.
 */
export function groupHand(tiles: number[], groups: ScoreGroup[], jokers: Set<number>): number[][] | null {
  const hand = groups.filter((g) => ['pair', 'pong', 'chow', 'jpair', 'jpong'].includes(g.type))
  if (hand.length === 0) return null
  const natural = new Map<number, number[]>()
  const wild: number[] = []
  for (const id of sortTiles(tiles)) {
    const k = tileKind(id)
    if (jokers.has(k)) wild.push(id)
    else natural.set(k, [...(natural.get(k) ?? []), id])
  }
  const needs = (g: ScoreGroup): number[] => {
    if (g.type === 'chow') return [g.kind, g.kind + 1, g.kind + 2]
    const n = g.type === 'pair' || g.type === 'jpair' ? 2 : 3
    return Array(n).fill(g.kind)
  }
  // pair first (seven pairs: all pairs), then by tile; pure-Joker sets last
  const isPair = (g: ScoreGroup) => (g.type === 'pair' || g.type === 'jpair' ? 0 : 1)
  const kindOrder = (g: ScoreGroup) => (g.kind < 0 ? 999 : g.kind)
  const out: number[][] = []
  for (const g of [...hand].sort((a, b) => isPair(a) - isPair(b) || kindOrder(a) - kindOrder(b) || a.type.localeCompare(b.type))) {
    const set: number[] = []
    for (const k of needs(g)) {
      const pool = k >= 0 ? natural.get(k) : undefined
      const id = pool?.length ? pool.shift() : wild.shift()
      if (id === undefined) return null
      set.push(id)
    }
    out.push(set)
  }
  if (wild.length > 0 || [...natural.values()].some((p) => p.length > 0)) return null
  return out
}

/** The open meld a discard would belong with: the 4th tile of a Pong (a Kong given away), or a tile of a Chow
 *  or the one that extends it (3-4-5 → 3, 4, 5, 2 or 6). Kongs are complete, so nothing matches them. */
export function meldMatch(melds: Meld[], k: number): Meld | null {
  for (const m of melds) {
    const kinds = m.tiles.map(tileKind)
    if (m.type === 'pong' && kinds.includes(k)) return m
    if (m.type === 'chow' && k < 27) {
      const lo = Math.min(...kinds), hi = Math.max(...kinds)
      const suit = Math.floor(lo / 9)
      if (Math.floor(k / 9) === suit && k >= lo - 1 && k <= hi + 1) return m
    }
  }
  return null
}

// Tile helpers; mirrors backend/app/engine/tiles.py
import type { Meld } from './types'

export const SUITS = ['M', 'P', 'S'] as const
export const WIND_CODES = ['E', 'S', 'W', 'N'] as const
export const WIND_ZH = ['東', '南', '西', '北']
export const WIND_EN = ['East', 'South', 'West', 'North']
export const WIND_ID = ['Timur', 'Selatan', 'Barat', 'Utara']

/** the Beginner table's own Joker tile (engine/tiles.ts) */
export const JOKER_KIND = 42

export function tileKind(id: number): number {
  return id < 136 ? Math.floor(id / 4) : id < 144 ? 34 + (id - 136) : JOKER_KIND
}

export function kindCode(k: number): string {
  if (k < 27) return `${(k % 9) + 1}${SUITS[Math.floor(k / 9)]}`
  if (k < 31) return WIND_CODES[k - 27]
  if (k < 34) return ['RD', 'GD', 'WD'][k - 31]
  if (k < 38) return `RF${k - 33}`
  if (k === JOKER_KIND) return 'JK'
  return `BF${k - 37}`
}

export function kindName(k: number): string {
  if (k < 27) return `${(k % 9) + 1} ${['Characters', 'Dots', 'Bamboo'][Math.floor(k / 9)]}`
  if (k < 31) return `${WIND_EN[k - 27]} Wind`
  if (k < 34) return ['Red Dragon', 'Green Dragon', 'White Dragon'][k - 31]
  if (k === JOKER_KIND) return 'Joker'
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

/** The open Pong a discard would belong with: its 4th tile, which could still make an added Kong. An exposed
 *  Chi (or Kong) can never take another tile, so nothing matches it. */
/** The concealed Pong (3 alike) or Kong-to-be (4 alike) in your hand that discarding `tile` would break, as
 *  its tile ids; null for a pair or a single. Jokers do not count (wild only when declaring a win). */
export function handSet(hand: number[], tile: number, jokerKinds: Set<number>): number[] | null {
  const k = tileKind(tile)
  if (k >= 34 || jokerKinds.has(k)) return null
  const same = hand.filter((x) => tileKind(x) === k)
  return same.length >= 3 ? same : null
}

/** A complete run in your concealed hand (three in a row, one suit) that discarding `tile` would break, as the
 *  three tile ids; null when there is none, or another copy of the tile keeps the run whole. Jokers do not count
 *  (they are wild only when declaring a win). Two neighbours alone are no run. */
export function handRun(hand: number[], tile: number, jokerKinds: Set<number>): number[] | null {
  const k = tileKind(tile)
  if (k >= 27 || jokerKinds.has(k)) return null
  const pick = (kind: number) => (kind === k ? tile : hand.find((x) => tileKind(x) === kind && !jokerKinds.has(kind)))
  if (hand.filter((x) => tileKind(x) === k).length > 1) return null
  const suit = Math.floor(k / 9)
  for (const lo of [k - 2, k - 1, k]) {
    if (lo < suit * 9 || lo + 2 >= suit * 9 + 9) continue
    const ids = [lo, lo + 1, lo + 2].map(pick)
    if (ids.every((x) => x !== undefined)) return ids as number[]
  }
  return null
}

export function meldMatch(melds: Meld[], k: number): Meld | null {
  return melds.find((m) => m.type === 'pong' && m.tiles.some((x) => tileKind(x) === k)) ?? null
}

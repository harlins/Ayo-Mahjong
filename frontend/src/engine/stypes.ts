/** Shared scoring types (ScoreItem, Meld, WinContext, ScoreResult), as in backend/app/engine/scoring.py. */

import { group, type Group } from './hand'

export interface ScoreItem {
  key: string
  points: number
  count: number
}

export const item = (key: string, points: number, count = 1): ScoreItem => ({ key, points, count })

export interface Meld {
  type: 'chow' | 'pong' | 'kong'
  kind: number
  tiles: number[]
  concealed: boolean
  from_seat: number | null
  added: boolean
}

export const meld = (type: Meld['type'], kind: number, tiles: number[], opts: Partial<Meld> = {}): Meld => ({
  type,
  kind,
  tiles,
  concealed: false,
  from_seat: null,
  added: false,
  ...opts,
})

export interface WinContext {
  concealed_kinds: number[]
  jokers: number
  melds: Meld[]
  flowers: number[]
  seat_wind: number
  prevalent_wind: number
  zimo: boolean
  replacement: boolean
  last_tile: boolean
  robbing_kong: boolean
  heavenly: boolean
  earthly: boolean
  win_kind: number | null
  win_visible: number
  last_discard: boolean
  replacement_kong: boolean
  kong_chain: number
  knitted: number[] | null
}

export function winContext(
  concealed_kinds: number[],
  jokers: number,
  melds: Meld[],
  flowers: number[],
  seat_wind: number,
  prevalent_wind: number,
  more: Partial<WinContext> = {},
): WinContext {
  return {
    concealed_kinds, jokers, melds, flowers, seat_wind, prevalent_wind,
    zimo: false, replacement: false, last_tile: false, robbing_kong: false, heavenly: false, earthly: false,
    win_kind: null, win_visible: 0, last_discard: false, replacement_kong: false, kong_chain: 0, knitted: null,
    ...more,
  }
}

export interface ScoreResult {
  items: ScoreItem[]
  total: number
  groups: Group[]
  capped: boolean
  instant: string | null
  /** What counts toward the minimum when it differs from the total (MCR: without flowers). */
  min_total: number | null
}

export const scoreResult = (items: ScoreItem[], total: number, groups: Group[], more: Partial<ScoreResult> = {}): ScoreResult => ({
  items, total, groups, capped: false, instant: null, min_total: null, ...more,
})

export const qualifying = (r: ScoreResult): number => (r.min_total == null ? r.total : r.min_total)

export function meldGroups(melds: Meld[]): Group[] {
  return melds.map((m) => group(m.type === 'chow' ? 'mchow' : m.type === 'pong' ? 'mpong' : 'kong', m.kind, 0, m.concealed))
}

export const sumPoints = (items: ScoreItem[]): number => items.reduce((a, i) => a + i.points, 0)

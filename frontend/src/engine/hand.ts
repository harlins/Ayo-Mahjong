/** Hand analysis with wild Jokers; a port of backend/app/engine/hand.py.
 *
 * needed(): the fewest tiles still missing for a standard hand (sets + pair) or seven pairs, Jokers filling gaps.
 * decompositions(): every way a complete hand splits into groups (for scoring).
 */

import { NUM_PLAY_KINDS } from './tiles'

const INF = 99

export interface Group {
  /** pong | chow | pair (concealed), jpong | jpair (Jokers only), mpong | mchow | kong (declared melds) */
  type: string
  kind: number
  jokers: number
  concealed: boolean
}

export const group = (type: string, kind: number, jokers = 0, concealed = true): Group => ({ type, kind, jokers, concealed })

// ------------------------------------------------------------------ needed()

type Table = Map<number, number> // key = sets * 2 + pairs (sets 0..4, pairs 0..1) -> missing tiles

const cache = new Map<string, Table>()

function merge(acc: Table, s: number, p: number, val: number): void {
  if (s > 4 || p > 1) return
  const key = s * 2 + p
  if (val < (acc.get(key) ?? INF)) acc.set(key, val)
}

function suitTable(counts: number[], chows: boolean): Table {
  const ck = counts.join('') + (chows ? 'c' : 'h')
  const hit = cache.get(ck)
  if (hit) return hit
  const i = counts.findIndex((c) => c > 0)
  const acc: Table = new Map()
  if (i < 0) {
    acc.set(0, 0)
    cache.set(ck, acc)
    return acc
  }
  const sub = (n: number[], ds: number, dp: number, miss: number) => {
    for (const [key, m] of suitTable(n, chows)) merge(acc, (key >> 1) + ds, (key & 1) + dp, m + miss)
  }
  const c = counts
  let n = [...c]
  n[i] -= 1
  sub(n, 0, 0, 0) // leave one copy unused
  for (const use of [3, 2, 1]) {
    if (c[i] >= use) {
      n = [...c]
      n[i] -= use
      sub(n, 1, 0, 3 - use)
    }
  }
  for (const use of [2, 1]) {
    if (c[i] >= use) {
      n = [...c]
      n[i] -= use
      sub(n, 0, 1, 2 - use)
    }
  }
  if (chows) {
    for (const start of [i - 2, i - 1, i]) {
      if (start < 0 || start + 2 > 8) continue
      n = [...c]
      let miss = 0
      for (let k = start; k < start + 3; k++) {
        if (k >= i && n[k] > 0) n[k] -= 1
        else miss += 1
      }
      if (miss < 3) sub(n, 1, 0, miss)
    }
  }
  if (cache.size > 200_000) cache.clear()
  cache.set(ck, acc)
  return acc
}

// The same table as a flat row (index = sets * 2 + pairs), found by a number instead of a string: the bots ask for
// this thousands of times per move.
const rows = new Map<number, Uint8Array>()

function suitRow(counts: number[], from: number, len: number): Uint8Array | null {
  let key = len === 1 ? 1 << 27 : 0
  let any = 0
  for (let i = 0; i < len; i++) {
    key |= counts[from + i] << (3 * i)
    any |= counts[from + i]
  }
  if (!any) return null // nothing of this suit: it adds nothing
  let row = rows.get(key)
  if (!row) {
    row = new Uint8Array(10).fill(INF)
    for (const [k, m] of suitTable(counts.slice(from, from + len), len > 1)) row[k] = m
    if (rows.size > 200_000) rows.clear()
    rows.set(key, row)
  }
  return row
}

function stdMissing(counts: number[], setsNeeded: number): number {
  let best = new Uint8Array(10).fill(INF)
  let next = new Uint8Array(10)
  best[0] = 0
  const size = 2 * (setsNeeded + 1)
  for (let t = 0; t < 10; t++) {
    const row = t < 3 ? suitRow(counts, 9 * t, 9) : suitRow(counts, 24 + t, 1)
    if (!row) continue
    next.fill(INF)
    for (let a = 0; a < size; a++) {
      const m = best[a]
      if (m >= INF) continue
      for (let b = 0; a + b < size; b++) {
        if (a & b & 1) continue // two pairs
        const v = m + row[b]
        if (v < next[a + b]) next[a + b] = v
      }
    }
    const swap = best
    best = next
    next = swap
  }
  let res = INF
  for (let k = 0; k < size; k++) if (best[k] < INF) res = Math.min(res, best[k] + 3 * (setsNeeded - (k >> 1)) + 2 * (1 - (k & 1)))
  return res
}

function pairsMissing(counts: number[]): number {
  let pairs = 0
  let singles = 0
  for (const c of counts) {
    pairs += Math.floor(c / 2)
    singles += c % 2
  }
  pairs = Math.min(pairs, 7)
  const needPairs = 7 - pairs
  const useSingles = Math.min(singles, needPairs)
  return useSingles + 2 * (needPairs - useSingles)
}

/** Tiles still missing (after using Jokers). counts: 34 play-kind counts of the non-Joker tiles. */
export function needed(counts: number[], jokers: number, setsNeeded: number, allowSevenPairs: boolean): number {
  let m = stdMissing(counts, setsNeeded) - jokers
  if (allowSevenPairs && setsNeeded === 4) m = Math.min(m, pairsMissing(counts) - jokers)
  return Math.max(0, m)
}

export function countsFromKinds(kinds: Iterable<number>): number[] {
  const c = new Array(NUM_PLAY_KINDS).fill(0)
  for (const k of kinds) c[k] += 1
  return c
}

// ------------------------------------------------------------------ decompositions()

const gkey = (g: Group) => `${g.type}:${g.kind}:${g.jokers}`
const cmp = (a: Group, b: Group) => {
  if (a.type !== b.type) return a.type < b.type ? -1 : 1
  return a.kind - b.kind || a.jokers - b.jokers
}

/** All complete standard decompositions (setsNeeded sets + 1 pair). */
export function decompositions(counts: number[], jokers: number, setsNeeded: number): Group[][] {
  const out = new Map<string, Group[]>()
  const c = [...counts]
  const acc: Group[] = []

  const rec = (j: number, setsLeft: number, pairLeft: number): void => {
    const i = c.findIndex((v) => v > 0)
    if (i < 0) {
      if (j === 3 * setsLeft + 2 * pairLeft) {
        const groups = [...acc]
        for (let x = 0; x < setsLeft; x++) groups.push(group('jpong', -1, 3))
        for (let x = 0; x < pairLeft; x++) groups.push(group('jpair', -1, 2))
        groups.sort(cmp)
        const key = groups.map(gkey).join('|')
        if (!out.has(key)) out.set(key, groups)
      }
      return
    }
    if (setsLeft) {
      for (const use of [3, 2, 1]) {
        const need = 3 - use
        if (c[i] >= use && j >= need) {
          c[i] -= use
          acc.push(group('pong', i, need))
          rec(j - need, setsLeft - 1, pairLeft)
          acc.pop()
          c[i] += use
        }
      }
    }
    if (pairLeft) {
      for (const use of [2, 1]) {
        const need = 2 - use
        if (c[i] >= use && j >= need) {
          c[i] -= use
          acc.push(group('pair', i, need))
          rec(j - need, setsLeft, pairLeft - 1)
          acc.pop()
          c[i] += use
        }
      }
    }
    if (setsLeft && i < 27) {
      const base = Math.floor(i / 9) * 9
      const r = i - base
      for (const start of [r - 2, r - 1, r]) {
        if (start < 0 || start + 2 > 8) continue
        const taken: number[] = []
        let need = 0
        for (let k = base + start; k < base + start + 3; k++) {
          if (k >= i && c[k] > 0) {
            c[k] -= 1
            taken.push(k)
          } else need += 1
        }
        if (need < 3 && j >= need && taken.includes(i)) {
          acc.push(group('chow', base + start, need))
          rec(j - need, setsLeft - 1, pairLeft)
          acc.pop()
        }
        for (const k of taken) c[k] += 1
      }
    }
  }

  rec(jokers, setsNeeded, 1)
  return [...out.values()]
}

/** A seven-pairs reading if there is one (4 identical tiles may count as 2 pairs). */
export function sevenPairs(counts: number[], jokers: number): Group[] | null {
  const groups: Group[] = []
  let j = jokers
  counts.forEach((v0, k) => {
    let v = v0
    while (v >= 2) {
      groups.push(group('pair', k, 0))
      v -= 2
    }
    if (v === 1) {
      if (j === 0) {
        j = -1000
        return
      }
      j -= 1
      groups.push(group('pair', k, 1))
    }
  })
  if (j < 0) return null
  while (j >= 2) {
    groups.push(group('jpair', -1, 2))
    j -= 2
  }
  if (j || groups.length !== 7) return null
  return groups
}

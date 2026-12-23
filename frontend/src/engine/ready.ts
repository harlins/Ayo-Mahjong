/** What a hand one tile short of complete is waiting for, and what each of those tiles would score. */

import type { Game } from './game'
import { countsFromKinds, needed } from './hand'
import { scoreWin } from './scoring'
import { waits as mcrWaits } from './scoring_mcr'
import { thirteenOrphans } from './scoring_orama'
import { qualifying, winContext } from './stypes'
import { NUM_PLAY_KINDS, isFlower, tileKind } from './tiles'

export interface Wait {
  kind: number
  /** copies you cannot see anywhere: in the wall or an opponent's hand */
  left: number
  /** points toward the minimum on a discard / drawing it yourself (a Joker can only be drawn) */
  discard: number | null
  zimo: number
}

export interface Ready {
  min_points: number
  /** what you wait for now (not your turn: 13 tiles) */
  waits: Wait[]
  /** your turn: the discards that leave you waiting, most live winning tiles first */
  discards: { kind: number; waits: Wait[] }[]
}

/** Tiles of each kind nobody but their holder can see, from `seat`'s chair. */
function unseen(game: Game, seat: number): (kind: number) => number {
  const seen = new Map<number, number>()
  const see = (t: number) => t >= 0 && seen.set(tileKind(t), (seen.get(tileKind(t)) ?? 0) + 1)
  for (const p of game.players) {
    for (const d of p.discards) if (!d.claimed) see(d.tile)
    // an opponent's concealed Kong shows its outer tiles, so its kind is known: all four are gone
    for (const m of p.melds) m.tiles.forEach(see)
    p.flowers.forEach(see)
  }
  game.players[seat].hand.forEach(see)
  if (game.rules.use_jokers && game.wall.indicatorTile !== null) see(game.wall.indicatorTile)
  return (k) => Math.max(0, (isFlower(k) ? 1 : 4) - (seen.get(k) ?? 0))
}

function waitsOf(game: Game, seat: number, hand: number[], left: (kind: number) => number): Wait[] {
  const p = game.players[seat]
  const [kinds, jokers] = game.handSplit(hand)
  if (3 * p.melds.length + hand.length !== 13 || kinds.some((k) => k >= NUM_PLAY_KINDS)) return []
  const sets = 4 - p.melds.length
  const counts = countsFromKinds(kinds)
  const seven = sets === 4 && game.rules.sevenPairsOk
  const mcr = game.rules.ruleset === 'mcr'
  if (!mcr && needed(counts, jokers, sets, seven) > 1 && sets !== 4) return []
  const flowers = p.flowers.map(tileKind)
  const points = (ks: number[], js: number, win: number, zimo: boolean) => {
    const r = scoreWin(winContext(ks, js, p.melds, flowers, game.seatWind(seat), game.prevalent_wind, { zimo, win_kind: win }), game.rules)
    return r && qualifying(r)
  }
  const live = mcr ? new Set(mcrWaits([...counts], p.melds.length)) : null
  const out: Wait[] = []
  const held = [...kinds, ...p.melds.flatMap((m) => m.tiles.map(tileKind))]
  for (let k = 0; k < NUM_PLAY_KINDS; k++) {
    if (game.jokers.includes(k) || held.filter((x) => x === k).length >= 4) continue
    if (live) {
      if (!live.has(k)) continue
    } else {
      counts[k]++
      const done = needed(counts, jokers, sets, seven) === 0 || (sets === 4 && thirteenOrphans(counts, jokers))
      counts[k]--
      if (!done) continue
    }
    const zimo = points([...kinds, k], jokers, k, true)
    if (zimo !== null) out.push({ kind: k, left: left(k), discard: points([...kinds, k], jokers, k, false), zimo })
  }
  if (out.length && game.jokers.length) {
    const zimo = points(kinds, jokers + 1, game.jokers[0], true)
    if (zimo !== null) out.push({ kind: game.jokers[0], left: game.jokers.reduce((n, k) => n + left(k), 0), discard: null, zimo })
  }
  return out
}

/** null when the hand is not one tile away (or can no longer win). */
export function ready(game: Game, seat: number): Ready | null {
  const p = game.players[seat]
  if (game.phase === 'ended' || p.dead_hand) return null
  const left = unseen(game, seat)
  const min_points = game.rules.min_points
  if (3 * p.melds.length + p.hand.length === 13) {
    const waits = waitsOf(game, seat, p.hand, left)
    return waits.length ? { min_points, waits, discards: [] } : null
  }
  if (game.phase !== 'play' || game.current !== seat) return null
  const discards: Ready['discards'] = []
  const tried = new Set<number>()
  for (const tile of p.hand) {
    const kind = tileKind(tile)
    if (tried.has(kind) || game.isJoker(tile)) continue
    tried.add(kind)
    const waits = waitsOf(game, seat, p.hand.filter((t) => t !== tile), left)
    if (waits.length) discards.push({ kind, waits })
  }
  const worth = (d: { waits: Wait[] }) =>
    d.waits.reduce((n, w) => n + (Math.max(w.discard ?? 0, w.zimo) >= min_points ? w.left : 0), 0) * 100 + d.waits.reduce((n, w) => n + w.left, 0)
  discards.sort((a, b) => worth(b) - worth(a))
  return discards.length ? { min_points, waits: [], discards } : null
}

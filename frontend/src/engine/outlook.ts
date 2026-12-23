/** How the Hard bot looks ahead: what a hand is worth in points paid, from the chance to complete it and what
 * the finished hand would earn. Uses only what the player can see. */

import type { Game } from './game'
import { needed } from './hand'
import { scoreWin } from './scoring'
import { hkBasePoints } from './scoring_hk'
import { KNITTED_STRAIGHTS } from './scoring_mcr'
import { type Meld, qualifying, winContext } from './stypes'
import { JOKER_KIND, NUM_PLAY_KINDS, isDragon, tileKind } from './tiles'

/** A winning tile is worth this much when an opponent may throw it, and when you may draw it (one draw in four). */
const ON_DISCARD = 0.45
const ON_DRAW = 0.25
/** Chance that some other player wins in a given round (four turns), measured over bot games: it grows as the
 * hand goes on, by RISE per round already played. */
const RIVALS: Record<string, [number, number]> = { beginner: [-0.05, 0.018], beginnerJ: [-0.03, 0.02], hk0: [-0.05, 0.018], hk: [-0.035, 0.008], mcr: [-0.01, 0.0065], orama108: [-0.03, 0.02], kim_classic: [-0.03, 0.022] }

export class Outlook {
  private game: Game
  private seat: number
  private unseen: number[]
  private total: number
  private rounds: number
  private rivals: number
  private flowers: number[]
  private paid = new Map<string, [number, number]>()
  private waiting = new Map<string, number>()

  constructor(game: Game, seat: number, unseen: number[]) {
    this.game = game
    this.seat = seat
    this.unseen = unseen
    this.total = Math.max(1, unseen.reduce((a, b) => a + b, 0))
    this.rounds = game.wall.liveRemaining / 4
    const [start, rise] = RIVALS[game.rules.ruleset === 'hk' && !game.rules.min_points ? 'hk0' : game.rules.ruleset === 'beginner' && game.rules.use_jokers ? 'beginnerJ' : game.rules.ruleset]
    this.rivals = Math.max(0.01, Math.min(0.2, start + (rise * game.discard_count) / 4))
    this.flowers = game.players[seat].flowers.map(tileKind)
  }

  missing(counts: number[], jokers: number, melds: Meld[]): number {
    const sets = 4 - melds.length
    return needed(counts, jokers, sets, sets === 4 && this.game.rules.sevenPairsOk)
  }

  /** What the winner is paid in all: [on a discard, self-drawn]; 0 when the hand is short of the minimum. */
  private pay(counts: number[], jokers: number, melds: Meld[], win: number): [number, number] {
    const key = `${counts.join('')}|${jokers}|${win}|${melds.length}:${melds.map((m) => m.type[0] + m.kind).join()}`
    const hit = this.paid.get(key)
    if (hit) return hit
    const { rules } = this.game
    const kinds = counts.flatMap((c, k) => new Array<number>(c).fill(k))
    const one = (zimo: boolean) => {
      const r = scoreWin(winContext(kinds, jokers, melds, this.flowers, this.game.seatWind(this.seat), this.game.prevalent_wind, { zimo, win_kind: win }), rules)
      if (!r || qualifying(r) < rules.min_points) return 0
      if (rules.ruleset === 'hk') return hkBasePoints(r.total, rules.hk_spicy) * (zimo ? 1.5 : 1)
      if (rules.ruleset === 'mcr') return zimo ? 3 * (8 + r.total) : 24 + r.total
      return 3 * r.total
    }
    const out: [number, number] = [one(false), one(true)]
    this.paid.set(key, out)
    return out
  }

  /** Chance that something that happens at `rate` per round comes before a rival's win and the end of the wall. */
  private race(rate: number, rounds: number): number {
    const all = rate + this.rivals
    return (rate / all) * (1 - Math.exp(-all * rounds))
  }

  /** A hand one tile away: chance to win from here × the average payment. */
  waitingValue(counts: number[], jokers: number, melds: Meld[], share = 1): number {
    const key = `${counts.join('')}|${jokers}|${melds.map((m) => m.type[0] + m.kind).join()}|${share}`
    const hit = this.waiting.get(key)
    if (hit !== undefined) return hit
    let rate = 0
    let worth = 0
    for (let k = 0; k < NUM_PLAY_KINDS; k++) {
      if (!this.unseen[k] || this.game.jokers.includes(k)) continue
      counts[k]++
      if (this.missing(counts, jokers, melds) === 0) {
        const [d, z] = this.pay(counts, jokers, melds, k)
        const w = this.unseen[k] * ((d ? ON_DISCARD : 0) + (z ? ON_DRAW : 0))
        rate += w
        worth += this.unseen[k] * (ON_DISCARD * d + ON_DRAW * z)
      }
      counts[k]--
    }
    const wild = this.game.jokers.reduce((n, k) => n + (k < NUM_PLAY_KINDS ? this.unseen[k] : k === JOKER_KIND ? 4 - jokers : 1), 0)
    if (wild && rate) {
      const z = this.pay(counts, jokers + 1, melds, this.game.jokers[0])[1]
      if (z) {
        rate += wild * ON_DRAW
        worth += wild * ON_DRAW * z
      }
    }
    const v = rate ? (this.race((4 * rate) / this.total, this.rounds * share) * worth) / rate : 0
    this.waiting.set(key, v)
    return v
  }

  /** A hand two tiles away: every tile that brings it to waiting, with the best discard after it. */
  nearValue(counts: number[], jokers: number, melds: Meld[]): number {
    let live = 0
    let worth = 0
    for (let k = 0; k < NUM_PLAY_KINDS; k++) {
      if (!this.unseen[k] || this.game.jokers.includes(k) || !this.touches(counts, k)) continue
      counts[k]++
      if (this.missing(counts, jokers, melds) === 1) {
        const v = this.bestWaiting(counts, jokers, melds, 0.6)
        live += this.unseen[k]
        worth += this.unseen[k] * v
      }
      counts[k]--
    }
    if (!live) return 0
    // one own draw a round, and now and then a claim
    return (this.race((1.6 * live) / this.total, this.rounds) * worth) / live
  }

  /** The best waiting hand after throwing one tile (counts holds one tile too many). */
  bestWaiting(counts: number[], jokers: number, melds: Meld[], share = 1): number {
    let best = 0
    for (let d = 0; d < NUM_PLAY_KINDS; d++) {
      if (!counts[d]) continue
      counts[d]--
      if (this.missing(counts, jokers, melds) === 1) best = Math.max(best, this.waitingValue(counts, jokers, melds, share))
      counts[d]++
    }
    return best
  }

  /** The best hand one or two tiles away after throwing one tile. */
  bestAfterDiscard(counts: number[], jokers: number, melds: Meld[]): number {
    let best = 0
    for (let d = 0; d < NUM_PLAY_KINDS; d++) {
      if (!counts[d]) continue
      counts[d]--
      best = Math.max(best, this.value(counts, jokers, melds))
      counts[d]++
    }
    return best
  }

  value(counts: number[], jokers: number, melds: Meld[]): number {
    const n = this.missing(counts, jokers, melds)
    return n === 1 ? this.waitingValue(counts, jokers, melds) : n === 2 ? this.nearValue(counts, jokers, melds) : 0
  }

  /** Could a tile of kind k join something in this hand? (an honour or a lone tile far from the rest cannot) */
  private touches(counts: number[], k: number): boolean {
    if (counts[k]) return true
    if (k >= 27) return false
    const r = k % 9
    return (r > 0 && counts[k - 1] > 0) || (r < 8 && counts[k + 1] > 0) || (r > 1 && counts[k - 2] > 0) || (r < 7 && counts[k + 2] > 0)
  }
}

// ------------------------------------------------------------------ MCR: which 8-point hand to build

type Template = { points: number; chows: number[] }

const permute = ([a, b, c]: number[]) => [[a, b, c], [a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a]]

/** Three Chows that score together: the start tile of each. */
const TEMPLATES: Template[] = [
  ...permute([0, 3, 6]).map((r) => ({ points: 8, chows: r.map((x, s) => s * 9 + x) })), // Mixed Straight
  ...[0, 1, 2, 3, 4, 5, 6].map((r) => ({ points: 8, chows: [r, 9 + r, 18 + r] })), // Mixed Triple Chow
  ...[0, 1, 2, 3, 4].flatMap((r) => permute([r, r + 1, r + 2]).map((p) => ({ points: 6, chows: p.map((x, s) => s * 9 + x) }))), // Mixed Shifted
  ...[0, 9, 18].flatMap((b) => [
    { points: 16, chows: [b, b + 3, b + 6] }, // Pure Straight
    ...[0, 1, 2, 3, 4].map((r) => ({ points: 16, chows: [b + r, b + r + 1, b + r + 2] })), // Pure Shifted Chows
    ...[0, 1, 2].map((r) => ({ points: 16, chows: [b + r, b + r + 2, b + r + 4] })),
  ]),
]

/** Tiles still missing for the cheapest plan that should reach the minimum; each point short counts as part of a
 * tile. `quick` is the distance to any complete hand. */
export function mcrPlan(game: Game, seat: number, counts: number[], melds: Meld[], quick: number, unseen: number[]): number {
  const free = 4 - melds.length
  const min = game.rules.min_points
  const winds = [27 + game.seatWind(seat), 27 + game.prevalent_wind]
  // points the hand is likely to carry anyway: small fans, a concealed hand, honour Pongs
  let base = melds.length ? 1.5 : 3.5
  for (const m of melds) if (m.type !== 'chow' && (isDragon(m.kind) || winds.includes(m.kind))) base += 2
  for (let k = 27; k < 34; k++) if (isDragon(k) || winds.includes(k)) base += counts[k] >= 3 ? 2 : 0
  const cost = (missing: number, points: number) => missing + 0.45 * Math.max(0, min - base - points)
  let best = cost(quick, 0)

  const opened = melds.filter((m) => m.type === 'chow').map((m) => m.kind)
  for (const t of TEMPLATES) {
    const have = [...opened]
    const want = t.chows.filter((c) => {
      const i = have.indexOf(c)
      if (i >= 0) have.splice(i, 1)
      return i < 0
    })
    if (want.length > free) continue
    const rest = [...counts]
    let lack = 0
    for (const c of want) {
      for (let k = c; k < c + 3; k++) {
        if (rest[k]) rest[k]--
        else if (unseen[k]) lack++
        else lack = 99
      }
    }
    if (cost(lack, t.points) >= best) continue
    best = Math.min(best, cost(lack + needed(rest, 0, free - want.length, false), t.points))
  }
  if (free >= 3) {
    for (const ks of KNITTED_STRAIGHTS) {
      const rest = [...counts]
      let lack = 0
      for (const k of ks) {
        if (rest[k]) rest[k]--
        else lack += unseen[k] ? 1 : 99
      }
      if (cost(lack, 12) < best) best = Math.min(best, cost(lack + needed(rest, 0, free - 3, false), 12))
    }
  }
  for (let s = 0; s < 3; s++) {
    if (melds.some((m) => m.kind < 27 && Math.floor(m.kind / 9) !== s)) continue
    const suit = counts.map((v, k) => (k >= 27 || Math.floor(k / 9) === s ? v : 0))
    best = Math.min(best, cost(needed(suit, 0, free, false), 6))
    if (!melds.some((m) => m.kind >= 27)) best = Math.min(best, cost(needed(suit.map((v, k) => (k < 27 ? v : 0)), 0, free, false), 24))
  }
  if (free === 4) {
    const pairs = counts.reduce((a, c) => a + Math.floor(c / 2), 0)
    best = Math.min(best, cost(7 - Math.min(7, pairs), 24))
  }
  return best
}


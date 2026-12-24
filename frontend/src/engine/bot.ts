/** Rule-based opponents. Easy plays fast and careless; Normal counts useful tiles; Hard also looks ahead to what
 * the finished hand pays and how likely it is (outlook.ts), weighs dangerous discards, and plans its points on a
 * table with a minimum. None of them sees another player's hand. */

import type { Action, Game } from './game'
import { countsFromKinds, needed } from './hand'
import { scoreWin } from './scoring'
import { hkFlowerItems } from './scoring_hk'
import { Outlook, mcrPlan } from './outlook'
import { type Meld, qualifying, sumPoints, winContext } from './stypes'
import { NUM_PLAY_KINDS, Rng, argmax, countOf, isDragon, isHonor, isWind, tileKind } from './tiles'

export type Level = 'easy' | 'normal' | 'hard'

/** How far a discard's score can be misjudged: Easy often breaks a good hand, Normal only picks between tiles
 * that are close. */
const SLIP = { easy: 170, normal: 60 }

/** Hard: how likely a discard is to lose per unit of danger(), and a typical payment for it. */
const RISK = 0.012
const LOSS: Record<string, (g: Game) => number> = {
  beginner: () => 9, hk: (g) => (g.rules.min_points > 0 ? 14 : 5), mcr: () => 14, orama108: () => 36, kim_classic: () => 40,
}

interface Candidate {
  action: Action
  needed: number
  score: number
}

export class HeuristicBot {
  level: Level
  rng: Rng

  constructor(level: Level = 'normal', seed: number | null = null) {
    this.level = level
    this.rng = new Rng(seed)
  }

  decide(game: Game, seat: number, actions: Action[]): Action {
    const types = new Set(actions.map((a) => a.type))
    const win = actions.find((a) => a.type === 'win')
    if (win && win.enabled && !this.keepsFourJokers(game, seat, win)) return { type: 'win' }
    if (game.phase === 'play') {
      const kong = this.chooseSelfKong(game, seat, actions)
      if (kong) return kong
      return this.rankedDiscards(game, seat, actions)[0].action
    }
    if (types.has('pass')) return this.chooseClaim(game, seat, actions)
    return actions[0]
  }

  /** Classic KIM, Hard: with four Jokers go on when the complete hand is worth more than winning at once. */
  private keepsFourJokers(game: Game, seat: number, win: Action): boolean {
    if (this.level !== 'hard' || win.instant !== 'four_jokers' || game.rules.ruleset !== 'kim_classic') return false
    const p = game.players[seat]
    const [kinds, jokers] = this.split(game, p.hand)
    const look = new Outlook(game, seat, HeuristicBot.unseen(game, seat))
    return look.bestAfterDiscard(countsFromKinds(kinds), jokers, p.melds) > 3 * win.points
  }

  // ------------------------------------------------------------------ helpers
  private split(game: Game, tiles: number[]): [number[], number] {
    const kinds: number[] = []
    let j = 0
    for (const t of tiles) {
      const k = tileKind(t)
      if (game.jokers.includes(k)) j++
      else if (k < NUM_PLAY_KINDS) kinds.push(k)
    }
    return [kinds, j]
  }

  static unseen(game: Game, seat: number): number[] {
    const vis = new Array(NUM_PLAY_KINDS).fill(0)
    const see = (t: number) => {
      const k = tileKind(t)
      if (k < NUM_PLAY_KINDS) vis[k]++
    }
    for (const p of game.players) {
      for (const d of p.discards) see(d.tile)
      for (const m of p.melds) for (const t of m.tiles) if (t >= 0) see(t)
    }
    for (const t of game.players[seat].hand) see(t)
    const ik = game.wall.indicatorKind
    if (game.jokers.length && ik !== null && ik < NUM_PLAY_KINDS) vis[ik]++
    return vis.map((v) => Math.max(0, 4 - v))
  }

  private needed(game: Game, kinds: number[], jokers: number, setsNeeded: number): number {
    return needed(countsFromKinds(kinds), jokers, setsNeeded, setsNeeded === 4 && game.rules.sevenPairsOk)
  }

  private acceptance(game: Game, kinds: number[], jokers: number, setsNeeded: number, base: number, unseen: number[]): number {
    const near = new Set<number>()
    for (const k of kinds) {
      if (k < 27) {
        const b = Math.floor(k / 9) * 9
        for (const d of [-2, -1, 0, 1, 2]) if (b <= k + d && k + d < b + 9) near.add(k + d)
      } else near.add(k)
    }
    let total = 0
    const counts = countsFromKinds(kinds)
    for (const k of near) {
      if (game.jokers.includes(k) || unseen[k] === 0) continue
      counts[k]++
      if (needed(counts, jokers, setsNeeded, setsNeeded === 4 && game.rules.sevenPairsOk) < base) total += unseen[k]
      counts[k]--
    }
    if (game.jokers.length) {
      const jk = Math.min(...game.jokers)
      total += jk < NUM_PLAY_KINDS ? unseen[jk] : 2
    }
    return total
  }

  private valueBias(game: Game, seat: number, kinds: number[], k: number): number {
    if (this.level === 'easy') return 0
    let bias = 0
    const cnt = countOf(kinds, k)
    const valuable = this.isValuable(game, seat, k)
    if (isHonor(k)) {
      if (valuable && cnt >= 2) bias -= 6
      else if (!valuable && cnt === 1) bias += 2
    }
    const suitCnt = [0, 0, 0]
    for (const x of kinds) if (x < 27) suitCnt[Math.floor(x / 9)]++
    for (const m of game.players[seat].melds) if (m.kind < 27) suitCnt[Math.floor(m.kind / 9)] += 3
    const dom = argmax(suitCnt)
    const honors = kinds.filter(isHonor).length
    if (suitCnt[dom] + honors >= 9 && k < 27) {
      if (Math.floor(k / 9) !== dom) bias += this.level === 'hard' ? 3 : 2
      else bias -= 1.5
    }
    if (k < 27 && (k % 9 === 0 || k % 9 === 8)) bias += 0.5
    return bias
  }

  private danger(game: Game, seat: number, kind: number, unseen: number[]): number {
    if (this.level !== 'hard') return 0
    let threat = 0
    for (const p of game.players) if (p.seat !== seat) threat += 0.6 * p.melds.length
    const live = game.wall.liveRemaining
    if (live < 40) threat += (40 - live) / 15
    if (threat < 1 || kind >= NUM_PLAY_KINDS) return 0
    const left = unseen[kind]
    let base: number
    if (isHonor(kind)) base = 0.4 * left
    else {
      const r = kind % 9
      base = (r >= 2 && r <= 6 ? 1.4 : 0.9) * (0.5 + 0.25 * left)
    }
    for (const p of game.players) {
      if (p.seat !== seat && p.discards.slice(-6).some((d) => tileKind(d.tile) === kind)) base *= 0.5
    }
    // on a table with a faan minimum most open hands are still far from winning: fold much less
    return base * threat * (this.plans(game, seat) ? 0.3 : 1)
  }

  private waitPointsOk(game: Game, seat: number, kinds: number[], jokers: number, unseen: number[]): boolean {
    const p = game.players[seat]
    const setsNeeded = 4 - p.melds.length
    const counts = countsFromKinds(kinds)
    for (let k = 0; k < NUM_PLAY_KINDS; k++) {
      if (unseen[k] === 0 && !game.jokers.includes(k)) continue
      counts[k]++
      if (needed(counts, jokers, setsNeeded, setsNeeded === 4 && game.rules.sevenPairsOk) === 0) {
        const ctx = winContext([...kinds, k], jokers, p.melds, p.flowers.map(tileKind), game.seatWind(seat), game.prevalent_wind)
        const res = scoreWin(ctx, game.rules)
        counts[k]--
        if (res && qualifying(res) >= game.rules.min_points) return true
        continue
      }
      counts[k]--
    }
    return false
  }

  // ------------------------------------------------------------------ discards
  rankedDiscards(game: Game, seat: number, actions: Action[]): Candidate[] {
    const p = game.players[seat]
    const setsNeeded = 4 - p.melds.length
    const unseen = HeuristicBot.unseen(game, seat)
    let disc = actions.filter((a) => a.type === 'discard' && a.enabled !== false)
    const nonJoker = disc.filter((a) => !a.joker)
    if (nonJoker.length) disc = nonJoker
    const seenKind = new Map<number, Action>()
    for (const a of disc) if (!seenKind.has(tileKind(a.tile))) seenKind.set(tileKind(a.tile), a)
    const [handKinds] = this.split(game, p.hand)
    const cands: Candidate[] = []
    for (const [k, a] of seenKind) {
      const rest = [...p.hand]
      rest.splice(rest.indexOf(a.tile), 1)
      const [kinds, j] = this.split(game, rest)
      const n = this.needed(game, kinds, j, setsNeeded)
      const acc = this.level === 'easy' ? 0 : this.acceptance(game, kinds, j, setsNeeded, n, unseen)
      let val = this.valueBias(game, seat, handKinds, k)
      // Hong Kong with a minimum: rank by the cheapest plan that still reaches the minimum faan, not raw speed
      const plan = this.plans(game, seat) ? this.planNeeded(game, seat, kinds, p.melds, n, unseen) : n
      if (plan === n && this.level !== 'easy' && n === 1 && game.rules.min_points > 0 && !this.waitPointsOk(game, seat, kinds, j, unseen)) val -= 8
      const dng = this.danger(game, seat, k, unseen)
      let score = -100 * plan + acc + 2 * (plan === n ? val : 0) - dng * (n >= 3 ? 6 : 2.5)
      if (this.level !== 'hard') score += this.rng.uniform(0, SLIP[this.level])
      cands.push({ action: a, needed: n, score })
    }
    cands.sort((x, y) => y.score - x.score)
    if (this.level === 'hard') this.lookAhead(game, seat, cands, unseen)
    return cands
  }

  /** Hard, close to a win: re-rank the discards by what the hand they leave is worth, less the risk of each. */
  private lookAhead(game: Game, seat: number, cands: Candidate[], unseen: number[]): void {
    if (Math.min(...cands.map((c) => c.needed)) > 2) return
    const p = game.players[seat]
    const look = new Outlook(game, seat, unseen)
    const [kinds, jokers] = this.split(game, p.hand)
    const counts = countsFromKinds(kinds)
    const loss = LOSS[game.rules.ruleset](game)
    const worth = new Map<Candidate, number>()
    let best = 0
    for (const c of cands.filter((x) => x.needed <= 2).slice(0, 7)) {
      const k = tileKind(c.action.tile)
      const joker = game.jokers.includes(k)
      if (!joker && k < NUM_PLAY_KINDS) counts[k]--
      const v = look.value(counts, jokers - (joker ? 1 : 0), p.melds)
      if (!joker && k < NUM_PLAY_KINDS) counts[k]++
      best = Math.max(best, v)
      worth.set(c, v - RISK * loss * this.danger(game, seat, k, unseen))
    }
    // nothing here reaches the minimum yet: keep following the plan
    if (best <= 0) return
    cands.sort((x, y) => (worth.get(y) ?? -1e6) - (worth.get(x) ?? -1e6) || y.score - x.score)
  }

  // ------------------------------------------------------------------ kongs
  private chooseSelfKong(game: Game, seat: number, actions: Action[]): Action | null {
    const kongs = actions.filter((a) => a.type === 'kong')
    if (!kongs.length) return null
    if (this.level === 'easy') return this.rng.random() < 0.7 ? { type: 'kong', kind: kongs[0].kind } : null
    const p = game.players[seat]
    const [kinds, j] = this.split(game, p.hand)
    const setsNeeded = 4 - p.melds.length
    const base = this.needed(game, kinds, j, setsNeeded)
    for (const a of kongs) {
      const k = a.kind
      if (a.kong === 'added') return { type: 'kong', kind: k }
      if (this.needed(game, kinds.filter((x) => x !== k), j, setsNeeded - 1) <= base) return { type: 'kong', kind: k }
    }
    return null
  }

  // ------------------------------------------------------------------ claims
  private bestAfterClaim(game: Game, seat: number, remove: number[]): number {
    const p = game.players[seat]
    const rest = [...p.hand]
    for (const t of remove) rest.splice(rest.indexOf(t), 1)
    const [kinds, j] = this.split(game, rest)
    const setsNeeded = 4 - p.melds.length - 1
    let best = 99
    kinds.forEach((_, i) => {
      best = Math.min(best, this.needed(game, [...kinds.slice(0, i), ...kinds.slice(i + 1)], j, setsNeeded))
    })
    return best
  }

  private claimGain(game: Game, seat: number, tiles: number[]): number {
    const p = game.players[seat]
    const [kinds, j] = this.split(game, p.hand)
    return this.needed(game, kinds, j, 4 - p.melds.length) - this.bestAfterClaim(game, seat, tiles)
  }

  private chooseClaim(game: Game, seat: number, actions: Action[]): Action {
    let best: [number, Action] | null = null
    const tile = game.pending ? game.pending.tile : null
    if (this.level === 'hard' && tile !== null) {
      const c = this.claimByValue(game, seat, actions, tile)
      if (c) return c
    }
    for (const a of actions) {
      if (a.type !== 'pong' && a.type !== 'kong' && a.type !== 'chi') continue
      let score: number
      if (a.type === 'kong') {
        const gain = !a.tiles.length ? 1 : this.level !== 'easy' ? this.claimGain(game, seat, a.tiles.slice(0, 2)) : 1
        score = 2 + gain
      } else {
        let gain = this.claimGain(game, seat, a.tiles)
        if (gain <= 0) {
          if (a.type === 'pong' && tile !== null && this.level !== 'easy' && this.isValuable(game, seat, tileKind(tile))) gain = 0.5
          else continue
        }
        score = gain + (a.type === 'pong' ? 0.3 : 0)
      }
      if (this.level === 'easy' && this.rng.random() < 0.4) continue
      if (tile !== null && this.plans(game, seat)) {
        // Hong Kong with a minimum: claim when the plan that reaches the minimum gets closer, whatever the meld is
        if (a.type !== 'kong' || a.tiles.length) {
          const g = this.claimPlanGain(game, seat, a.type === 'chi' ? 'chow' : a.type, a.tiles.slice(0, a.type === 'kong' ? 3 : 2), tile)
          if (g <= 0) continue
          score = g + (a.type === 'pong' ? 0.3 : 0)
        }
      } else {
        if (this.level === 'hard' && a.type === 'chi' && this.prefersConcealed(game, seat)) continue
        if (tile !== null && this.level !== 'easy' && a.type !== 'kong' && !this.claimKeepsValue(game, seat, a.type, tileKind(tile))) continue
      }
      if (best === null || score > best[0]) best = [score, a]
    }
    if (best === null) return { type: 'pass' }
    const a = best[1]
    return a.type === 'chi' ? { type: 'chi', tiles: a.tiles } : { type: a.type }
  }

  // ------------------------------------------------------------------ Hong Kong faan plans
  /** Normal and Hard plan their faan on a Hong Kong table that has a minimum; Easy just builds fast. */
  private plans(game: Game, _seat: number): boolean {
    if (game.rules.ruleset === 'mcr') return this.level === 'hard'
    return this.level !== 'easy' && game.rules.ruleset === 'hk' && game.rules.min_points > 0
  }

  /** Faan the hand is sure to carry whatever shape it ends in: valuable honour pongs (a pair counts half),
   *  a concealed hand, and flowers when the table counts them. */
  private baseFaan(game: Game, seat: number, kinds: number[], melds: Meld[]): number {
    const sw = 27 + game.seatWind(seat)
    const pw = 27 + game.prevalent_wind
    const worth = (k: number) => (isDragon(k) ? 1 : 0) + (k === sw ? 1 : 0) + (k === pw ? 1 : 0)
    let f = 0
    for (const m of melds) if (m.type !== 'chow') f += worth(m.kind)
    const counts = countsFromKinds(kinds)
    let pairs = 0
    for (let k = 27; k < 34; k++) {
      const w = worth(k)
      if (!w) continue
      if (counts[k] >= 3) f += w
      else if (counts[k] === 2 && pairs++ < 2) f += 0.6 * w
    }
    if (melds.every((m) => m.type === 'kong' && m.concealed)) f += 0.5 // a concealed hand only adds faan with a self-draw or as part of a pattern
    if (game.rules.hk_flowers_count) f += sumPoints(hkFlowerItems(game.players[seat].flowers.map(tileKind), game.seatWind(seat)))
    return f
  }

  /** The tiles still needed by the cheapest plan that reaches the minimum faan, with a faan short counted as
   *  extra tiles. Plans: as it stands, Half / Full Flush in each suit, All Pongs. */
  planNeeded(game: Game, seat: number, kinds: number[], melds: Meld[], n0: number, unseen: number[]): number {
    const min = game.rules.min_points
    if (game.rules.ruleset === 'mcr') return mcrPlan(game, seat, countsFromKinds(kinds), melds, n0, unseen)
    const setsNeeded = 4 - melds.length
    const base = this.baseFaan(game, seat, kinds, melds)
    const short = (v: number) => Math.max(0, min - v) * (this.level === 'hard' ? 1.6 : 1.2)
    const allChows = melds.every((m) => m.type === 'chow')
    // as it stands; a tenpai hand whose waits score enough is worth exactly its waits
    let best = n0 + short(base + (allChows ? 0.5 : 0))
    if (n0 === 1) {
      const w = this.waitValue(game, seat, kinds, melds, unseen)
      if (w.discard) best = 1
      else if (w.zimo) best = Math.min(best, 1.5) // only a self-draw reaches the minimum
    }
    const counts = countsFromKinds(kinds)
    for (let s = 0; s < 3; s++) {
      if (melds.some((m) => m.kind < 27 && Math.floor(m.kind / 9) !== s)) continue
      const c = counts.map((v, k) => (k >= 27 || Math.floor(k / 9) === s ? v : 0))
      best = Math.min(best, needed(c, 0, setsNeeded, false) + short(base + 3))
      if (!melds.some((m) => m.kind >= 27)) {
        const pure = counts.map((v, k) => (k < 27 && Math.floor(k / 9) === s ? v : 0))
        best = Math.min(best, needed(pure, 0, setsNeeded, false) + short(base + 7))
      }
    }
    if (!melds.some((m) => m.type === 'chow')) best = Math.min(best, pongMissing(counts, setsNeeded, unseen) + short(base + 3))
    return best
  }

  /** Live winning tiles of a tenpai hand that reach the minimum on a discard, or only on a self-draw. */
  private waitValue(game: Game, seat: number, kinds: number[], melds: Meld[], unseen: number[]): { discard: number; zimo: number } {
    const p = game.players[seat]
    const setsNeeded = 4 - melds.length
    const counts = countsFromKinds(kinds)
    const out = { discard: 0, zimo: 0 }
    for (let k = 0; k < NUM_PLAY_KINDS; k++) {
      if (unseen[k] === 0) continue
      counts[k]++
      if (needed(counts, 0, setsNeeded, setsNeeded === 4 && game.rules.sevenPairsOk) === 0) {
        for (const zimo of [false, true]) {
          const ctx = winContext([...kinds, k], 0, melds, p.flowers.map(tileKind), game.seatWind(seat), game.prevalent_wind, { zimo, win_kind: k })
          const res = scoreWin(ctx, game.rules)
          if (res && qualifying(res) >= game.rules.min_points) {
            out[zimo ? 'zimo' : 'discard'] += unseen[k]
            break
          }
        }
      }
      counts[k]--
    }
    return out
  }

  /** How much closer a claim brings the best plan (before and after its best discard). */
  private claimPlanGain(game: Game, seat: number, type: Meld['type'], used: number[], tile: number): number {
    const p = game.players[seat]
    const unseen = HeuristicBot.unseen(game, seat)
    const [kinds] = this.split(game, p.hand)
    const before = this.planNeeded(game, seat, kinds, p.melds, this.needed(game, kinds, 0, 4 - p.melds.length), unseen)
    const rest = [...p.hand]
    for (const t of used) rest.splice(rest.indexOf(t), 1)
    const [rk] = this.split(game, rest)
    const all = [...used, tile].map(tileKind)
    const m: Meld = { type, kind: Math.min(...all), tiles: [...used, tile], concealed: false, from_seat: null, added: false }
    const melds = [...p.melds, m]
    if (type === 'kong') return before - this.planNeeded(game, seat, rk, melds, this.needed(game, rk, 0, 4 - melds.length), unseen) + 0.5
    let after = 99
    for (const k of new Set(rk)) {
      const r = [...rk]
      r.splice(r.indexOf(k), 1)
      after = Math.min(after, this.planNeeded(game, seat, r, melds, this.needed(game, r, 0, 4 - melds.length), unseen))
    }
    return before - after
  }

  /** Hard, at most two tiles away: claim only when the hand after it is worth more than the hand as it is.
   *  null = too far away to say, use the rules below. */
  private claimByValue(game: Game, seat: number, actions: Action[], tile: number): Action | null {
    const p = game.players[seat]
    const unseen = HeuristicBot.unseen(game, seat)
    const look = new Outlook(game, seat, unseen)
    const [kinds, jokers] = this.split(game, p.hand)
    const counts = countsFromKinds(kinds)
    if (look.missing(counts, jokers, p.melds) > 2) return null
    let best = look.value(counts, jokers, p.melds)
    let pick: Action = { type: 'pass' }
    let any = best > 0
    for (const a of actions) {
      if ((a.type !== 'pong' && a.type !== 'chi' && a.type !== 'kong') || !a.tiles.length) continue
      const used: number[] = a.tiles.slice(0, a.type === 'kong' ? 3 : 2)
      const all = [...used, tile].map(tileKind)
      const m: Meld = { type: a.type === 'chi' ? 'chow' : a.type, kind: Math.min(...all), tiles: [...used, tile], concealed: false, from_seat: null, added: false }
      const rest = [...counts]
      for (const t of used) rest[tileKind(t)]--
      const melds = [...p.melds, m]
      const v = a.type === 'kong' ? look.value(rest, jokers, melds) : look.bestAfterDiscard(rest, jokers, melds)
      if (v > 0) any = true
      if (v > best * 1.03) {
        best = v
        pick = a.type === 'chi' ? { type: 'chi', tiles: a.tiles } : { type: a.type }
      }
    }
    return any ? pick : null
  }

  private claimKeepsValue(game: Game, seat: number, typ: string, k: number): boolean {
    if (game.rules.ruleset !== 'hk') return true
    if (typ === 'pong' && this.isValuable(game, seat, k)) return true
    const p = game.players[seat]
    const [kinds] = this.split(game, p.hand)
    if (p.melds.some((m) => m.type === 'pong' && this.isValuable(game, seat, m.kind))) return true
    const suitCnt = [0, 0, 0]
    for (const x of [...kinds, ...p.melds.flatMap((m) => [m.kind, m.kind, m.kind])]) if (x < 27) suitCnt[Math.floor(x / 9)]++
    const dom = argmax(suitCnt)
    const honors = kinds.filter(isHonor).length
    if (suitCnt[dom] + honors >= 10 && (k >= 27 || Math.floor(k / 9) === dom)) return true
    const pairs = [...new Set(kinds)].filter((x) => countOf(kinds, x) >= 2).length
    return typ === 'pong' && pairs >= 3 && !p.melds.some((m) => m.type === 'chow')
  }

  private isValuable(game: Game, seat: number, kind: number): boolean {
    if (game.rules.ruleset === 'beginner') return isDragon(kind) // winds score nothing there
    return isDragon(kind) || (isWind(kind) && (kind === 27 + game.seatWind(seat) || kind === 27 + game.prevalent_wind))
  }

  private prefersConcealed(game: Game, seat: number): boolean {
    const p = game.players[seat]
    if (p.melds.length) return false
    const [kinds, j] = this.split(game, p.hand)
    return this.needed(game, kinds, j, 4) <= 2
  }
}

/** Tiles missing for setsNeeded pongs + a pair, using only kinds that still have enough tiles left. */
export function pongMissing(counts: number[], setsNeeded: number, unseen: number[]): number {
  // dp[sets][pair] = fewest tiles missing
  let dp = [[0, INF], ...Array.from({ length: setsNeeded }, () => [INF, INF])]
  for (let k = 0; k < NUM_PLAY_KINDS; k++) {
    const c = Math.min(counts[k], 3)
    const avail = counts[k] + unseen[k]
    const nd = dp.map((r) => [...r])
    for (let s = 0; s <= setsNeeded; s++) {
      for (let pr = 0; pr < 2; pr++) {
        const v = dp[s][pr]
        if (v >= INF) continue
        if (s < setsNeeded && avail >= 3) nd[s + 1][pr] = Math.min(nd[s + 1][pr], v + 3 - c)
        if (!pr && avail >= 2) nd[s][1] = Math.min(nd[s][1], v + Math.max(0, 2 - c))
      }
    }
    dp = nd
  }
  return dp[setsNeeded][1]
}
const INF = 99

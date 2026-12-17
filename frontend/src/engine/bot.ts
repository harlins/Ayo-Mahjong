/** Rule-based opponents (easy / normal / hard); a port of backend/app/ai/heuristic.py (without the LLM plan). */

import type { Action, Game } from './game'
import { countsFromKinds, needed } from './hand'
import { scoreWin } from './scoring'
import { qualifying, winContext } from './stypes'
import { NUM_PLAY_KINDS, Rng, argmax, countOf, isDragon, isHonor, isWind, tileKind } from './tiles'

export type Level = 'easy' | 'normal' | 'hard'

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
    if (win && win.enabled) return { type: 'win' }
    if (game.phase === 'play') {
      const kong = this.chooseSelfKong(game, seat, actions)
      if (kong) return kong
      return this.rankedDiscards(game, seat, actions)[0].action
    }
    if (types.has('pass')) return this.chooseClaim(game, seat, actions)
    return actions[0]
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
    if (game.jokers.length && ik < NUM_PLAY_KINDS) vis[ik]++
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
    const valuable = isDragon(k) || k === 27 + game.seatWind(seat) || k === 27 + game.prevalent_wind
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
    return base * threat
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
      if (this.level !== 'easy' && n === 1 && game.rules.min_points > 0 && !this.waitPointsOk(game, seat, kinds, j, unseen)) val -= 8
      const dng = this.danger(game, seat, k, unseen)
      let score = -100 * n + acc + 2 * val - dng * (n >= 3 ? 6 : 2.5)
      if (this.level === 'easy') score += this.rng.uniform(0, 170)
      cands.push({ action: a, needed: n, score })
    }
    cands.sort((x, y) => y.score - x.score)
    return cands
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
      if (this.level === 'hard' && a.type === 'chi' && this.prefersConcealed(game, seat)) continue
      if (tile !== null && this.level !== 'easy' && a.type !== 'kong' && !this.claimKeepsValue(game, seat, a.type, tileKind(tile))) continue
      if (best === null || score > best[0]) best = [score, a]
    }
    if (best === null) return { type: 'pass' }
    const a = best[1]
    return a.type === 'chi' ? { type: 'chi', tiles: a.tiles } : { type: a.type }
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
    return isDragon(kind) || (isWind(kind) && (kind === 27 + game.seatWind(seat) || kind === 27 + game.prevalent_wind))
  }

  private prefersConcealed(game: Game, seat: number): boolean {
    const p = game.players[seat]
    if (p.melds.length) return false
    const [kinds, j] = this.split(game, p.hand)
    return this.needed(game, kinds, j, 4) <= 2
  }
}

/** Settlement after a hand and match progression; a port of backend/app/engine/settlement.py. */

import { Game } from './game'
import type { HouseRules } from './rules'
import { kongPoints } from './scoring'
import { hkBasePoints } from './scoring_hk'

export interface PayLine {
  from: number | null
  to: number
  amount: number
  why: string
  calc?: string
}

export interface Settlement {
  deltas: number[]
  lines: PayLine[]
  conv?: Record<string, unknown>[]
}

export function settle(game: Game, rules: HouseRules, balances: number[] | null = null): Settlement {
  const res = game.result!
  const deltas = [0, 0, 0, 0]
  const lines: PayLine[] = []
  const gambling = rules.match_mode === 'gambling'
  const rate = gambling ? rules.rate : 1
  const winners = new Set<number>(res.winners.map((w: { seat: number }) => w.seat))
  const left = gambling && balances ? [...balances] : null

  const pay = (frm: number | null, to: number, amount: number, why: string, calc?: string) => {
    if (frm !== null && left) {
      amount = Math.max(0, Math.min(amount, left[frm]))
      left[frm] -= amount
      left[to] += amount
    }
    if (amount === 0) return
    deltas[to] += amount
    if (frm !== null) deltas[frm] -= amount
    const line: PayLine = { from: frm, to, amount, why }
    if (calc) line.calc = calc
    lines.push(line)
  }

  if (rules.ruleset === 'hk' || rules.ruleset === 'mcr') return settleHkMcr(res, rules, rate, pay, deltas, lines)

  if (res.type === 'win') {
    const src = res.from_seat
    for (const w of res.winners) {
      const s: number = w.seat
      const pts: number = w.points
      if (w.zimo) {
        if (gambling) for (let o = 0; o < 4; o++) { if (o !== s) pay(o, s, pts * rate, 'zimo') }
        else pay(null, s, pts * 8, 'zimo')
      } else if (gambling) pay(src, s, 3 * pts * rate, 'discard')
      else {
        pay(null, s, pts * 6, 'discard')
        for (let o = 0; o < 4; o++) if (o !== s && o !== src && !winners.has(o)) pay(null, o, pts, 'defended')
      }
    }
  }
  // gambling: only the winner gains, on every table (ORAMA's direct kong points are a tournament rule)
  const kongsPaid = !gambling || rules.gambling_kong_pay
  if (kongsPaid && (res.type === 'win' || rules.kong_paid_on_draw)) {
    for (let s = 0; s < 4; s++) {
      if (winners.has(s) && !rules.orama) continue
      for (const m of game.kongMelds(s)) {
        const kp = kongPoints(m)
        if (gambling) for (let o = 0; o < 4; o++) { if (o !== s) pay(o, s, kp * rate, 'kong') }
        else pay(null, s, kp, 'kong')
      }
    }
  }
  return { deltas, lines }
}

function settleHkMcr(
  res: Record<string, any>, // eslint-disable-line @typescript-eslint/no-explicit-any
  rules: HouseRules,
  rate: number,
  pay: (frm: number | null, to: number, amount: number, why: string, calc?: string) => void,
  deltas: number[],
  lines: PayLine[],
): Settlement {
  const conv: Record<string, unknown>[] = []
  if (res.type !== 'win') return { deltas, lines, conv }
  const src: number = res.from_seat
  const x = rate > 1 ? ` × ${rate}` : ''
  const half = (v: number) => Math.ceil(v / 2)
  for (const w of res.winners) {
    const s: number = w.seat
    const pts: number = w.points
    if (rules.ruleset === 'hk') {
      const base = hkBasePoints(pts, rules.hk_spicy)
      conv.push({ seat: s, kind: 'hk', faan: pts, base, spicy: rules.hk_spicy })
      if (w.zimo) {
        for (let o = 0; o < 4; o++) if (o !== s) pay(o, s, half(base) * rate, 'zimo', `${base} ÷ 2${x}`)
      } else if (rules.hk_discard_pays === 'all') pay(src, s, base * rate, 'discard', `${base}${x}`)
      else {
        pay(src, s, half(base) * rate, 'discard', `${base} ÷ 2${x}`)
        for (let o = 0; o < 4; o++) if (o !== s && o !== src) pay(o, s, half(half(base)) * rate, 'shared', `${base} ÷ 4${x}`)
      }
    } else {
      conv.push({ seat: s, kind: 'mcr', points: pts })
      for (let o = 0; o < 4; o++) {
        if (o === s) continue
        const full = w.zimo || o === src
        const why = w.zimo ? 'zimo' : full ? 'discard' : 'base'
        pay(o, s, (full ? 8 + pts : 8) * rate, why, (full ? `8 + ${pts}` : '8') + x)
      }
    }
  }
  return { deltas, lines, conv }
}

export interface MatchState {
  seed: number | null
  scores: number[]
  dealer: number
  prevalent_wind: number
  game_no: number
  dealer_streak: number
  first_dealer: number
  over: boolean
  history: Record<string, unknown>[]
  game: Record<string, unknown> | null
  auto_draw: boolean
}

export class Match {
  rules: HouseRules
  seed: number | null
  scores = [0, 0, 0, 0]
  dealer = 0
  prevalent_wind = 0
  game_no = 0
  dealer_streak = 0
  first_dealer = 0
  over = false
  history: Record<string, unknown>[] = []
  game: Game | null = null
  auto_draw: boolean

  constructor(rules: HouseRules, seed: number | null = null, autoDraw = true) {
    this.rules = rules
    this.seed = seed
    this.auto_draw = autoDraw
    if (rules.match_mode === 'gambling') this.scores = [1, 2, 3, 4].map(() => rules.start_coins)
  }

  toJSON(): MatchState {
    return {
      seed: this.seed, scores: [...this.scores], dealer: this.dealer, prevalent_wind: this.prevalent_wind,
      game_no: this.game_no, dealer_streak: this.dealer_streak, first_dealer: this.first_dealer, over: this.over,
      // the history only feeds the server's records; keep the saved game small
      history: [], game: this.game ? this.game.toJSON() : null, auto_draw: this.auto_draw,
    }
  }

  static restore(rules: HouseRules, st: MatchState): Match {
    const m = new Match(rules, st.seed, st.auto_draw)
    Object.assign(m, { ...st, game: null })
    m.game = st.game ? Game.restore(rules, st.game) : null
    return m
  }

  startGame(): Game {
    const seed = this.seed === null ? null : this.seed * 1000 + this.game_no
    this.game = new Game(this.rules, { seed, dealer: this.dealer, prevalent_wind: this.prevalent_wind, auto_draw: this.auto_draw })
    return this.game
  }

  finishGame(): Record<string, any> { // eslint-disable-line @typescript-eslint/no-explicit-any
    const g = this.game!
    const st = settle(g, this.rules, this.scores)
    for (let i = 0; i < 4; i++) this.scores[i] += st.deltas[i]
    const record: Record<string, unknown> = {
      game_no: this.game_no, dealer: this.dealer, prevalent_wind: this.prevalent_wind, result: g.result, ...st,
      scores: [...this.scores],
    }
    this.advance(g)
    record.match_over = this.over
    return record
  }

  private advance(g: Game): void {
    const res = g.result!
    const dealerWon = res.winners.some((w: { seat: number }) => w.seat === g.dealer)
    this.game_no += 1
    if (this.rules.match_mode === 'tournament') {
      this.prevalent_wind = Math.floor(this.game_no / 4) % 4
      this.over = this.game_no >= this.rules.games_per_match
      if (this.rules.dealerStaysOnWin) {
        if (dealerWon) this.dealer_streak += 1
        else {
          this.dealer_streak = 0
          this.dealer = (this.dealer + 1) % 4
        }
        return
      }
      this.dealer = (this.first_dealer + this.game_no) % 4
      return
    }
    if (dealerWon || res.type === 'draw') {
      this.dealer_streak += 1
      return
    }
    this.dealer_streak = 0
    this.dealer = (this.dealer + 1) % 4
    if (this.dealer === this.first_dealer) this.prevalent_wind = (this.prevalent_wind + 1) % 4
  }
}

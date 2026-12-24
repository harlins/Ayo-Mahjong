/** House rules and their per-table fixes; a port of backend/app/engine/rules.py. */

export type Ruleset = 'kim_classic' | 'orama108' | 'hk' | 'mcr' | 'beginner'
export const RULESETS: Ruleset[] = ['kim_classic', 'orama108', 'hk', 'mcr', 'beginner']

export interface ScoreValues {
  zimo: number
  concealed: number
  replacement_win: number
  last_tile: number
  robbing_kong: number
  heavenly_earthly: number
  eight_flowers: number
  four_jokers: number
}

export const defaultValues = (): ScoreValues => ({
  zimo: 1,
  concealed: 2,
  replacement_win: 2,
  last_tile: 2,
  robbing_kong: 2,
  heavenly_earthly: 30,
  eight_flowers: 20,
  four_jokers: 10,
})

export class HouseRules {
  ruleset: Ruleset = 'orama108'
  use_jokers = true
  min_points = 5
  kim_discard_rule: 'locked' | 'allow_burn' | 'allow_deadhand' = 'locked'
  point_cap: number | null = null
  allow_multiple_winners = false
  missed_win_lock = false
  added_kong_from_discard = false
  kong_paid_on_draw = false
  match_mode: 'tournament' | 'gambling' = 'tournament'
  games_per_match = 8
  rate = 100
  gambling_kong_pay = false
  start_coins = 10000
  claim_timeout_s = 10
  hk_spicy: 'half' | 'full' = 'half'
  hk_discard_pays: 'all' | 'half' = 'all'
  hk_seven_pairs = false
  hk_flower_win = false
  /** House rule: flower faan count toward the minimum faan (off = 花不計起糊, flowers are only paid). */
  hk_flowers_count = false
  values: ScoreValues = defaultValues()

  constructor(init: Partial<HouseRules> = {}) {
    Object.assign(this, init)
    this.applyRuleset()
  }

  applyRuleset(): void {
    if (this.ruleset === 'beginner') {
      this.applyBeginner()
      return
    }
    if (this.ruleset === 'hk' || this.ruleset === 'mcr') {
      this.applyHkMcr()
      return
    }
    this.games_per_match = 8
    if (this.ruleset !== 'orama108') return
    this.missed_win_lock = true
    this.kim_discard_rule = 'allow_deadhand'
    this.kong_paid_on_draw = true
    this.allow_multiple_winners = false
    this.added_kong_from_discard = false
    this.point_cap = null
  }

  /** The Beginner table fixes everything but the Jokers and the rate. */
  private applyBeginner(): void {
    this.min_points = 0
    this.point_cap = null
    this.kim_discard_rule = 'locked'
    this.allow_multiple_winners = false
    this.missed_win_lock = false
    this.added_kong_from_discard = false
    this.kong_paid_on_draw = false
    this.gambling_kong_pay = false
    this.match_mode = 'gambling'
    this.games_per_match = 8
  }

  private applyHkMcr(): void {
    this.use_jokers = false
    this.kim_discard_rule = 'locked'
    this.kong_paid_on_draw = false
    this.gambling_kong_pay = false
    this.added_kong_from_discard = false
    if (this.ruleset === 'mcr') {
      this.min_points = 8
      this.point_cap = null
      this.allow_multiple_winners = false
      this.missed_win_lock = false
      this.games_per_match = 16
    } else {
      this.min_points = Math.max(0, Math.min(13, Math.trunc(Number(this.min_points))))
      if (this.point_cap !== 8 && this.point_cap !== 10 && this.point_cap !== 13) this.point_cap = 10
      this.games_per_match = 8
      if (this.hk_spicy !== 'half' && this.hk_spicy !== 'full') this.hk_spicy = 'half'
      if (this.hk_discard_pays !== 'all' && this.hk_discard_pays !== 'half') this.hk_discard_pays = 'all'
    }
  }

  /** Seven Pairs is a winning shape everywhere except Hong Kong without its house rule. */
  get sevenPairsOk(): boolean {
    return this.ruleset !== 'hk' || this.hk_seven_pairs
  }
  /** A winning dealer keeps the deal (PB ORAMA, Hong Kong); otherwise it always moves on. */
  get dealerStaysOnWin(): boolean {
    return this.ruleset === 'orama108' || this.ruleset === 'hk'
  }
  get orama(): boolean {
    return this.ruleset === 'orama108'
  }

  toDict(): Record<string, unknown> {
    const out: Record<string, unknown> = {}
    for (const k of FIELDS) out[k] = (this as unknown as Record<string, unknown>)[k]
    out.values = { ...this.values }
    return out
  }

  static fromDict(data: Record<string, unknown> | null | undefined): HouseRules {
    const d: Record<string, unknown> = { ...(data ?? {}) }
    if (d.match_mode === 'casual') d.match_mode = 'gambling'
    const init: Record<string, unknown> = {}
    for (const k of FIELDS) if (k in d && d[k] !== undefined) init[k] = d[k]
    const r = new HouseRules(init as Partial<HouseRules>)
    const vals = (d.values ?? {}) as Record<string, number>
    r.values = { ...defaultValues() }
    for (const k of Object.keys(r.values) as (keyof ScoreValues)[]) if (typeof vals[k] === 'number') r.values[k] = vals[k]
    if (r.values.four_jokers === 30) r.values.four_jokers = 10 // a game saved before December 24, 2026
    if (!RULESETS.includes(r.ruleset)) r.ruleset = 'orama108'
    if (r.match_mode !== 'tournament' && r.match_mode !== 'gambling') r.match_mode = 'tournament'
    r.rate = Math.max(1, Math.min(10_000, Math.trunc(Number(r.rate) || 1)))
    r.start_coins = 10_000
    r.use_jokers = !!r.use_jokers
    r.hk_seven_pairs = !!r.hk_seven_pairs
    r.hk_flower_win = !!r.hk_flower_win
    r.hk_flowers_count = !!r.hk_flowers_count
    if (![0, 3, 5].includes(r.min_points) && r.ruleset !== 'hk' && r.ruleset !== 'mcr') {
      r.min_points = Math.max(0, Math.trunc(Number(r.min_points) || 0))
    }
    r.applyRuleset()
    return r
  }
}

const FIELDS = [
  'ruleset', 'use_jokers', 'min_points', 'kim_discard_rule', 'point_cap', 'allow_multiple_winners',
  'missed_win_lock', 'added_kong_from_discard', 'kong_paid_on_draw', 'match_mode', 'games_per_match', 'rate',
  'gambling_kong_pay', 'start_coins', 'claim_timeout_s', 'hk_spicy', 'hk_discard_pays', 'hk_seven_pairs',
  'hk_flower_win', 'hk_flowers_count',
] as const

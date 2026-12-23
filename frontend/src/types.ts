import type { Ready } from './engine/ready'

export interface Meld {
  type: 'chow' | 'pong' | 'kong'
  kind: number
  tiles: number[]
  concealed: boolean
  from_seat: number | null
  added: boolean
}

export interface DiscardT {
  tile: number
  burned: boolean
  claimed: boolean
}

export interface PlayerView {
  seat: number
  wind: number
  hand: number[] | null
  hand_count: number
  melds: Meld[]
  flowers: number[]
  discards: DiscardT[]
  dead_hand: boolean
}

export interface Action {
  type: 'discard' | 'kong' | 'win' | 'pong' | 'chi' | 'pass'
  tile?: number
  tiles?: number[]
  kind?: number
  kong?: 'concealed' | 'added'
  joker?: boolean
  enabled?: boolean
  confirm?: boolean
  reason?: string | null
  points?: number
  min_points?: number
  instant?: string | null
  start?: number
}

export interface ScoreItem {
  key: string
  en: string
  local: string
  zh: string
  points: number
  count: number
}

export interface Winner {
  seat: number
  zimo: boolean
  points: number
  hand: number[]
  score: {
    items: ScoreItem[]
    total: number
    capped: boolean
    instant: string | null
    groups?: { type: string; kind: number; jokers: number; concealed: boolean }[]
  }
}

export interface HandResult {
  type: 'win' | 'draw'
  winners: Winner[]
  from_seat: number | null
  tile: number | null
}

export interface GameView {
  phase: 'play' | 'claim' | 'rob' | 'ended' | 'deal' | 'draw'
  dealer: number
  prevalent_wind: number
  current: number
  live_remaining: number
  indicator: number | null
  joker_kinds: number[]
  players: PlayerView[]
  pending: { kind: string; seat: number; tile: number } | null
  drawn_tile: number | null
  actions: Action[]
  awaiting: number[]
  result: HandResult | null
}

export interface HandRecord {
  game_no: number
  dealer: number
  prevalent_wind: number
  result: HandResult
  deltas: number[]
  lines: { from: number | null; to: number; amount: number; why: string; calc?: string }[]
  // Hong Kong / MCR: how the winner's score became payments
  conv?: { seat: number; kind: 'hk' | 'mcr'; faan?: number; base?: number; spicy?: string; points?: number }[]
  scores: number[]
  match_over: boolean
  replaced?: { seat: number; old: string; new: string }[]
  player_bankrupt?: boolean
}

export interface MatchInfo {
  scores: number[]
  game_no: number
  games_total: number | null
  mode: 'tournament' | 'gambling'
  rate: number | null
  bankrupt: boolean
  dealer_streak: number
  over: boolean
  names: string[]
  levels: string[]
}

export interface RefRow {
  key: string
  en: string
  local: string
  zh: string
  points: string
  section: string
}

export interface GameEvent {
  e: string
  seat?: number
  seats?: number[]
  from_seat?: number | null
  type?: string
  tile?: number
  tiles?: number[]
  kind?: number
  kong?: string
  burned?: boolean
  replacement?: boolean
}

export interface StateMsg {
  type: 'state'
  view: GameView
  events: GameEvent[]
  full: boolean
  forecast?: Forecast | null
  /** what you wait for once you are one tile away */
  ready?: Ready | null
  /** tiles still missing for a complete hand */
  away?: number | null
  build?: string | null
  notes: { seat: number; text: string }[]
  deadline_ms: number | null
  match: MatchInfo
  hand_end: HandRecord | null
  rules?: Record<string, unknown>
  reference?: RefRow[]
}

export interface Rules {
  ruleset: 'kim_classic' | 'orama108' | 'hk' | 'mcr' | 'beginner'
  use_jokers: boolean
  min_points: number
  kim_discard_rule: 'locked' | 'allow_burn' | 'allow_deadhand'
  point_cap: number | null
  allow_multiple_winners: boolean
  missed_win_lock: boolean
  kong_paid_on_draw: boolean
  added_kong_from_discard: boolean
  match_mode: 'tournament' | 'gambling'
  games_per_match: number
  rate: number
  gambling_kong_pay: boolean
  claim_timeout_s: number
  hk_spicy?: 'half' | 'full'
  hk_discard_pays?: 'all' | 'half'
  hk_seven_pairs?: boolean
  hk_flower_win?: boolean
  hk_flowers_count?: boolean
}

export interface Wallet {
  player: number
  bots: { name: string; coins: number }[]
  start_coins: number
  bankrupt: boolean
}

/** What your own hand already scores. */
export interface Forecast {
  now: number
  items: { key: string; points: number }[]
  with_joker: boolean
  min_points: number
}

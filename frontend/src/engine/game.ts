/** One hand: the authoritative state machine; a port of backend/app/engine/game.py.
 *
 * Seats 0..3 in turn order (seat + 1 is next). Seat wind = (seat - dealer) % 4, so the dealer is East.
 * Phases: deal, play, claim, rob, draw (pause before the next normal draw), ended.
 */

import { HouseRules } from './rules'
import { instantScore, resultDict, scoreWin } from './scoring'
import { meld, qualifying, winContext, type Meld, type ScoreResult } from './stypes'
import { JOKER_KIND, NUM_PLAY_KINDS, Rng, countOf, isFlower, mod, tileKind } from './tiles'
import { Wall, beginnerWall, jokerKinds, type WallState } from './wall'

export class IllegalAction extends Error {}

export interface Discard {
  tile: number
  burned: boolean
  claimed: boolean
}

export interface Player {
  seat: number
  hand: number[]
  melds: Meld[]
  flowers: number[]
  discards: Discard[]
  dead_hand: boolean
  locked_win_kinds: number[]
  win_locked: boolean
  has_claimed: boolean
}

/** A legal action or a submitted one; the fields depend on the type. */
export type Action = Record<string, any> & { type: string } // eslint-disable-line @typescript-eslint/no-explicit-any
export type GameEvent = Record<string, unknown> & { e: string }

interface Pending {
  kind: 'discard' | 'rob'
  seat: number
  tile: number
  options: Record<number, Action[]>
}

const newPlayer = (seat: number): Player => ({
  seat, hand: [], melds: [], flowers: [], discards: [], dead_hand: false, locked_win_kinds: [], win_locked: false,
  has_claimed: false,
})

const removeOne = (xs: number[], x: number) => {
  const i = xs.indexOf(x)
  if (i < 0) throw new Error(`tile ${x} not in list`)
  xs.splice(i, 1)
}

const SAVED = [
  'auto_draw', 'dealer', 'prevalent_wind', 'jokers', 'players', 'events', 'phase', 'current', 'can_self_win',
  'drawn_tile', 'from_tail', 'replacement_kong', 'kong_chain', 'last_tile', 'discard_count', 'claims_made',
  'pending', 'responses', 'result',
] as const

const wallSetup = (rules: HouseRules) => (rules.ruleset === 'beginner' ? beginnerWall(rules.use_jokers) : undefined)

export class Game {
  rules: HouseRules
  auto_draw: boolean
  dealer: number
  prevalent_wind: number
  wall: Wall
  jokers: number[]
  players: Player[]
  events: GameEvent[] = []
  phase = 'deal'
  current: number
  can_self_win = false
  drawn_tile: number | null = null
  from_tail = false
  replacement_kong = false
  kong_chain = 0
  last_tile = false
  discard_count = 0
  claims_made = false
  pending: Pending | null = null
  responses: Record<number, Action> = {}
  result: Record<string, any> | null = null // eslint-disable-line @typescript-eslint/no-explicit-any

  constructor(
    rules?: HouseRules | null,
    opts: { seed?: number | null; dealer?: number; prevalent_wind?: number; wall_tiles?: number[] | null; auto_draw?: boolean; noDeal?: boolean } = {},
  ) {
    this.rules = rules ?? new HouseRules()
    this.auto_draw = opts.auto_draw ?? true
    this.dealer = opts.dealer ?? 0
    this.prevalent_wind = opts.prevalent_wind ?? 0
    this.wall = new Wall(new Rng(opts.seed), opts.wall_tiles, wallSetup(this.rules))
    this.jokers = !this.rules.use_jokers ? [] : this.wall.indicatorKind === null ? [JOKER_KIND] : jokerKinds(this.wall.indicatorKind)
    this.players = [0, 1, 2, 3].map(newPlayer)
    this.current = this.dealer
    if (!opts.noDeal) this.deal()
  }

  // ------------------------------------------------------------------ persistence
  toJSON(): Record<string, unknown> {
    const out: Record<string, unknown> = { wall: this.wall.toJSON() }
    for (const k of SAVED) out[k] = (this as unknown as Record<string, unknown>)[k]
    return JSON.parse(JSON.stringify(out))
  }

  static restore(rules: HouseRules, st: Record<string, unknown>): Game {
    const g = new Game(rules, { noDeal: true, wall_tiles: (st.wall as WallState).tiles })
    g.wall = Wall.restore(st.wall as WallState, wallSetup(rules))
    for (const k of SAVED) (g as unknown as Record<string, unknown>)[k] = st[k]
    return g
  }

  // ------------------------------------------------------------------ helpers
  seatWind(seat: number): number {
    return mod(seat - this.dealer, 4)
  }
  isJoker(t: number): boolean {
    return this.jokers.includes(tileKind(t))
  }
  nextSeat(seat: number): number {
    return (seat + 1) % 4
  }
  private emit(e: string, kw: Record<string, unknown> = {}): void {
    this.events.push({ e, ...kw })
  }
  handSplit(tiles: number[]): [number[], number] {
    const kinds: number[] = []
    let jokers = 0
    for (const t of tiles) {
      const k = tileKind(t)
      if (this.jokers.includes(k)) jokers++
      else kinds.push(k)
    }
    return [kinds, jokers]
  }
  get liveRemaining(): number {
    return this.wall.liveRemaining
  }

  // ------------------------------------------------------------------ deal & flowers
  private deal(): void {
    for (let r = 0; r < 13; r++) for (let s = 0; s < 4; s++) this.players[(this.dealer + s) % 4].hand.push(this.wall.draw())
    this.players[this.dealer].hand.push(this.wall.draw())
    this.emit('deal', { dealer: this.dealer, indicator: this.rules.use_jokers ? this.wall.indicatorTile : null })
    let changed = true
    while (changed) {
      changed = false
      for (let i = 0; i < 4; i++) {
        const p = this.players[(this.dealer + i) % 4]
        for (;;) {
          const fl = p.hand.filter((t) => isFlower(tileKind(t)) && !this.isJoker(t))
          if (!fl.length) break
          for (const t of fl) {
            removeOne(p.hand, t)
            p.flowers.push(t)
            this.emit('flower', { seat: p.seat, tile: t })
            if (!this.wall.canDrawTail()) {
              this.endDraw()
              return
            }
            p.hand.push(this.wall.drawTail())
            changed = true
          }
        }
      }
    }
    this.phase = 'play'
    this.current = this.dealer
    this.can_self_win = true
    this.drawn_tile = null
  }

  private revealFlowersAfterDraw(seat: number, tile: number): number | null {
    const p = this.players[seat]
    while (isFlower(tileKind(tile)) && !this.isJoker(tile)) {
      removeOne(p.hand, tile)
      p.flowers.push(tile)
      this.emit('flower', { seat, tile })
      if (!this.wall.canDrawTail()) return null
      tile = this.wall.drawTail()
      p.hand.push(tile)
      this.from_tail = true
      this.replacement_kong = false
    }
    return tile
  }

  // ------------------------------------------------------------------ drawing
  private drawFor(seat: number): void {
    if (!this.wall.canDraw()) {
      this.endDraw()
      return
    }
    this.current = seat
    const p = this.players[seat]
    p.locked_win_kinds = []
    const tile = this.wall.draw()
    p.hand.push(tile)
    this.from_tail = false
    this.replacement_kong = false
    this.kong_chain = 0
    this.last_tile = !this.wall.canDraw()
    this.emit('draw', { seat })
    const final = this.revealFlowersAfterDraw(seat, tile)
    if (final === null) {
      this.endDraw()
      return
    }
    this.drawn_tile = final
    this.can_self_win = true
    this.phase = 'play'
  }

  private drawReplacement(seat: number): void {
    if (!this.wall.canDrawTail()) {
      this.endDraw()
      return
    }
    const p = this.players[seat]
    const tile = this.wall.drawTail()
    p.hand.push(tile)
    this.from_tail = true
    this.replacement_kong = true
    this.kong_chain += 1
    this.last_tile = false
    this.emit('draw', { seat, replacement: true })
    const final = this.revealFlowersAfterDraw(seat, tile)
    if (final === null) {
      this.endDraw()
      return
    }
    this.drawn_tile = final
    this.can_self_win = true
    this.current = seat
    this.phase = 'play'
  }

  // ------------------------------------------------------------------ win evaluation
  evaluateWin(seat: number, extraTile: number | null = null, robbing = false): ScoreResult | null {
    const p = this.players[seat]
    const tiles = extraTile !== null ? [...p.hand, extraTile] : [...p.hand]
    const [kinds, jokers] = this.handSplit(tiles)
    if (kinds.some((k) => k >= NUM_PLAY_KINDS)) return null
    const zimo = extraTile === null
    let instant: string | null = null
    if (zimo) {
      const r = this.rules
      if (p.flowers.length === 8 && r.ruleset !== 'mcr' && (r.ruleset !== 'hk' || r.hk_flower_win)) instant = 'eight_flowers'
      else if (jokers >= 4) instant = 'four_jokers'
    }
    const winTile = extraTile !== null ? extraTile : this.drawn_tile
    const ctx = winContext(kinds, jokers, p.melds, p.flowers.map(tileKind), this.seatWind(seat), this.prevalent_wind, {
      zimo,
      replacement: zimo && this.from_tail,
      last_tile: zimo && this.last_tile && !this.from_tail,
      robbing_kong: robbing,
      heavenly: zimo && seat === this.dealer && this.discard_count === 0 && !this.claims_made && this.drawn_tile === null,
      earthly: !zimo && !robbing && seat !== this.dealer && this.discard_count === 1 && !this.claims_made,
      win_kind: winTile !== null ? tileKind(winTile) : null,
      win_visible: winTile !== null ? this.visibleCopies(winTile) : 0,
      last_discard: !zimo && !robbing && !this.wall.canDraw(),
      replacement_kong: zimo && this.from_tail && this.replacement_kong,
      kong_chain: zimo && this.from_tail ? this.kong_chain : 0,
    })
    // classic KIM: four Jokers win at once for a little, or stay in the hand and pay more once it is complete
    if (instant === 'four_jokers' && this.rules.ruleset === 'kim_classic' && 3 * p.melds.length + kinds.length + jokers === 14) {
      const full = scoreWin(ctx, this.rules)
      if (full) return full
    }
    if (instant) return instantScore(instant, this.rules)
    if (3 * p.melds.length + kinds.length + jokers !== 14) return null
    return scoreWin(ctx, this.rules)
  }

  private visibleCopies(tile: number): number {
    const k = tileKind(tile)
    let n = 0
    for (const q of this.players) {
      n += q.discards.filter((d) => !d.claimed && d.tile !== tile && tileKind(d.tile) === k).length
      for (const m of q.melds) {
        if (m.type === 'kong' && m.concealed) continue
        n += m.tiles.filter((t) => t >= 0 && t !== tile && tileKind(t) === k).length
      }
    }
    return n
  }

  private winOption(seat: number, extraTile: number | null, robbing = false): Action | null {
    const res = this.evaluateWin(seat, extraTile, robbing)
    if (res === null) return null
    const p = this.players[seat]
    let reason: string | null = null
    if (p.dead_hand) reason = 'dead_hand'
    else if (p.win_locked || (extraTile !== null && p.locked_win_kinds.includes(tileKind(extraTile)))) reason = 'missed_win'
    else if (res.instant === null && qualifying(res) < this.rules.min_points) reason = 'not_enough_points'
    return {
      type: 'win', points: qualifying(res), min_points: this.rules.min_points, enabled: reason === null, reason,
      instant: res.instant,
    }
  }

  // ------------------------------------------------------------------ legal actions
  legalActions(seat: number): Action[] {
    if (this.phase === 'play') return seat === this.current ? this.playActions(seat) : []
    if (this.phase === 'claim' || this.phase === 'rob') {
      if (seat in this.responses) return []
      return [...(this.pending!.options[seat] ?? [])]
    }
    return []
  }

  awaiting(): number[] {
    if (this.phase === 'play') return [this.current]
    if (this.phase === 'claim' || this.phase === 'rob') {
      // in turn order from the discarder, as the options were made (integer object keys would sort ascending)
      const src = this.pending!.seat
      return Object.keys(this.pending!.options).map(Number).filter((s) => !(s in this.responses))
        .sort((a, b) => mod(a - src, 4) - mod(b - src, 4))
    }
    return []
  }

  private playActions(seat: number): Action[] {
    const p = this.players[seat]
    const acts: Action[] = []
    if (this.can_self_win) {
      const w = this.winOption(seat, null)
      if (w) acts.push(w)
    }
    // MCR: no Kong in the same turn as a Chi or Pong (only after drawing a tile)
    if (this.wall.canDrawTail() && (this.can_self_win || this.rules.ruleset !== 'mcr')) {
      const kinds = p.hand.filter((t) => !this.isJoker(t)).map(tileKind)
      for (const k of [...new Set(kinds)].sort((a, b) => a - b)) {
        if (k < NUM_PLAY_KINDS && countOf(kinds, k) === 4) acts.push({ type: 'kong', kind: k, kong: 'concealed' })
      }
      for (const m of p.melds) if (m.type === 'pong' && kinds.includes(m.kind)) acts.push({ type: 'kong', kind: m.kind, kong: 'added' })
    }
    const allJokers = p.hand.every((t) => this.isJoker(t))
    const rule = this.rules.kim_discard_rule
    for (const t of p.hand) {
      if (this.isJoker(t)) {
        if (rule === 'locked' && !allJokers) {
          acts.push({ type: 'discard', tile: t, joker: true, enabled: false, reason: 'joker_locked' })
          continue
        }
        acts.push({ type: 'discard', tile: t, joker: true, enabled: true, confirm: rule !== 'locked' })
      } else acts.push({ type: 'discard', tile: t, enabled: true })
    }
    return acts
  }

  private claimOptions(discarder: number, tile: number): Record<number, Action[]> {
    const k = tileKind(tile)
    const options: Record<number, Action[]> = {}
    for (const off of [1, 2, 3]) {
      const s = (discarder + off) % 4
      const p = this.players[s]
      const acts: Action[] = []
      const w = this.winOption(s, tile)
      if (w) acts.push(w)
      const same = p.hand.filter((t) => tileKind(t) === k && !this.isJoker(t))
      if (same.length >= 2) acts.push({ type: 'pong', tiles: same.slice(0, 2) })
      if (same.length >= 3 && this.wall.canDrawTail()) acts.push({ type: 'kong', tiles: same.slice(0, 3) })
      if (this.rules.added_kong_from_discard && this.wall.canDrawTail() && p.melds.some((m) => m.type === 'pong' && m.kind === k)) {
        acts.push({ type: 'kong', tiles: [], kong: 'added' })
      }
      if (off === 1 && k < 27) acts.push(...this.chiOptions(p, k))
      if (acts.length) {
        acts.push({ type: 'pass' })
        options[s] = acts
      }
    }
    return options
  }

  private chiOptions(p: Player, k: number): Action[] {
    const base = Math.floor(k / 9) * 9
    const r = k - base
    const byKind = new Map<number, number>()
    for (const t of p.hand) if (!this.isJoker(t) && !byKind.has(tileKind(t))) byKind.set(tileKind(t), t)
    const out: Action[] = []
    for (const [a, b] of [[r - 2, r - 1], [r - 1, r + 1], [r + 1, r + 2]]) {
      if (a >= 0 && a <= 8 && b >= 0 && b <= 8 && byKind.has(base + a) && byKind.has(base + b)) {
        out.push({ type: 'chi', tiles: [byKind.get(base + a)!, byKind.get(base + b)!], start: base + Math.min(a, r) })
      }
    }
    return out
  }

  // ------------------------------------------------------------------ applying actions
  submit(seat: number, action: Action): void {
    if (this.phase === 'ended') throw new IllegalAction('hand is over')
    if (this.phase === 'play') {
      if (seat !== this.current) throw new IllegalAction('not your turn')
      this.applyPlay(seat, action)
    } else if (this.phase === 'claim' || this.phase === 'rob') this.applyResponse(seat, action)
    else throw new IllegalAction(`bad phase ${this.phase}`)
  }

  private match(seat: number, action: Action): Action {
    const t = action.type
    const sortN = (xs: number[]) => [...xs].sort((a, b) => a - b).join(',')
    for (const a of this.legalActions(seat)) {
      if (a.type !== t) continue
      if (t === 'discard' && a.tile !== action.tile) continue
      if (t === 'kong' && 'kind' in a && a.kind !== action.kind) continue
      if (t === 'chi' && sortN(a.tiles) !== sortN(action.tiles ?? [])) continue
      if (a.enabled === false) throw new IllegalAction(a.reason || 'disabled')
      return a
    }
    throw new IllegalAction(`illegal action ${JSON.stringify(action)}`)
  }

  private applyPlay(seat: number, action: Action): void {
    const a = this.match(seat, action)
    const p = this.players[seat]
    if (a.type === 'win') {
      const res = this.evaluateWin(seat, null)!
      this.endWin([[seat, res]], null, this.drawn_tile)
      return
    }
    if (a.type === 'kong') {
      this.selfKong(seat, a)
      return
    }
    const tile: number = a.tile
    removeOne(p.hand, tile)
    p.win_locked = false
    const burned = this.isJoker(tile)
    if (burned && this.rules.kim_discard_rule === 'allow_deadhand') p.dead_hand = true
    p.discards.push({ tile, burned, claimed: false })
    this.discard_count += 1
    this.can_self_win = false
    this.drawn_tile = null
    this.emit('discard', { seat, tile, burned })
    if (burned) {
      this.advanceAfter(seat)
      return
    }
    const options = this.claimOptions(seat, tile)
    if (!Object.keys(options).length) {
      this.advanceAfter(seat)
      return
    }
    this.phase = 'claim'
    this.pending = { kind: 'discard', seat, tile, options }
    this.responses = {}
  }

  private selfKong(seat: number, a: Action): void {
    const p = this.players[seat]
    const k: number = a.kind
    if (a.kong === 'concealed') {
      const tiles = p.hand.filter((t) => tileKind(t) === k && !this.isJoker(t)).slice(0, 4)
      for (const t of tiles) removeOne(p.hand, t)
      p.melds.push(meld('kong', k, tiles, { concealed: true }))
      this.emit('kong', { seat, kind: k, kong: 'concealed', tiles })
      this.claims_made = true
      this.drawReplacement(seat)
      return
    }
    const tile = p.hand.find((t) => tileKind(t) === k && !this.isJoker(t))!
    const options: Record<number, Action[]> = {}
    for (const off of [1, 2, 3]) {
      const s = (seat + off) % 4
      const w = this.winOption(s, tile, true)
      if (w) options[s] = [w, { type: 'pass' }]
    }
    this.emit('kong_attempt', { seat, kind: k, tile })
    if (Object.keys(options).length) {
      this.phase = 'rob'
      this.pending = { kind: 'rob', seat, tile, options }
      this.responses = {}
      return
    }
    this.completeAddedKong(seat, tile)
  }

  private completeAddedKong(seat: number, tile: number): void {
    const p = this.players[seat]
    const k = tileKind(tile)
    removeOne(p.hand, tile)
    const m = p.melds.find((x) => x.type === 'pong' && x.kind === k)!
    m.type = 'kong'
    m.added = true
    m.tiles.push(tile)
    this.emit('kong', { seat, kind: k, kong: 'added', tiles: [...m.tiles] })
    this.drawReplacement(seat)
  }

  private applyResponse(seat: number, action: Action): void {
    const pend = this.pending!
    if (!(seat in pend.options) || seat in this.responses) throw new IllegalAction('no decision pending for this seat')
    const a = this.match(seat, action)
    this.responses[seat] = { ...a, ...('tiles' in action ? { tiles: action.tiles } : {}) }
    if (a.type === 'pass') {
      for (const o of pend.options[seat]) {
        if (o.type === 'win' && o.enabled && this.rules.missed_win_lock) {
          const p = this.players[seat]
          if (this.rules.orama) p.win_locked = true
          else if (!p.locked_win_kinds.includes(tileKind(pend.tile))) p.locked_win_kinds.push(tileKind(pend.tile))
        }
      }
    }
    if (Object.keys(this.responses).length === Object.keys(pend.options).length) this.resolve()
  }

  private resolve(): void {
    const pend = this.pending!
    const src = pend.seat
    const tile = pend.tile
    const order = [1, 2, 3].map((o) => (src + o) % 4)
    let winners = order.filter((s) => this.responses[s]?.type === 'win')
    if (winners.length) {
      if (!this.rules.allow_multiple_winners) winners = winners.slice(0, 1)
      const robbing = pend.kind === 'rob'
      const results: [number, ScoreResult][] = winners.map((s) => [s, this.evaluateWin(s, tile, robbing)!])
      if (robbing) removeOne(this.players[src].hand, tile)
      else this.players[src].discards[this.players[src].discards.length - 1].claimed = true
      this.endWin(results, src, tile)
      return
    }
    if (pend.kind === 'rob') {
      this.phase = 'play'
      this.pending = null
      this.responses = {}
      this.completeAddedKong(src, tile)
      return
    }
    for (const s of order) {
      const r = this.responses[s]
      if (r && (r.type === 'pong' || r.type === 'kong')) {
        this.claimSet(s, src, tile, r.type, r.tiles)
        return
      }
    }
    for (const s of order) {
      const r = this.responses[s]
      if (r && r.type === 'chi') {
        this.claimSet(s, src, tile, 'chi', r.tiles)
        return
      }
    }
    this.pending = null
    this.responses = {}
    this.advanceAfter(src)
  }

  private claimSet(seat: number, src: number, tile: number, typ: string, tiles: number[]): void {
    const p = this.players[seat]
    const sd = this.players[src].discards
    sd[sd.length - 1].claimed = true
    this.kong_chain = 0
    if (typ === 'kong' && !tiles.length) {
      const m = p.melds.find((x) => x.type === 'pong' && x.kind === tileKind(tile))!
      m.type = 'kong'
      m.added = true
      m.tiles.push(tile)
      p.has_claimed = true
      this.claims_made = true
      this.pending = null
      this.responses = {}
      this.emit('claim', { seat, from_seat: src, type: 'kong', tile, tiles: [...m.tiles], added: true })
      this.current = seat
      this.drawn_tile = null
      this.can_self_win = false
      this.drawReplacement(seat)
      return
    }
    for (const t of tiles) removeOne(p.hand, t)
    const all = [...tiles, tile].sort((a, b) => tileKind(a) - tileKind(b))
    const m =
      typ === 'chi' ? meld('chow', tileKind(all[0]), all, { from_seat: src })
        : meld(typ === 'pong' ? 'pong' : 'kong', tileKind(tile), all, { from_seat: src })
    p.melds.push(m)
    p.has_claimed = true
    this.claims_made = true
    this.pending = null
    this.responses = {}
    this.emit('claim', { seat, from_seat: src, type: typ, tile, tiles: all })
    this.current = seat
    this.drawn_tile = null
    this.can_self_win = false
    if (typ === 'kong') this.drawReplacement(seat)
    else this.phase = 'play'
  }

  private advanceAfter(seat: number): void {
    this.pending = null
    this.responses = {}
    if (this.auto_draw) {
      this.phase = 'play'
      this.drawFor(this.nextSeat(seat))
    } else {
      this.phase = 'draw'
      this.current = this.nextSeat(seat)
    }
  }

  continueDraw(): void {
    if (this.phase !== 'draw') throw new IllegalAction('no draw pending')
    this.phase = 'play'
    this.drawFor(this.current)
  }

  // ------------------------------------------------------------------ endings
  private endDraw(): void {
    this.phase = 'ended'
    this.pending = null
    this.result = { type: 'draw', winners: [], from_seat: null, tile: null }
    this.emit('draw_game')
  }

  private endWin(results: [number, ScoreResult][], fromSeat: number | null, tile: number | null): void {
    this.phase = 'ended'
    this.pending = null
    const winners = results.map(([s, res]) => ({
      seat: s,
      zimo: fromSeat === null,
      score: resultDict(res),
      points: res.total,
      hand: [...this.players[s].hand, ...(fromSeat !== null && tile !== null ? [tile] : [])],
    }))
    this.result = { type: 'win', winners, from_seat: fromSeat, tile }
    this.emit('win', { seats: winners.map((w) => w.seat), from_seat: fromSeat, tile })
  }

  // ------------------------------------------------------------------ views
  kongMelds(seat: number): Meld[] {
    return this.players[seat].melds.filter((m) => m.type === 'kong')
  }

  view(seat: number | null, revealAll = false) {
    const ended = this.phase === 'ended'
    const players = this.players.map((p) => {
      const show = revealAll || ended || p.seat === seat
      const melds = p.melds.map((m) => {
        const d = { ...m, tiles: [...m.tiles] }
        if (m.concealed && !show) d.tiles = [m.tiles[0], -1, -1, m.tiles[3]]
        return d
      })
      return {
        seat: p.seat,
        wind: this.seatWind(p.seat),
        hand: show ? [...p.hand].sort((a, b) => tileKind(a) - tileKind(b) || a - b) : null,
        hand_count: p.hand.length,
        melds,
        flowers: [...p.flowers],
        discards: p.discards.map((d) => ({ ...d })),
        dead_hand: p.dead_hand,
      }
    })
    const pend = this.pending ? { kind: this.pending.kind, seat: this.pending.seat, tile: this.pending.tile } : null
    return {
      phase: this.phase,
      dealer: this.dealer,
      prevalent_wind: this.prevalent_wind,
      current: this.current,
      live_remaining: this.wall.liveRemaining,
      indicator: this.rules.use_jokers ? this.wall.indicatorTile : null,
      joker_kinds: [...this.jokers].sort((a, b) => a - b),
      players,
      pending: pend,
      drawn_tile: seat === this.current ? this.drawn_tile : null,
      actions: seat !== null ? this.legalActions(seat) : [],
      awaiting: this.awaiting(),
      result: this.result,
    }
  }
}

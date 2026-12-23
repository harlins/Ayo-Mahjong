/** A running match in the browser: one human (seat 0) against three bots.
 *
 * It hands "state" messages to a
 * callback, so the UI is the same for the server build and the standalone build. The game and the gambling
 * wallet are kept in localStorage, so a refresh resumes the game.
 */

import { advise, tilesAway, type Advice } from './advice'
import { HeuristicBot, type Level } from './bot'
import { forecast } from './forecast'
import { IllegalAction, type Action } from './game'
import { ready } from './ready'
import { HouseRules } from './rules'
import { referenceTable } from './scoring'
import { Match, type MatchState } from './settlement'
import { Rng } from './tiles'

export const HUMAN = 0
const BOT_NAMES = ['Sari', 'Budi', 'Wayan']
const SPEED_FACTOR: Record<string, number> = { slow: 1.6, normal: 1.0, fast: 0.5 }
const THINK_S: Record<string, [number, number]> = { easy: [1.3, 2.0], normal: [0.9, 1.5], hard: [0.6, 1.1] }
const REACT_S: Record<string, [number, number]> = { easy: [1.2, 1.8], normal: [0.7, 1.2], hard: [0.35, 0.7] }
const DISCARD_PAUSE_S = 0.8

export const START_COINS = 10_000
const BOT_POOL = [
  'Sari', 'Budi', 'Wayan', 'Dewi', 'Agus', 'Rina', 'Joko', 'Putu', 'Siti', 'Andi',
  'Lestari', 'Bayu', 'Made', 'Intan', 'Rudi', 'Nyoman', 'Fitri', 'Hendra', 'Yanti', 'Eko',
  'Ketut', 'Melati', 'Dimas', 'Ayu', 'Bambang', 'Wulan', 'Gilang', 'Kartika', 'Yusuf', 'Mega',
]

const SESSION_KEY = 'jmi.session'
const WALLET_KEY = 'jmi.wallet'

// ------------------------------------------------------------------ wallet (gambling coins)
export interface WalletData {
  player: number
  bots: { name: string; coins: number }[]
  replaced: number
  resets: number
}

export const freshWallet = (): WalletData => ({
  player: START_COINS, bots: BOT_NAMES.map((name) => ({ name, coins: START_COINS })), replaced: 0, resets: 0,
})

export function loadWallet(): WalletData {
  try {
    const w = JSON.parse(localStorage.getItem(WALLET_KEY) ?? 'null')
    if (w && Array.isArray(w.bots)) return w
  } catch {
    /* fall through */
  }
  const w = freshWallet()
  saveWallet(w)
  return w
}

export const saveWallet = (w: WalletData) => localStorage.setItem(WALLET_KEY, JSON.stringify(w))

export function walletInfo(w: WalletData = loadWallet()) {
  return { ...w, start_coins: START_COINS, bankrupt: w.player <= 0 }
}

/** Give a bankrupt player fresh coins; false while they still have coins. */
export function resetPlayerWallet(): boolean {
  const w = loadWallet()
  if (w.player > 0) return false
  w.player = START_COINS
  w.resets += 1
  saveWallet(w)
  return true
}

function newBotName(taken: string[], rng: Rng): string {
  const free = BOT_POOL.filter((n) => !taken.includes(n))
  return free.length ? rng.choice(free) : `${rng.choice(BOT_POOL)} ${rng.int(2, 99)}`
}

function replaceBankruptBots(w: WalletData, rng: Rng) {
  const out: { seat: number; old: string; new: string }[] = []
  w.bots.forEach((b, i) => {
    if (b.coins <= 0) {
      const name = newBotName(w.bots.map((x) => x.name), rng)
      out.push({ seat: i + 1, old: b.name, new: name })
      w.bots[i] = { name, coins: START_COINS }
      w.replaced += 1
    }
  })
  return out
}

// ------------------------------------------------------------------ inbox
type Msg = { type: string; action?: Action }

class Inbox {
  private q: Msg[] = []
  private waiter: ((m: Msg) => void) | null = null

  put(m: Msg): void {
    if (this.waiter) {
      const w = this.waiter
      this.waiter = null
      w(m)
    } else this.q.push(m)
  }

  get(): Promise<Msg> {
    const m = this.q.shift()
    if (m) return Promise.resolve(m)
    return new Promise((resolve) => (this.waiter = resolve))
  }

  /** Forget taps that came in before the current decision (a second tap on a button that was still on screen). */
  drop(): void {
    this.q = this.q.filter((m) => m.type === 'sync' || m.type === 'stop')
  }
}

class Stopped extends Error {}

// ------------------------------------------------------------------ session
export interface SessionOptions {
  id?: string
  rules: Record<string, unknown>
  opponents: string[]
  player_name: string
  bot_speed: string
  seed?: number | null
}

interface Saved {
  id: string
  rules: Record<string, unknown>
  match: MatchState
  opponents: string[]
  bot_speed: string
  seed: number | null
  names: string[]
  wallet: WalletData | null
  hand_record: Record<string, unknown> | null
}

export const newGameId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')

export type Listener = (msg: Record<string, unknown>) => void

export class LocalSession {
  id: string
  rules: HouseRules
  match: Match
  opponents: string[]
  bot_speed: string
  seed: number | null
  names: string[]
  wallet: WalletData | null = null
  hand_record: Record<string, any> | null = null // eslint-disable-line @typescript-eslint/no-explicit-any
  private listener: Listener
  private speed = 1
  private rng!: Rng
  private bots: Record<number, HeuristicBot> = {}
  private inbox = new Inbox()
  private events_sent = 0
  private stopped = false
  private wake: (() => void)[] = []

  private constructor(listener: Listener, s: Omit<Saved, 'match'> & { match: Match }) {
    this.listener = listener
    this.id = s.id
    this.rules = s.match.rules
    this.match = s.match
    this.opponents = s.opponents
    this.bot_speed = s.bot_speed
    this.seed = s.seed
    this.names = s.names
    this.wallet = s.wallet
    this.hand_record = s.hand_record
    this.setupRuntime()
  }

  static create(opts: SessionOptions, listener: Listener): LocalSession {
    const rules = HouseRules.fromDict(opts.rules)
    rules.use_jokers = rules.use_jokers && rules.ruleset !== 'hk' && rules.ruleset !== 'mcr'
    const seed = opts.seed ?? null
    const match = new Match(rules, seed, false)
    const name = (opts.player_name || 'You').slice(0, 20)
    const s = new LocalSession(listener, {
      id: opts.id ?? newGameId(), rules: rules.toDict(), match, opponents: opts.opponents,
      bot_speed: opts.bot_speed, seed, names: [name, ...BOT_NAMES], wallet: null, hand_record: null,
    })
    if (rules.match_mode === 'gambling') {
      // every new gambling game starts everyone at 10,000; the wallet then follows this game
      s.wallet = freshWallet()
      saveWallet(s.wallet)
      s.names = [name, ...s.wallet.bots.map((b) => b.name)]
      s.match.scores = [s.wallet.player, ...s.wallet.bots.map((b) => b.coins)]
    }
    s.match.startGame()
    s.save()
    return s
  }

  /** The game saved in this browser, if any. */
  static restore(listener: Listener): LocalSession | null {
    try {
      const st = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as Saved | null
      if (!st) return null
      const rules = HouseRules.fromDict(st.rules)
      const match = Match.restore(rules, st.match)
      if (!match.game) return null
      return new LocalSession(listener, { ...st, match })
    } catch (e) {
      console.warn('could not restore the saved game', e)
      return null
    }
  }

  static hasSaved(): { mode: string; over: boolean } | null {
    try {
      const st = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as Saved | null
      return st ? { mode: String(st.rules.match_mode), over: st.match.over } : null
    } catch {
      return null
    }
  }

  private setupRuntime(): void {
    this.speed = SPEED_FACTOR[this.bot_speed] ?? 1
    this.rng = new Rng(this.seed)
    this.opponents.forEach((lv, i) => {
      const seat = i + 1
      this.bots[seat] = new HeuristicBot(lv as Level, this.seed === null ? null : this.seed + seat)
    })
  }

  save(): void {
    const st: Saved = {
      id: this.id, rules: this.rules.toDict(), match: this.match.toJSON(), opponents: this.opponents,
      bot_speed: this.bot_speed, seed: this.seed, names: this.names, wallet: this.wallet, hand_record: this.hand_record,
    }
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(st))
    } catch (e) {
      console.warn('could not save the game', e)
    }
  }

  // ------------------------------------------------------------------ connection
  start(): void {
    this.listener(this.snapshot(true))
    void this.run()
  }

  stop(): void {
    this.stopped = true
    this.inbox.put({ type: 'stop' })
    for (const w of this.wake.splice(0)) w()
  }

  /** The Hard bot's choice for you right now, with its reason; null when there is nothing to decide. */
  advice(): Advice | null {
    return advise(this.match.game!, HUMAN)
  }

  receive(msg: Msg): void {
    this.inbox.put(msg)
  }

  private send(msg: Record<string, unknown>): void {
    if (!this.stopped) this.listener(msg)
  }

  private broadcast(): void {
    this.save()
    this.send(this.snapshot())
  }

  private sendFull(): void {
    this.save()
    this.send(this.snapshot(true))
  }

  snapshot(full = false): Record<string, unknown> {
    const g = this.match.game!
    const events = full ? g.events : g.events.slice(this.events_sent)
    this.events_sent = g.events.length
    const gambling = this.rules.match_mode === 'gambling'
    const msg: Record<string, unknown> = {
      type: 'state',
      view: g.view(HUMAN),
      forecast: g.phase !== 'ended' ? forecast(g, HUMAN) : null,
      ready: ready(g, HUMAN),
      away: g.phase !== 'ended' ? tilesAway(g, HUMAN) : null,
      events: JSON.parse(JSON.stringify(events)),
      full,
      build: null,
      notes: [],
      deadline_ms: null, // no clock (the archived server sends one)
      match: {
        scores: [...this.match.scores],
        game_no: this.match.game_no,
        games_total: gambling ? null : this.rules.games_per_match,
        mode: this.rules.match_mode,
        dealer_streak: this.match.dealer_streak,
        over: this.match.over,
        names: [...this.names],
        rate: gambling ? this.rules.rate : null,
        bankrupt: !!(this.wallet && this.match.scores[HUMAN] <= 0),
        levels: ['human', ...this.opponents],
      },
      hand_end: this.hand_record,
    }
    if (full) {
      msg.rules = this.rules.toDict()
      msg.reference = referenceTable(this.rules)
    }
    return JSON.parse(JSON.stringify(msg))
  }

  // ------------------------------------------------------------------ main loop
  private sleep(seconds: number): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.stopped) return reject(new Stopped())
      const done = () => (this.stopped ? reject(new Stopped()) : resolve())
      const t = setTimeout(() => {
        this.wake = this.wake.filter((w) => w !== wake)
        done()
      }, seconds * 1000)
      const wake = () => {
        clearTimeout(t)
        done()
      }
      this.wake.push(wake)
    })
  }

  private delay(table: Record<string, [number, number]>, seat: number): number {
    const [lo, hi] = table[this.opponents[seat - 1]] ?? [0.8, 1.2]
    return this.rng.uniform(lo, hi) * this.speed
  }

  private async run(): Promise<void> {
    try {
      while (!this.stopped) {
        const g = this.match.game!
        if (g.phase === 'ended') {
          if (this.hand_record === null) {
            this.hand_record = this.match.finishGame()
            if (this.wallet) this.settleWallet(this.hand_record)
            this.inbox.drop()
            this.broadcast()
          }
          const msg = await this.inbox.get()
          if (this.stopped) return
          if (msg?.type === 'next' && !this.match.over) {
            this.hand_record = null
            this.events_sent = 0
            this.match.startGame()
            this.sendFull()
          } else if (msg?.type === 'sync') this.sendFull()
          continue
        }
        if (g.phase === 'draw') {
          this.broadcast()
          await this.sleep(DISCARD_PAUSE_S * this.speed)
          g.continueDraw()
          this.broadcast()
          continue
        }
        if (g.phase === 'play') {
          if (g.current === HUMAN) await this.humanAct()
          else await this.botTurn(g.current)
          this.broadcast()
          continue
        }
        if (g.phase === 'claim' || g.phase === 'rob') {
          await this.claimWindow()
          this.broadcast()
          continue
        }
        await this.sleep(0.05)
      }
    } catch (e) {
      if (!(e instanceof Stopped)) {
        console.error('session crashed', e)
        this.send({ type: 'error', message: String(e) })
      }
    }
  }

  private settleWallet(record: Record<string, any>): void { // eslint-disable-line @typescript-eslint/no-explicit-any
    const w = this.wallet!
    const sc = this.match.scores
    w.player = sc[HUMAN]
    for (let i = 0; i < 3; i++) w.bots[i].coins = sc[i + 1]
    record.replaced = replaceBankruptBots(w, this.rng)
    for (const r of record.replaced) {
      sc[r.seat] = w.bots[r.seat - 1].coins
      this.names[r.seat] = r.new
    }
    if (sc[HUMAN] <= 0) {
      this.match.over = true
      record.match_over = true
      record.player_bankrupt = true
    }
    saveWallet(w)
  }

  private submitBot(seat: number, action: Action): void {
    const g = this.match.game!
    try {
      g.submit(seat, action)
    } catch (e) {
      if (!(e instanceof IllegalAction)) throw e
      console.warn(`bot ${seat} illegal`, action, e.message)
      g.submit(seat, new HeuristicBot('normal').decide(g, seat, g.legalActions(seat)))
    }
  }

  private async botTurn(seat: number): Promise<void> {
    const g = this.match.game!
    const start = performance.now()
    const action = this.bots[seat].decide(g, seat, g.legalActions(seat))
    const wait = this.delay(THINK_S, seat) - (performance.now() - start) / 1000
    if (wait > 0) await this.sleep(wait)
    this.submitBot(seat, action)
  }

  private async botClaim(seat: number): Promise<void> {
    const g = this.match.game!
    const start = performance.now()
    const action = this.bots[seat].decide(g, seat, g.legalActions(seat))
    if (action.type !== 'pass') {
      const wait = this.delay(REACT_S, seat) - (performance.now() - start) / 1000
      if (wait > 0) await this.sleep(wait)
    }
    if ((g.phase === 'claim' || g.phase === 'rob') && g.awaiting().includes(seat)) this.submitBot(seat, action)
  }

  private async claimWindow(): Promise<void> {
    const g = this.match.game!
    const tasks = g.awaiting().filter((s) => s !== HUMAN).map((s) => this.botClaim(s))
    if (g.awaiting().includes(HUMAN)) {
      if (g.legalActions(HUMAN).some((o) => o.type !== 'pass' && o.enabled !== false)) {
        tasks.push(this.humanAct())
      } else {
        // only a greyed-out Win: nothing to decide, so don't hold the bots' turn open
        g.submit(HUMAN, { type: 'pass' })
      }
    }
    await Promise.all(tasks)
  }

  /** Wait for your move, as long as it takes: you only play against bots, so there is no clock. */
  private async humanAct(): Promise<void> {
    const g = this.match.game!
    this.inbox.drop()
    this.broadcast()
    for (;;) {
      const msg = await this.inbox.get()
      if (this.stopped) throw new Stopped()
      if (msg?.type === 'sync') {
        this.sendFull()
        continue
      }
      if (msg?.type !== 'action') continue
      try {
        g.submit(HUMAN, msg.action ?? { type: '' })
      } catch (e) {
        if (!(e instanceof IllegalAction)) throw e
        console.warn('illegal action', msg.action, e.message)
        this.broadcast() // the screen was out of date: show what can be done now
        continue
      }
      // a bot may still be thinking about the same discard: take your buttons off the screen at once
      if (g.phase === 'claim' || g.phase === 'rob') this.broadcast()
      return
    }
  }
}

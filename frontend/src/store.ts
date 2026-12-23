import { create } from 'zustand'
import { DICTS, type Lang } from './i18n'
import type { Action, GameEvent, Meld, RefRow, Rules, StateMsg, Wallet } from './types'
import { deviceId } from './device'
import { kindName, tileKind } from './tiles'
import { LocalSession, newGameId, resetPlayerWallet, walletInfo } from './engine/session'
import { framed } from './install'
import { roundResult, sendStats } from './stats'
import { HouseRules } from './engine/rules'
import type { Advice } from './engine/advice'
import { referenceTable } from './engine/scoring'
import { checkBeforeGame } from './online-guard'

/** Standalone build (npm run build:standalone): the whole game runs in the browser, no server. */
export const STANDALONE = import.meta.env.VITE_STANDALONE === '1'
let local: LocalSession | null = null

/** A bot's fresh Chi/Pong/Kong, shown big in the Joker card for a few seconds (and glowing on the table). */
export interface Spotlight {
  id: number
  seat: number
  meldIndex: number
  meld: Meld
  type: string
  fromSeat: number | null
}

export interface Callout {
  id: number
  seat: number
  text: string
}

export interface LogLine {
  id: number
  text: string
}

export interface NewGameOptions {
  rules: Partial<Rules>
  opponents: string[]
  use_llm: boolean
  player_name: string
  bot_speed: string
}

interface Store {
  lang: Lang
  setLang: (l: Lang) => void
  config: { llm_available: boolean; llm_model: string | null; defaults: Rules; reference: RefRow[] } | null
  loadConfig: () => Promise<void>
  gameId: string | null
  state: StateMsg | null
  reference: RefRow[]
  rules: Record<string, unknown> | null
  connected: boolean
  error: string | null
  callouts: Callout[]
  spotlight: Spotlight | null
  lastDiscard: number | null
  log: LogLine[]
  showLobby: boolean
  setShowLobby: (v: boolean) => void
  lastOptions: NewGameOptions | null
  wallet: Wallet | null
  hoverKind: number | null
  setHoverKind: (k: number | null) => void
  /** the tiles-left bubbles on your hand (a learning aid shown on demand, remembered in the browser) */
  showLeft: boolean
  toggleLeft: () => void
  /** the suggestion you asked for; gone as soon as the table moves on */
  advice: Advice | null
  askAdvice: () => void
  loadWallet: () => Promise<void>
  resetWallet: () => Promise<boolean>
  startGame: (opts: NewGameOptions) => Promise<void>
  resume: () => Promise<void>
  send: (msg: unknown) => void
  act: (a: Partial<Action>) => void
  next: () => void
}

// Vite base path, e.g. "/mahjong/" (works behind a reverse proxy on the same path)
const BASE = import.meta.env.BASE_URL

let ws: WebSocket | null = null

function loadLastOptions(): NewGameOptions | null {
  try {
    return JSON.parse(localStorage.getItem('jmi.lastOptions') ?? 'null')
  } catch {
    return null
  }
}
let seq = 1

const tableAndMode = (rules: unknown) => {
  const r = (rules ?? {}) as { ruleset?: string; min_points?: number; match_mode?: string }
  return { ruleset: r.ruleset === 'hk' && Number(r.min_points) === 0 ? 'beginner' : r.ruleset, mode: r.match_mode }
}

const CALL_EVENTS: Record<string, keyof typeof DICTS.en> = { chi: 'chi', pong: 'pong', kong: 'kong' }

export const useStore = create<Store>((set, get) => ({
  // the language switcher is gone: the UI is Indonesian (the English strings stay for a later switch)
  lang: 'id',
  setLang: (l) => {
    localStorage.setItem('jmi.lang', l)
    set({ lang: l })
  },
  config: null,
  loadConfig: async () => {
    if (STANDALONE) {
      const rules = new HouseRules()
      const c = { llm_available: false, llm_model: null, defaults: rules.toDict() as unknown as Rules, reference: referenceTable(rules) }
      set({ config: c, reference: get().reference.length ? get().reference : c.reference })
      return
    }
    const r = await fetch(`${BASE}api/config`)
    const c = await r.json()
    set({ config: c, reference: get().reference.length ? get().reference : c.reference })
  },
  gameId: null,
  state: null,
  reference: [],
  rules: null,
  connected: false,
  error: null,
  callouts: [],
  spotlight: null,
  lastDiscard: null,
  log: [],
  showLobby: false, // shown after resume() finds no running game
  setShowLobby: (v) => set({ showLobby: v }),
  lastOptions: loadLastOptions(),
  wallet: null,
  hoverKind: null,
  setHoverKind: (k) => set({ hoverKind: k }),
  showLeft: (() => {
    try {
      return localStorage.getItem('jmi.showLeft') === '1'
    } catch {
      return false
    }
  })(),
  toggleLeft: () => {
    const v = !get().showLeft
    try {
      localStorage.setItem('jmi.showLeft', v ? '1' : '0')
    } catch {
      /* no storage: the choice lasts this visit */
    }
    set({ showLeft: v })
  },
  advice: null,
  askAdvice: () => set({ advice: get().advice ? null : (local?.advice() ?? null) }),
  loadWallet: async () => {
    if (STANDALONE) {
      set({ wallet: walletInfo() })
      return
    }
    const r = await fetch(`${BASE}api/wallet/${deviceId()}`)
    if (r.ok) set({ wallet: await r.json() })
  },
  resetWallet: async () => {
    if (STANDALONE) {
      const ok = resetPlayerWallet()
      set({ wallet: walletInfo() })
      return ok
    }
    const r = await fetch(`${BASE}api/wallet/${deviceId()}/reset`, { method: 'POST' })
    if (r.ok) set({ wallet: await r.json() })
    return r.ok
  },
  startGame: async (opts) => {
    // offline limit (online-guard.ts): locked after too many games without reaching the server
    const id = newGameId()
    if (!(await checkBeforeGame({ ...tableAndMode(opts.rules), game: id }))) {
      set({ showLobby: false, lastOptions: opts })
      return
    }
    if (STANDALONE) {
      local?.stop()
      localStorage.setItem('jmi.lastOptions', JSON.stringify(opts))
      set({ state: null, log: [], callouts: [], spotlight: null, showLobby: false, lastOptions: opts, error: null })
      try {
        local = LocalSession.create({ ...opts, id, rules: opts.rules as Record<string, unknown> }, (m) => handleMessage(m))
      } catch (e) {
        set({ error: `Could not start game (${String(e)})` })
        return
      }
      set({ gameId: local.id, connected: true })
      local.start()
      return
    }
    const r = await fetch(`${BASE}api/games`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...opts, device_id: deviceId() }),
    })
    if (r.status === 409) {
      await get().loadWallet()
      set({ showLobby: true, lastOptions: opts })
      return
    }
    if (!r.ok) {
      set({ error: `Could not start game (${r.status})` })
      return
    }
    const { id: serverId } = await r.json()
    ws?.close()
    localStorage.setItem('jmi.lastOptions', JSON.stringify(opts))
    set({ gameId: serverId, state: null, log: [], callouts: [], spotlight: null, showLobby: false, lastOptions: opts, error: null })
    connect(serverId)
  },
  resume: async () => {
    if (STANDALONE) {
      local?.stop()
      local = LocalSession.restore((m) => handleMessage(m))
      if (local) {
        set({ gameId: local.id, state: null, log: [], callouts: [], spotlight: null, showLobby: false, connected: true })
        local.start()
      } else set({ showLobby: true })
      return
    }
    // the server keeps each device's running game; pick it up again after a refresh
    try {
      const r = await fetch(`${BASE}api/devices/${deviceId()}/game`)
      if (r.ok) {
        const { id } = await r.json()
        set({ gameId: id, state: null, log: [], callouts: [], spotlight: null, showLobby: false })
        connect(id)
        return
      }
    } catch {
      /* offline: fall through to the lobby */
    }
    set({ showLobby: true })
  },
  send: (msg) => {
    if (STANDALONE) {
      local?.receive(msg as { type: string })
      return
    }
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg))
  },
  act: (a) => get().send({ type: 'action', action: a }),
  next: () => get().send({ type: 'next' }),
}))

function connect(id: string) {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  const sock = new WebSocket(`${proto}://${location.host}${BASE}ws/games/${id}`)
  ws = sock
  sock.onopen = () => useStore.setState({ connected: true })
  sock.onclose = () => {
    if (ws !== sock) return
    useStore.setState({ connected: false })
    // reconnect: the server resends the full state
    setTimeout(() => {
      if (ws === sock && useStore.getState().gameId === id) connect(id)
    }, 1500)
  }
  sock.onmessage = (ev) => {
    const msg = JSON.parse(ev.data)
    if (msg.type === 'error' && msg.message === 'game not found') {
      ws = null
      sock.close()
      useStore.setState({ gameId: null, state: null, showLobby: true })
      return
    }
    handleMessage(msg)
  }
}

function handleMessage(msg: { type?: unknown; message?: unknown } & Record<string, unknown>) {
  if (msg.type === 'error') {
    useStore.setState({ error: String(msg.message) })
    setTimeout(() => useStore.setState({ error: null }), 2500)
    return
  }
  if (msg.type !== 'state') return
  const st = msg as unknown as StateMsg
  // a tab left open across a deploy reconnects to the new server with the old code: load the new build
  if (st.build && !document.querySelector(`script[src*="${st.build}"]`) && import.meta.env.PROD) {
    location.reload()
    return
  }
  const patch: Partial<Store> = { state: st, advice: null }
  if (st.reference) patch.reference = st.reference
  if (st.full) patch.lastDiscard = st.view.pending?.tile ?? null
  else {
    const d = [...st.events].reverse().find((e) => e.e === 'discard' || e.e === 'claim' || e.e === 'deal')
    if (d) patch.lastDiscard = d.e === 'discard' && !d.burned ? (d.tile ?? null) : null
  }
  if (st.rules) patch.rules = st.rules
  // a round just ended (not one shown again after a reload): count it
  const before = useStore.getState()
  if (local && !st.full && st.hand_end && !before.state?.hand_end && !framed()) {
    const done = st.match.mode === 'tournament' && !!st.hand_end.match_over
    void sendStats('round', {
      ...tableAndMode(before.rules), game: local.id, round: st.hand_end.game_no + 1, done,
      ...roundResult(st.hand_end, st.match.levels, st.view.joker_kinds.length > 0, done),
    })
  }
  if (!st.full) handleEvents(st)
  else if (st.events.length) handleEvents({ ...st, events: [] })
  useStore.setState(patch)
}

function handleEvents(st: StateMsg) {
  const { lang } = useStore.getState()
  const t = DICTS[lang]
  const names = st.match.names
  const callouts: Callout[] = []
  const lines: LogLine[] = []
  const add = (text: string) => lines.push({ id: seq++, text })
  // every seat, yours too; kind -1 = the meld just made (the last one), else the kong of that kind (an added
  // kong upgrades an older pong in place)
  let spotlight: Spotlight | null = null
  const spot = (seat: number, kind: number, type: string, fromSeat: number | null) => {
    const melds = st.view.players[seat]?.melds ?? []
    const i = kind < 0 ? melds.length - 1 : melds.findIndex((m) => m.type === 'kong' && m.kind === kind)
    if (i >= 0) spotlight = { id: seq++, seat, meldIndex: i, meld: melds[i], type, fromSeat: fromSeat ?? melds[i].from_seat }
  }
  for (const e of st.events as GameEvent[]) {
    const who = e.seat !== undefined ? names[e.seat] : ''
    switch (e.e) {
      case 'claim': {
        const key = CALL_EVENTS[e.type ?? '']
        if (key) callouts.push({ id: seq++, seat: e.seat!, text: String(t[key]) })
        if (key) spot(e.seat!, -1, e.type!, e.from_seat ?? null)
        add(`${who}: ${String(t[key] ?? e.type)} ${e.tile !== undefined ? kindName(tileKind(e.tile)) : ''}`)
        break
      }
      case 'kong':
        if (e.kong !== undefined) {
          callouts.push({ id: seq++, seat: e.seat!, text: t.kong })
          spot(e.seat!, e.kind ?? -1, e.kong === 'concealed' ? 'concealed' : 'kong', null)
          add(`${who}: ${t.kong} (${e.kong}) ${e.kind !== undefined ? kindName(e.kind) : ''}`)
        }
        break
      case 'win':
        for (const s of e.seats ?? []) callouts.push({ id: seq++, seat: s, text: t.win + '!' })
        add(`${(e.seats ?? []).map((s) => names[s]).join(', ')}: ${t.win}!`)
        break
      case 'flower':
        add(`${who}: ${t.flower} ${e.tile !== undefined ? kindName(tileKind(e.tile)) : ''}`)
        break
      case 'discard':
        if (e.burned) add(`${who}: Joker ${t.burned}`)
        break
      case 'draw_game':
        add(t.draw)
        break
    }
  }
  if (spotlight) {
    const sp: Spotlight = spotlight
    useStore.setState({ spotlight: sp })
    setTimeout(() => useStore.setState((s) => (s.spotlight?.id === sp.id ? { spotlight: null } : {})), 3500)
  }
  for (const n of st.notes ?? []) add(`🤖 ${names[n.seat]}: ${n.text}`)
  if (callouts.length || lines.length) {
    useStore.setState((s) => ({
      callouts: [...s.callouts, ...callouts],
      log: [...s.log, ...lines].slice(-80),
    }))
    for (const c of callouts) {
      setTimeout(() => useStore.setState((s) => ({ callouts: s.callouts.filter((x) => x.id !== c.id) })), 1600)
    }
  }
}

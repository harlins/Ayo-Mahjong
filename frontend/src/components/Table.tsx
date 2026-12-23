import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useStore, type Spotlight } from '../store'
import { DICTS } from '../i18n'
import { Modal } from './Modal'
import { Tile } from './Tile'
import { ActionBar } from './ActionBar'
import { ReadyLine } from './ReadyCard'
import { AdviceBox, HintButton } from './Advice'
import { JOKER_KIND, handRun, handSet, kindName, meldMatch, tileKind, WIND_EN, WIND_ZH } from '../tiles'
import { avatarUrl } from '../avatar'
import type { Action, GameView, Meld, PlayerView } from '../types'

const HUMAN = 0

function useSize(ref: React.RefObject<HTMLDivElement | null>) {
  const [size, setSize] = useState({ w: 1200, h: 700 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [ref])
  return size
}

/** Relative position on screen: 0 bottom (you), 1 right (next), 2 top, 3 left. */
const rel = (seat: number) => (seat - HUMAN + 4) % 4

export function Table() {
  const state = useStore((s) => s.state)
  const wrap = useRef<HTMLDivElement>(null)
  const { w, h } = useSize(wrap)
  if (!state) return <div className="table-wrap" ref={wrap} />
  const view = state.view
  if (isPhone(w, h)) {
    return (
      <div className="table-wrap phone" ref={wrap}>
        <PhoneTable view={view} w={w} h={h} />
      </div>
    )
  }
  const handW = Math.max(30, Math.min(64, (w - 40) / 19.5))
  const handBarH = handW * 1.5 + 18
  // leave ~115 px each side for the left/right avatars; on narrow (portrait) screens that is more than 62%
  const S = Math.max(260, Math.min(h - handBarH - 4, Math.max(w * 0.62, w - 230)))
  const cy = (h - handBarH) / 2
  return (
    <div className="table-wrap" ref={wrap}>
      <div className="felt" />
      <CornerInfo />
      <div className="plane" style={{ width: S, height: S, left: w / 2 - S / 2, top: cy - S / 2 }}>
        <div className="plane-inner">
          <Compass view={view} C={S * 0.27} pw={S} ph={S} />
          {view.players.map((p) => (
            <SeatFrame key={p.seat} p={p} view={view} geo={squareGeo(S)} />
          ))}
        </div>
      </div>
      {view.players.map((p) => (
        <Avatar key={p.seat} p={p} view={view} w={w} h={h} S={S} cy={cy} barH={handBarH} />
      ))}
      {view.players.map((p) => (
        <SideFlowers key={p.seat} p={p} lay={flowerLayout(rel(p.seat), w, h, S, cy, handBarH)} />
      ))}
      <Callouts posFor={(r) => (r === 0 ? { left: w / 2 - 80, top: cy + S * 0.3 } : r === 1 ? { left: w / 2 + S * 0.28, top: cy - 30 } : r === 2 ? { left: w / 2 - 80, top: cy - S * 0.38 } : { left: w / 2 - S * 0.28 - 160, top: cy - 30 })} />
      <HumanHand view={view} tileW={handW} barH={handBarH} />
      {/* the Tiles left button docks on the table's edge, under the right player's hand */}
      <div className="left-toggle-dock" style={{ left: w / 2 + S * 0.45, top: h - handBarH - 6.5 }}>
        <HintButton />
        <LeftToggle />
      </div>
      <AdviceBox />
      <ActionBar bottom={handBarH + 8} />
    </div>
  )
}

// ---------------------------------------------------------------- centre compass
function Compass({ view, C, pw, ph }: { view: GameView; C: number; pw: number; ph: number }) {
  const lang = useStore((s) => s.lang)
  const match = useStore((s) => s.state!.match)
  const t = DICTS[lang]
  // after the last game game_no is already past the end: stay on n/n instead of showing 9/8
  const gameLabel = match.games_total ? `${Math.min(match.game_no + 1, match.games_total)}/${match.games_total}` : `${match.game_no + 1}`
  // a small compass (phones) gets the short label and no "tiles left" caption: they did not fit in the centre
  const compact = C < 130
  return (
    <div className={`compass${compact ? ' compact' : ''}`} style={{ width: C, height: C, left: pw / 2 - C / 2, top: ph / 2 - C / 2 }}>
      {view.players.map((p) => {
        const r = rel(p.seat)
        const active = view.current === p.seat && view.phase === 'play'
        return (
          <div key={p.seat} className={`compass-side r${r}${active ? ' active' : ''}`}>
            <span className={`wind-badge${p.seat === view.dealer ? ' dealer' : ''}`}>
              <b>{WIND_ZH[p.wind]}</b>
              {!compact && WIND_EN[p.wind][0]}
            </span>
            <span className="turn-bar" />
          </div>
        )
      })}
      <div className="compass-center">
        <div className="round">
          {compact ? `${WIND_EN[view.prevalent_wind]} ${gameLabel}` : `${WIND_EN[view.prevalent_wind]} · ${t.game} ${gameLabel}`}
        </div>
        <div className="left-count">{view.live_remaining}</div>
        {!compact && <div className="left-label">{t.tilesLeft}</div>}
      </div>
    </div>
  )
}

/** Where one seat's pond and (opponents) hand sit, in that seat's own rotated frame: `along` is the length of
 * its table edge, `depth` the distance from the centre to that edge. */
type Geo = {
  along: number
  depth: number
  pw: number // pond tile width
  cols: number
  C: number // the square left free around the centre for the compass
  oppW: number
  meldW: number
  column?: boolean // melds on a row of their own, inside the hand (phone: the top player)
  centered?: boolean // the hand row is centred on its edge
  shift?: number // phone, left/right players: moves the hand row this far down the screen (clear of the top row)
  /** phone: the room the pond may fill (width along its edge, depth towards it); a full pond shrinks its
   * tiles and takes more columns instead of stacking rows over each other */
  maxW?: number
  maxD?: number
}

/** Tile width and columns for a pond of n tiles: the given size while it fits, else the largest smaller size
 * whose rows fit the room (more columns as the tiles get narrower). */
const PONDTILE_H = 1.5

export function pondFit(n: number, pw: number, cols: number, maxW: number, maxD: number): { pw: number; cols: number } {
  // rows step by 1.22 tile widths (each row half-covers the one behind it); the last row is a whole tile deep
  const fits = (w: number, c: number) => (Math.ceil(n / c) - 1) * w * 1.22 + w * PONDTILE_H <= maxD
  if (fits(pw, cols)) return { pw, cols }
  for (let w = pw - 0.5; w >= 10; w -= 0.5) {
    const c = Math.max(cols, Math.floor(maxW / w))
    if (fits(w, c)) return { pw: w, cols: c }
  }
  return { pw: 10, cols: Math.max(cols, Math.floor(maxW / 10)) }
}

const squareGeo = (S: number): Geo => ({ along: S, depth: S / 2, pw: S * 0.07, cols: 7, C: S * 0.24, oppW: S * 0.05, meldW: S * 0.066 })

// ---------------------------------------------------------------- one seat (rotated frame)
function SeatFrame({ p, view, geo }: { p: PlayerView; view: GameView; geo: Geo }) {
  const lastDiscard = useStore((s) => s.lastDiscard)
  const hoverKind = useStore((s) => s.hoverKind)
  const spotlight = useStore((s) => s.spotlight)
  const r = rel(p.seat)
  const jokers = new Set(view.joker_kinds)
  const { C, oppW, meldW } = geo
  // tiles taken by a Chi/Pong/Kong leave the pond: they now sit in the claimer's meld
  const pond = p.discards.filter((d) => !d.claimed)
  const fit = geo.maxW && geo.maxD ? pondFit(pond.length, geo.pw, geo.cols, geo.maxW, geo.maxD) : { pw: geo.pw, cols: geo.cols }
  const { pw, cols: COLS } = fit
  const rows = Math.ceil(pond.length / COLS)
  // desktop: past 3 rows they close up (the square table has no room to give)
  const stride = !geo.maxD && rows > 3 ? (pw * 1.22 * 3) / rows : pw * 1.22
  const tileH = (x: number) => x * 1.54
  const rowDepth = geo.column ? tileH(oppW) + (p.melds.length ? tileH(meldW) + 4 : 0) : tileH(Math.max(oppW, meldW))
  const rowStyle: React.CSSProperties = geo.centered
    ? { top: geo.depth - rowDepth - 6, left: geo.shift ? (r === 1 ? -geo.shift : geo.shift) : 0, transform: 'translateX(-50%)' }
    : { top: geo.depth - meldW * 1.45, left: -geo.along * 0.4 }
  return (
    <div className="seat-frame" style={{ transform: `rotate(${-90 * r}deg)` }}>
      {/* discard pond in front of the player */}
      <div className="pond" style={{ left: -C / 2, top: C / 2 + 6, width: COLS * pw }}>
        {pond.map((d, i) => (
          <div
            key={i}
            className="pond-tile"
            style={{ left: (i % COLS) * pw, top: Math.floor(i / COLS) * stride, zIndex: 10 + Math.floor(i / COLS) }}
          >
            <Tile id={d.tile} width={pw} match={hoverKind === tileKind(d.tile)} latest={d.tile === lastDiscard && i === pond.length - 1} joker={jokers.has(tileKind(d.tile))} className={d.burned ? 'burned' : ''} />
          </div>
        ))}
      </div>
      {/* opponents: concealed hand (backs) and melds along their edge */}
      {r !== 0 && (
        <div className={`opp-row${geo.column ? ' column' : ''}`} style={rowStyle}>
          <div className="opp-hand">
            {Array.from({ length: p.hand ? p.hand.length : p.hand_count }).map((_, i) => (
              <Tile key={i} id={p.hand ? p.hand[i] : -1} back={!p.hand} width={oppW} />
            ))}
          </div>
          <div className="opp-melds">
            {p.melds.map((m, i) => (
              <MeldView key={i} m={m} width={meldW} jokers={jokers} fresh={spotlight?.seat === p.seat && spotlight.meldIndex === i} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export function MeldView({ m, width, jokers, fresh }: { m: Meld; width: number; jokers?: Set<number>; fresh?: boolean }) {
  const hoverKind = useStore((s) => s.hoverKind)
  return (
    <div className={`meld${fresh ? ' meld-fresh' : ''}`}>
      {m.tiles.map((t, i) => {
        const back = t < 0 || (m.concealed && m.type === 'kong' && (i === 1 || i === 2) && t < 0)
        return <Tile key={i} id={t} back={back} width={width} match={t >= 0 && hoverKind === tileKind(t)} joker={t >= 0 && jokers?.has(tileKind(t))} />
      })}
    </div>
  )
}

/** A bot's fresh Chi/Pong/Kong, big enough to read: who, what, from whom, and the tiles. */
export function SpotlightView({ sp, big }: { sp: Spotlight; big?: boolean }) {
  const state = useStore((s) => s.state)
  const lang = useStore((s) => s.lang)
  const t = DICTS[lang]
  if (!state) return null
  const names = state.match.names
  const jokers = new Set(state.view.joker_kinds)
  const label = sp.type === 'chi' ? t.chi : sp.type === 'pong' ? t.pong : t.kong
  return (
    <div className={`spotlight${big ? ' big' : ''}`} key={sp.id}>
      <div className="spotlight-head">
        <b>{names[sp.seat]}</b> · <span className="spotlight-type">{label}</span>
        {sp.type === 'concealed' && <small> ({t.concealedKong})</small>}
        {sp.fromSeat !== null && sp.fromSeat !== sp.seat && <small> {t.claimedFrom(names[sp.fromSeat])}</small>}
      </div>
      <MeldView m={sp.meld} width={big ? (sp.meld.tiles.length > 3 ? 52 : 62) : 34} jokers={jokers} />
    </div>
  )
}

/** The tile you are being offered (a bot's discard, or an added Kong you may rob), big, with the sets each
 * offered claim would make. Shown in the Joker card while the claim buttons are up. */
export function OfferView({ big }: { big?: boolean }) {
  const state = useStore((s) => s.state)
  const lang = useStore((s) => s.lang)
  const t = DICTS[lang]
  const view = state?.view
  const offer = view ? offerOf(view) : null
  if (!state || !view || !offer) return null
  const jokers = new Set(view.joker_kinds)
  const sets = view.actions
    .filter((a) => a.type === 'pong' || a.type === 'chi' || a.type === 'kong')
    .map((a) => ({ label: a.type === 'chi' ? t.chi : a.type === 'pong' ? t.pong : t.kong, tiles: [...(a.tiles ?? []), offer].sort((x, y) => tileKind(x) - tileKind(y)) }))
  const win = view.actions.find((a) => a.type === 'win')
  const tw = big ? 26 : 20
  return (
    <div className={`offer${big ? ' big' : ''}`} key={offer}>
      <div className="spotlight-head">{view.pending!.kind === 'rob' ? t.offerRob(state.match.names[view.pending!.seat]) : t.offerDiscard(state.match.names[view.pending!.seat])}</div>
      <Tile id={offer} width={big ? 70 : 42} highlight joker={jokers.has(tileKind(offer))} />
      {(sets.length > 0 || win) && (
        <div className="offer-sets">
          {win && <span className={`offer-win${win.enabled ? '' : ' off'}`}>{t.win}{win.points !== undefined ? ` ${win.points}/${win.min_points}` : ''}</span>}
          {sets.map((s, i) => (
            <div key={i} className="offer-set">
              <span>{s.label}</span>
              <div className="meld">
                {s.tiles.map((x) => (
                  <Tile key={x} id={x} width={tw} highlight={x === offer} joker={jokers.has(tileKind(x))} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** The offered tile while you can still claim it (Chi/Pong/Kong/Win buttons up), else null. */
export function offerOf(view: GameView): number | null {
  if ((view.phase !== 'claim' && view.phase !== 'rob') || !view.pending || !view.awaiting.includes(0)) return null
  return view.actions.some((a) => a.type !== 'pass' && a.type !== 'discard') ? view.pending.tile : null
}

// ---------------------------------------------------------------- avatars
const AVATAR_COLORS = ['#3b82f6', '#e8743b', '#a855f7', '#14b8a6']

const HOLD_MS = 350 // press-and-hold to check a tile on touch screens
const TOUCH = typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches
const AVATAR_H = 136 // picture + name + score badge

const AVATAR_W = 104

function avatarPos(r: number, w: number, h: number, S: number, cy: number, barH: number): { left: number; top: number } {
  return r === 0
    ? // your own avatar: low on the left, but never under the hand bar (short tablet screens), and below
      // the left player's avatar
      { left: Math.max(8, w / 2 - S / 2 - 120), top: Math.max(cy + 90, Math.min(cy + S * 0.3, h - barH - AVATAR_H - 6)) }
    : r === 1
      ? { left: Math.min(w - 112, w / 2 + S / 2 + 16), top: cy - 50 }
      : r === 2
        ? // opposite player: outside the table, top-right corner above the right player (inside the table
          // it covered the end of their tile row)
          { left: Math.min(w - 112, w / 2 + S / 2 + 16), top: Math.max(6, Math.min(cy - S / 2, cy - 50 - AVATAR_H - 8)) }
        : { left: Math.max(8, w / 2 - S / 2 - 112), top: cy - 50 }
}

type FlowerLayout = { left: number; top: number; tw: number; cols: number; right: boolean }

/** Revealed flowers sit beside the avatar, on the side away from the table (right-hand players to the right,
 * left-hand players to the left), in up to 4 columns; when that strip is too narrow (portrait / tablet), under
 * the avatar. Never on the table: a long neighbouring discard pond reaches every corner. */
function flowerLayout(r: number, w: number, h: number, S: number, cy: number, barH: number): FlowerLayout {
  const a = avatarPos(r, w, h, S, cy, barH)
  const right = r === 1 || r === 2
  const avail = right ? w - (a.left + AVATAR_W) - 10 : a.left - 10
  for (const tw of [30, 22]) {
    const cols = Math.min(4, Math.floor((avail + 3) / (tw + 3)))
    if (cols >= 2) {
      const width = cols * (tw + 3)
      return { left: right ? a.left + AVATAR_W + 6 : a.left - 6 - width, top: a.top + 4, tw, cols, right }
    }
  }
  // portrait / narrow: no room beside the avatar, so put them under it (4 small tiles a row)
  return { left: a.left, top: a.top + AVATAR_H + 2, tw: 22, cols: 4, right: true }
}

function SideFlowers({ p, lay }: { p: PlayerView; lay: FlowerLayout }) {
  if (p.flowers.length === 0) return null
  return (
    <div className="side-flowers" style={{ left: lay.left, top: lay.top, width: lay.cols * (lay.tw + 3), justifyContent: lay.right ? 'flex-start' : 'flex-end' }}>
      {p.flowers.map((f) => (
        <Tile key={f} id={f} width={lay.tw} />
      ))}
    </div>
  )
}

function Avatar({ p, view, w, h, S, cy, barH }: { p: PlayerView; view: GameView; w: number; h: number; S: number; cy: number; barH: number }) {
  const match = useStore((s) => s.state!.match)
  const lang = useStore((s) => s.lang)
  const t = DICTS[lang]
  const r = rel(p.seat)
  const pos: React.CSSProperties = avatarPos(r, w, h, S, cy, barH)
  const name = match.names[p.seat]
  const level = match.levels[p.seat]
  const active = view.current === p.seat && view.phase === 'play'
  return (
    <div className={`avatar${active ? ' active' : ''}`} style={pos} data-seat={p.seat}>
      <div className="avatar-pic" style={{ background: AVATAR_COLORS[p.seat] }}>
        <img className="face" src={avatarUrl(name, p.seat)} alt={name} draggable={false} />
        <span className="avatar-wind">{WIND_ZH[p.wind]}</span>
        {p.seat === view.dealer && <span className="dealer-chip" title={t.dealer}>D</span>}
      </div>
      <div className="avatar-name">
        {p.seat === HUMAN ? name || t.you : name}
        {level !== 'human' && <small> · {t.difficulty[level.replace('+llm', '')] ?? level}{level.includes('llm') ? ' AI' : ''}</small>}
      </div>
      <div className="avatar-score">
        {match.mode === 'gambling' ? <span className="coin" /> : <span className="trophy" title={t.score}>🏆</span>}
        {match.scores[p.seat].toLocaleString()}
      </div>
      {p.dead_hand && <div className="dead-hand">Dead Hand</div>}
    </div>
  )
}

// ---------------------------------------------------------------- animated call texts
function Callouts({ posFor }: { posFor: (r: number) => React.CSSProperties }) {
  const callouts = useStore((s) => s.callouts)
  return (
    <AnimatePresence>
      {callouts.map((c) => (
        <motion.div
          key={c.id}
          className="callout"
          style={posFor(rel(c.seat))}
          initial={{ scale: 0.3, opacity: 0, y: 20 }}
          animate={{ scale: [0.3, 1.25, 1], opacity: 1, y: 0 }}
          exit={{ opacity: 0, scale: 1.3, y: -20 }}
          transition={{ duration: 0.45 }}
        >
          {c.text}
        </motion.div>
      ))}
    </AnimatePresence>
  )
}

// ---------------------------------------------------------------- your hand
function HumanHand({ view, tileW, barH, phone }: { view: GameView; tileW: number; barH: number; phone?: { bottom: number; pad: number } }) {
  const spotlight = useStore((s) => s.spotlight)
  const lang = useStore((s) => s.lang)
  const act = useStore((s) => s.act)
  const t = DICTS[lang]
  const [confirm, setConfirm] = useState<{ tile: number; meld?: Meld; run?: number[] } | null>(null)
  const jokerRule = useStore((s) => (s.rules as { kim_discard_rule?: string } | null)?.kim_discard_rule ?? '')
  const [hint, setHint] = useState<string | null>(null)
  const showLeft = useStore((s) => s.showLeft)
  const advised = useStore((s) => s.advice?.tile)
  const hoverKind = useStore((s) => s.hoverKind)
  const setHoverKind = useStore((s) => s.setHoverKind)
  const me = view.players[HUMAN]
  const jokers = new Set(view.joker_kinds)
  const myTurn = view.phase === 'play' && view.current === HUMAN && view.awaiting.includes(HUMAN)
  const discardMap = new Map<number, Action>()
  for (const a of view.actions) if (a.type === 'discard' && a.tile !== undefined) discardMap.set(a.tile, a)

  const hand = me.hand ?? []
  const drawn = myTurn && view.drawn_tile !== null && hand.includes(view.drawn_tile) ? view.drawn_tile : null
  const main = hand.filter((x) => x !== drawn)

  // touch screens have no hover: press and hold a tile to check it (same highlight and count as hovering);
  // lifting the finger after a hold does not discard it, a short tap still does
  const hold = useRef<{ timer: number | null; held: boolean }>({ timer: null, held: false })
  const holdStart = (tile: number) => (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' || !myTurn) return
    hold.current.held = false
    if (hold.current.timer !== null) clearTimeout(hold.current.timer)
    hold.current.timer = window.setTimeout(() => {
      hold.current.held = true
      setHoverKind(tileKind(tile))
    }, HOLD_MS)
  }
  const holdEnd = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') return
    if (hold.current.timer !== null) clearTimeout(hold.current.timer)
    hold.current.timer = null
    if (hold.current.held) setHoverKind(null)
  }

  const click = (tile: number) => {
    if (!myTurn) return
    if (hold.current.held) {
      hold.current.held = false // the click that ends a hold is not a discard
      return
    }
    const a = discardMap.get(tile)
    if (!a) return
    if (a.enabled === false) {
      setHint(t.jokerLocked)
      setTimeout(() => setHint(null), 1800)
      return
    }
    if (a.confirm) {
      setConfirm({ tile })
      return
    }
    // the 4th tile of an open Pong could still make a Kong: discarding it is usually a slip of the finger
    const meld = meldMatch(me.melds, tileKind(tile))
    if (meld) {
      setConfirm({ tile, meld })
      return
    }
    // so would breaking a complete set you hold: a concealed Pong (or 4 alike, a Kong to be), or a run of 3 in a
    // row; a pair, or two neighbours, is still loose
    const run = handSet(hand, tile, jokers) ?? handRun(hand, tile, jokers)
    if (run) {
      setConfirm({ tile, run })
      return
    }
    act({ type: 'discard', tile })
  }

  // hovering a hand tile on your turn highlights the same tile everywhere and counts what is left
  useEffect(() => {
    if (!myTurn && hoverKind !== null) setHoverKind(null)
  }, [myTurn, hoverKind, setHoverKind])
  // what you can see of each kind: every discard still in a pond, every meld tile, the Joker indicator
  const seenKinds = new Map<number, number>()
  const see = (x: number) => x >= 0 && seenKinds.set(tileKind(x), (seenKinds.get(tileKind(x)) ?? 0) + 1)
  for (const p of view.players) {
    for (const d of p.discards) if (!d.claimed) see(d.tile)
    for (const m of p.melds) for (const x of m.tiles) see(x)
  }
  if (view.indicator !== null) see(view.indicator)
  const inHandOf = (k: number) => hand.filter((x) => tileKind(x) === k).length
  /** Tiles of a kind you cannot see anywhere: still in the wall or in an opponent's hand. */
  const leftOf = (k: number) => Math.max(0, (k >= 34 && k !== JOKER_KIND ? 1 : 4) - inHandOf(k) - (seenKinds.get(k) ?? 0))
  let count: { hand: number; seen: number; left: number } | null = null
  if (myTurn && hoverKind !== null) count = { hand: inHandOf(hoverKind), seen: seenKinds.get(hoverKind) ?? 0, left: leftOf(hoverKind) }

  const renderTile = (tile: number) => {
    const a = discardMap.get(tile)
    return (
      <motion.div
        key={tile}
        layout
        transition={{ duration: 0.18 }}
        onPointerEnter={myTurn ? (e) => e.pointerType === 'mouse' && setHoverKind(tileKind(tile)) : undefined}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setHoverKind(null)}
        onPointerDown={holdStart(tile)}
        onPointerUp={holdEnd}
        onPointerCancel={holdEnd}
        onContextMenu={(e) => e.preventDefault()}
        className="hand-tile"
      >
        <Tile
          id={tile}
          width={tileW}
          joker={jokers.has(tileKind(tile))}
          locked={myTurn && a?.enabled === false}
          highlight={tile === advised}
          onClick={myTurn ? () => click(tile) : undefined}
        />
        {/* learning aid: how many of this tile are still out there (0 = none left to draw or claim) */}
        {showLeft && tileKind(tile) < 34 && !jokers.has(tileKind(tile)) && (() => {
          const left = leftOf(tileKind(tile))
          return (
            <span className={`left-bubble l${Math.min(left, 2)}`} style={{ fontSize: Math.max(9, tileW * 0.24) }} title={t.leftBubble(left)}>
              {left}
            </span>
          )
        })()}
      </motion.div>
    )
  }

  const hintText = hint ?? (count && hoverKind !== null ? t.tileCount(kindName(hoverKind), count.hand, count.seen, count.left) : TOUCH ? t.yourTurnTouch : t.yourTurn)
  // phone: two rows of 7, the drawn tile at the end of the last row; the hint line always keeps its space so the
  // tiles do not jump when your turn starts. Melds and flowers are in the strip above (PhoneTable).
  // count the drawn tile too: 7 tiles + a fresh draw (after two Pongs) is 8 and no longer fits one row
  const rows = main.length + (drawn !== null ? 1 : 0) > 7 ? [main.slice(0, 7), main.slice(7)] : [main]
  return (
    <div
      className={`hand-bar${phone ? ' phone-hand' : ''}`}
      style={phone ? { height: barH, bottom: phone.bottom, left: phone.pad, right: phone.pad } : { height: barH }}
    >
      {phone ? (
        <>
          <div className={`turn-hint${myTurn ? '' : ' idle'}`}>{myTurn ? hintText : <ReadyLine />}</div>
          {rows.map((row, i) => (
            <div key={i} className="hand-tiles">
              {row.map(renderTile)}
              {i === rows.length - 1 && drawn !== null && <div className="drawn-gap" style={{ width: tileW * 0.35 }} />}
              {i === rows.length - 1 && drawn !== null && renderTile(drawn)}
            </div>
          ))}
        </>
      ) : (
        <>
          <div className="hand-tiles">
            {main.map(renderTile)}
            {drawn !== null && <div className="drawn-gap" style={{ width: tileW * 0.35 }} />}
            {drawn !== null && renderTile(drawn)}
          </div>
          <div className="hand-melds">
            {me.melds.map((m, i) => (
              <MeldView key={i} m={m} width={tileW * 0.9} jokers={jokers} fresh={spotlight?.seat === 0 && spotlight.meldIndex === i} />
            ))}
          </div>
          {myTurn && <div className="turn-hint">{hintText}</div>}
        </>
      )}
      {confirm !== null && (
        <Modal>
          <div className="modal small">
            <p>
              {confirm.meld ? t.confirmMeld
                : confirm.run ? (new Set(confirm.run.map(tileKind)).size > 1 ? t.confirmRun : confirm.run.length > 3 ? t.confirmHandKong : t.confirmHandPong)
                : t.confirmJoker}
            </p>
            {/* a Joker: what discarding it costs under this table's rule */}
            {!confirm.meld && !confirm.run && t.jokerAfter[jokerRule] && <p className="confirm-after">{t.jokerAfter[jokerRule]}</p>}
            {confirm.run ? (
              <div className="confirm-meld">
                {confirm.run.map((x) => <Tile key={x} id={x} width={42} match={x === confirm.tile} />)}
              </div>
            ) : confirm.meld ? (
              <div className="confirm-meld">
                <Tile id={confirm.tile} width={48} />
                <span className="confirm-meld-arrow">↔</span>
                <MeldView m={confirm.meld} width={36} jokers={jokers} />
              </div>
            ) : (
              <Tile id={confirm.tile} width={48} joker />
            )}
            <div className="modal-buttons">
              <button className="btn" onClick={() => setConfirm(null)}>{t.cancel}</button>
              <button
                className="btn primary"
                onClick={() => {
                  act({ type: 'discard', tile: confirm.tile })
                  setConfirm(null)
                }}
              >
                {t.yes}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- rate badge + Joker (+ offer / spotlight)
/** Top-left of the table (portrait tablets: the side panel is below it), or above your hand on phones. */
function CornerInfo({ style, small }: { style?: React.CSSProperties; small?: boolean }) {
  const state = useStore((s) => s.state)
  const spotlight = useStore((s) => s.spotlight)
  const t = DICTS[useStore((s) => s.lang)]
  const ruleset = useStore((s) => (s.rules as { ruleset?: string } | null)?.ruleset)
  if (!state) return null
  const view = state.view
  const jokerless = ruleset === 'hk' || ruleset === 'mcr' || ruleset === 'beginner'
  const offer = offerOf(view)
  return (
    <div className="corner-tl" style={style}>
      {/* gambling: the coin rate stays in view */}
      {state.match.mode === 'gambling' && state.match.rate != null && (
        <div className={`rate-badge${small ? ' short' : ''}`} title={t.rateBadge(state.match.rate)}>
          <span className="coin" /> {small ? t.rateShort(state.match.rate) : t.rateBadge(state.match.rate)}
        </div>
      )}
      {/* portrait only (CSS): the side panel is below the table, so keep the Joker in view here (Hong Kong and
          MCR have no Jokers: then only for an offer or a claim spotlight) */}
      {(view.indicator !== null || spotlight || offer !== null || !jokerless) && (
        <div className={`mini-joker${spotlight || offer !== null ? ' spotlit' : ''}`}>
          {offer !== null ? (
            <OfferView />
          ) : spotlight ? (
            <SpotlightView sp={spotlight} />
          ) : view.indicator === null ? (
            <span>{t.noJokers}</span>
          ) : (
            <>
              <span>Joker</span>
              {view.joker_kinds.map((k) => (
                <Tile key={k} kind={k} width={(view.joker_kinds.length > 1 ? 26 : 38) * (small ? 0.75 : 1)} joker />
              ))}
            </>
          )}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- phones held upright
/** Upright phone: too narrow for avatars beside a square table. */
export const isPhone = (w: number, h: number) => w <= 600 && h > w * 1.15

const PH_PAD = 14 // side margin: rounded screen corners
const PH_BOTTOM = 24 // above the home indicator and the rounded bottom corners
const PH_TOP = 70 // the three opponents' cards
const PH_STRIP = 42 // your avatar, flowers and melds, above the hand
const PH_HINT = 20

/**
 * The phone table: the opponents as small cards along the top (left · opposite · right, the same order as
 * their seats), a rectangular table filling the width with every pond and the opponents' hands, then your
 * avatar, flowers and melds, and your hand in two rows of up to 7, kept clear of the screen edges.
 */
function PhoneTable({ view, w, h }: { view: GameView; w: number; h: number }) {
  const lang = useStore((s) => s.lang)
  const tw = Math.min(52, (w - 2 * PH_PAD - 6 * 3) / 7.35)
  const handH = PH_HINT + 2 * tw * 1.54 + 4
  const barH = PH_BOTTOM + handH + 4 + PH_STRIP
  const PW = w - 2 * PH_PAD
  const PH = Math.max(240, h - PH_TOP - barH - 4)
  const planeTop = PH_TOP
  const C = Math.min(110, PW * 0.28)
  const Cs = C * 0.9
  // opponents' tiles as large as their edge allows (at most 24 px)
  const oppSize = (p: PlayerView, along: number, column: boolean) => {
    const hand = p.hand ? p.hand.length : p.hand_count
    const meldTiles = p.melds.reduce((n, m) => n + m.tiles.length, 0) + p.melds.length * 0.3
    const n = column ? Math.max(hand, meldTiles) : hand + meldTiles + 0.4
    return Math.min(24, (along * 0.92) / Math.max(n, 1))
  }
  const top = view.players.find((p) => rel(p.seat) === 2)!
  const topW = oppSize(top, PW, true)
  const topDepth = topW * 1.54 + (top.melds.length ? topW * 1.54 + 4 : 0) + 6
  // the left and right hands run between the top player's row and the coin-rate badge (bottom right), so the
  // corners never overlap; they sit a little lower when the top row is deeper than the badge
  const PH_BADGE = 34
  const sideRoom = PH - topDepth - PH_BADGE - 8
  const sideShift = (topDepth - PH_BADGE) / 2
  const sideW = Math.min(...view.players.filter((p) => rel(p.seat) % 2 === 1).map((p) => oppSize(p, sideRoom, false)))
  const sideDepth = sideW * 1.54 + 6
  // the ponds turn around the compass like a pinwheel; each stops short of the neighbouring hand
  const tbPw = Math.min(28, (PW / 2 - sideDepth + Cs / 2 - 4) / 7)
  // the room a pond may fill before its tiles shrink, towards its own player's hand (PH_SAFE: the hand row sits
  // a little inside the edge, measured)
  const PH_SAFE = 14
  const tbD = PH / 2 - Cs / 2 - 6 - PH_SAFE
  const sideD = PW / 2 - Cs / 2 - 6 - sideDepth - PH_SAFE
  // three rows fit at the start
  const sidePw = Math.min(28, sideD / (2 * 1.22 + 1.5))
  const sideCols = Math.max(6, Math.min(10, Math.floor((PH / 2 - topDepth + Cs / 2 - 4) / sidePw)))
  // and along its edge, up to the neighbouring hand
  const tbW = PW / 2 - sideDepth + Cs / 2 - 4
  const sideAlong = PH / 2 - topDepth + Cs / 2 - 4
  const geoFor = (p: PlayerView): Geo => {
    const r = rel(p.seat)
    if (r === 0) return { along: PW, depth: PH / 2, pw: tbPw, cols: 7, C: Cs, oppW: 0, meldW: 0, maxW: tbW, maxD: tbD - PH_MIN }
    if (r === 2) return { along: PW, depth: PH / 2, pw: tbPw, cols: 7, C: Cs, oppW: topW, meldW: topW, column: true, centered: true, maxW: tbW, maxD: tbD - topDepth }
    return { along: PH, depth: PW / 2, pw: sidePw, cols: sideCols, C: Cs, oppW: sideW, meldW: sideW, centered: true, shift: sideShift, maxW: sideAlong, maxD: sideD }
  }
  const midY = planeTop + PH / 2
  // the points toward the minimum to win, centred under the table (only on a table with a minimum)
  const fc = useStore((s) => s.state?.forecast ?? null)
  const away = useStore((s) => s.state?.away ?? null)
  const hk = useStore((s) => (s.rules as { ruleset?: string } | null)?.ruleset === 'hk')
  // without a minimum: how many tiles the hand still misses
  const showMin = !!fc && (fc.min_points > 0 || away !== null)
  // Hong Kong adds the word faan: on two lines, or the chip reaches the coin rate beside it
  const twoLines = hk && !!fc && fc.min_points > 0
  const PH_MIN = showMin ? (twoLines ? 40 : 28) : 0
  return (
    <>
      <div className="felt" />
      <div className="phone-chips" style={{ left: PH_PAD, right: PH_PAD }}>
        {[3, 2, 1].map((r) => {
          const p = view.players.find((x) => rel(x.seat) === r)!
          return <PhoneChip key={p.seat} p={p} view={view} />
        })}
      </div>
      <div className="plane" style={{ width: PW, height: PH, left: PH_PAD, top: planeTop }}>
        <div className="plane-inner">
          <Compass view={view} C={C} pw={PW} ph={PH} />
          {view.players.map((p) => (
            <SeatFrame key={p.seat} p={p} view={view} geo={geoFor(p)} />
          ))}
        </div>
      </div>
      <PhoneStrip view={view} bottom={PH_BOTTOM + handH + 4} width={PW} />
      <CornerInfo small style={{ left: 'auto', top: 'auto', right: PH_PAD, bottom: PH_BOTTOM + handH + 4 + PH_STRIP + 4, alignItems: 'flex-end' }} />
      {showMin && (
        <div className={`phone-min${twoLines ? ' two' : ''}`} style={{ bottom: PH_BOTTOM + handH + 4 + PH_STRIP + 8 }}>
          {fc.min_points > 0 ? (
            <>
              <span>{DICTS[lang].pointsNowShort}</span>
              <b className={fc.now >= fc.min_points ? 'ok' : ''}>
                {fc.now}
                <small> / {fc.min_points}{hk && ' faan'}</small>
              </b>
            </>
          ) : (
            <span className={away! <= 1 ? 'ok' : ''}>{DICTS[lang].away.short(away!)}</span>
          )}
        </div>
      )}
      <div className="phone-hint" style={{ left: PH_PAD, bottom: PH_BOTTOM + handH + 4 + PH_STRIP + 6 }}>
        <HintButton />
      </div>
      <AdviceBox />
      <Callouts
        posFor={(r) =>
          r === 0
            ? { left: w / 2 - 70, top: planeTop + PH * 0.68 }
            : r === 2
              ? { left: w / 2 - 70, top: planeTop + PH * 0.12 }
              : r === 1
                ? { right: PH_PAD + 8, top: midY - 30 }
                : { left: PH_PAD + 8, top: midY - 30 }
        }
      />
      <HumanHand view={view} tileW={tw} barH={handH} phone={{ bottom: PH_BOTTOM, pad: PH_PAD }} />
      <ActionBar bottom={PH_BOTTOM + handH - PH_HINT + 4} />
    </>
  )
}

/** An opponent on a phone: small avatar, name, score, flowers; gold edge on their turn. */
function PhoneChip({ p, view }: { p: PlayerView; view: GameView }) {
  const match = useStore((s) => s.state!.match)
  const t = DICTS[useStore((s) => s.lang)]
  const name = match.names[p.seat]
  const active = view.current === p.seat && view.phase === 'play'
  return (
    <div className={`phone-chip${active ? ' active' : ''}`} data-seat={p.seat}>
      <div className="avatar-pic" style={{ background: AVATAR_COLORS[p.seat] }}>
        <img className="face" src={avatarUrl(name, p.seat)} alt={name} draggable={false} />
        <span className="avatar-wind">{WIND_ZH[p.wind]}</span>
        {p.seat === view.dealer && <span className="dealer-chip" title={t.dealer}>D</span>}
      </div>
      <div className="phone-chip-info">
        <div className="phone-chip-name">{name}</div>
        <div className="phone-chip-score">
          {match.mode === 'gambling' ? <span className="coin" /> : <span className="trophy">🏆</span>}
          {match.scores[p.seat].toLocaleString()}
          {p.dead_hand && <span className="dead-hand">Dead</span>}
        </div>
        {p.flowers.length > 0 && (
          <div className="phone-chip-flowers">
            {p.flowers.map((f) => (
              <Tile key={f} id={f} width={13} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/** Your own avatar, flowers and melds on a phone, just above your hand. */
function PhoneStrip({ view, bottom, width }: { view: GameView; bottom: number; width: number }) {
  const match = useStore((s) => s.state!.match)
  const spotlight = useStore((s) => s.spotlight)
  const t = DICTS[useStore((s) => s.lang)]
  const me = view.players[HUMAN]
  const jokers = new Set(view.joker_kinds)
  const active = view.current === HUMAN && view.phase === 'play'
  const fw = 16
  // melds share what is left after the avatar (≈ 96 px) and the flowers
  const meldTiles = me.melds.reduce((n, m) => n + m.tiles.length, 0) + me.melds.length * 0.3
  const avail = width - 100 - me.flowers.length * (fw + 2) - 8 - 84 // 84: the Tiles left button
  const mw = Math.max(12, Math.min(26, avail / Math.max(meldTiles, 1)))
  return (
    <div className="phone-strip" style={{ bottom, left: PH_PAD, right: PH_PAD, height: PH_STRIP }}>
      <div className={`phone-me${active ? ' active' : ''}`}>
        <div className="avatar-pic" style={{ background: AVATAR_COLORS[HUMAN] }}>
          <img className="face" src={avatarUrl(match.names[HUMAN], HUMAN)} alt="" draggable={false} />
          <span className="avatar-wind">{WIND_ZH[me.wind]}</span>
          {view.dealer === HUMAN && <span className="dealer-chip" title={t.dealer}>D</span>}
        </div>
        <div className="phone-chip-score">
          {match.mode === 'gambling' ? <span className="coin" /> : <span className="trophy">🏆</span>}
          {match.scores[HUMAN].toLocaleString()}
        </div>
      </div>
      {me.flowers.length > 0 && (
        <div className="phone-flowers">
          {me.flowers.map((f) => (
            <Tile key={f} id={f} width={fw} />
          ))}
        </div>
      )}
      <div className="hand-melds">
        {me.melds.map((m, i) => (
          <MeldView key={i} m={m} width={mw} jokers={jokers} fresh={spotlight?.seat === HUMAN && spotlight.meldIndex === i} />
        ))}
      </div>
      <LeftToggle />
    </div>
  )
}

/** The "Tiles left" button: shows or hides the tiles-left bubbles on your hand. Above the top right of your hand,
 *  or on a phone at the end of your own row (avatar, coins, flowers, melds). */
function LeftToggle() {
  const showLeft = useStore((s) => s.showLeft)
  const toggleLeft = useStore((s) => s.toggleLeft)
  const t = DICTS[useStore((s) => s.lang)]
  return (
    <button type="button" className={`left-toggle${showLeft ? ' on' : ''}`} aria-pressed={showLeft} onClick={toggleLeft} title={t.leftToggleTip}>
      {t.leftToggle}
    </button>
  )
}

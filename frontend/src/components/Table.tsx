import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useStore, type Spotlight } from '../store'
import { DICTS } from '../i18n'
import { Tile } from './Tile'
import { ActionBar } from './ActionBar'
import { kindName, tileKind, WIND_EN, WIND_ZH } from '../tiles'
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
  const spotlight = useStore((s) => s.spotlight)
  const t = DICTS[useStore((s) => s.lang)]
  const ruleset = useStore((s) => (s.rules as { ruleset?: string } | null)?.ruleset)
  const jokerless = ruleset === 'hk' || ruleset === 'mcr'
  if (!state) return <div className="table-wrap" ref={wrap} />
  const view = state.view
  const handW = Math.max(30, Math.min(64, (w - 40) / 19.5))
  const handBarH = handW * 1.5 + 18
  // leave ~115 px each side for the left/right avatars; on narrow (portrait) screens that is more than 62%
  const S = Math.max(260, Math.min(h - handBarH - 4, Math.max(w * 0.62, w - 230)))
  const cy = (h - handBarH) / 2
  return (
    <div className="table-wrap" ref={wrap}>
      <div className="felt" />
      <div className="corner-tl">
      {/* gambling: the coin rate stays in view */}
      {state.match.mode === 'gambling' && state.match.rate != null && (
        <div className="rate-badge">
          <span className="coin" /> {t.rateBadge(state.match.rate)}
        </div>
      )}
      {/* portrait only (CSS): the side panel is below the table, so keep the Joker in view here (Hong Kong and
          MCR have no Jokers: then only for an offer or a claim spotlight) */}
      {(view.indicator !== null || spotlight || offerOf(view) !== null || !jokerless) && (
      <div className={`mini-joker${spotlight || offerOf(view) !== null ? ' spotlit' : ''}`}>
        {offerOf(view) !== null ? (
          <OfferView />
        ) : spotlight ? (
          <SpotlightView sp={spotlight} />
        ) : view.indicator === null ? (
          <span>{t.noJokers}</span>
        ) : (
          <>
            <span>Joker</span>
            {view.joker_kinds.map((k) => (
              <Tile key={k} kind={k} width={view.joker_kinds.length > 1 ? 26 : 38} joker />
            ))}
          </>
        )}
      </div>
      )}
      </div>
      <div className="plane" style={{ width: S, height: S, left: w / 2 - S / 2, top: cy - S / 2 }}>
        <div className="plane-inner">
          <Compass view={view} S={S} />
          {view.players.map((p) => (
            <SeatFrame key={p.seat} p={p} view={view} S={S} />
          ))}
        </div>
      </div>
      {view.players.map((p) => (
        <Avatar key={p.seat} p={p} view={view} w={w} h={h} S={S} cy={cy} barH={handBarH} />
      ))}
      {view.players.map((p) => (
        <SideFlowers key={p.seat} p={p} lay={flowerLayout(rel(p.seat), w, h, S, cy, handBarH)} />
      ))}
      <Callouts w={w} h={h} S={S} cy={cy} />
      <HumanHand view={view} tileW={handW} barH={handBarH} />
      <ActionBar bottom={handBarH + 8} />
    </div>
  )
}

// ---------------------------------------------------------------- centre compass
function Compass({ view, S }: { view: GameView; S: number }) {
  const lang = useStore((s) => s.lang)
  const match = useStore((s) => s.state!.match)
  const t = DICTS[lang]
  const C = S * 0.27
  // after the last game game_no is already past the end: stay on n/n instead of showing 9/8
  const gameLabel = match.games_total ? `${Math.min(match.game_no + 1, match.games_total)}/${match.games_total}` : `${match.game_no + 1}`
  return (
    <div className="compass" style={{ width: C, height: C, left: S / 2 - C / 2, top: S / 2 - C / 2 }}>
      {view.players.map((p) => {
        const r = rel(p.seat)
        const active = view.current === p.seat && view.phase === 'play'
        return (
          <div key={p.seat} className={`compass-side r${r}${active ? ' active' : ''}`}>
            <span className={`wind-badge${p.seat === view.dealer ? ' dealer' : ''}`}>
              <b>{WIND_ZH[p.wind]}</b>
              {WIND_EN[p.wind][0]}
            </span>
            <span className="turn-bar" />
          </div>
        )
      })}
      <div className="compass-center">
        <div className="round">
          {WIND_EN[view.prevalent_wind]} · {t.game} {gameLabel}
        </div>
        <div className="left-count">{view.live_remaining}</div>
        <div className="left-label">{t.tilesLeft}</div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- one seat (rotated frame)
function SeatFrame({ p, view, S }: { p: PlayerView; view: GameView; S: number }) {
  const lastDiscard = useStore((s) => s.lastDiscard)
  const hoverKind = useStore((s) => s.hoverKind)
  const spotlight = useStore((s) => s.spotlight)
  const r = rel(p.seat)
  const jokers = new Set(view.joker_kinds)
  const C = S * 0.24
  const pw = S * 0.07
  const COLS = 7
  // tiles taken by a Chi/Pong/Kong leave the pond: they now sit in the claimer's meld
  const pond = p.discards.filter((d) => !d.claimed)
  const rows = Math.ceil(pond.length / COLS)
  const stride = rows > 3 ? (pw * 1.22 * 3) / rows : pw * 1.22
  const oppW = S * 0.05
  const meldW = S * 0.066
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
        <div className="opp-row" style={{ top: S * 0.5 - meldW * 1.45, left: -S * 0.4 }}>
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
function Callouts({ w, S, cy }: { w: number; h: number; S: number; cy: number }) {
  const callouts = useStore((s) => s.callouts)
  const posFor = (seat: number): React.CSSProperties => {
    const r = rel(seat)
    if (r === 0) return { left: w / 2 - 80, top: cy + S * 0.3 }
    if (r === 1) return { left: w / 2 + S * 0.28, top: cy - 30 }
    if (r === 2) return { left: w / 2 - 80, top: cy - S * 0.38 }
    return { left: w / 2 - S * 0.28 - 160, top: cy - 30 }
  }
  return (
    <AnimatePresence>
      {callouts.map((c) => (
        <motion.div
          key={c.id}
          className="callout"
          style={posFor(c.seat)}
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
function HumanHand({ view, tileW, barH }: { view: GameView; tileW: number; barH: number }) {
  const spotlight = useStore((s) => s.spotlight)
  const lang = useStore((s) => s.lang)
  const act = useStore((s) => s.act)
  const t = DICTS[lang]
  const [confirm, setConfirm] = useState<number | null>(null)
  const [hint, setHint] = useState<string | null>(null)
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
      setConfirm(tile)
      return
    }
    act({ type: 'discard', tile })
  }

  // hovering a hand tile on your turn highlights the same tile everywhere and counts what is left
  useEffect(() => {
    if (!myTurn && hoverKind !== null) setHoverKind(null)
  }, [myTurn, hoverKind, setHoverKind])
  let count: { hand: number; seen: number; left: number } | null = null
  if (myTurn && hoverKind !== null) {
    let seen = 0
    for (const p of view.players) {
      for (const d of p.discards) if (!d.claimed && tileKind(d.tile) === hoverKind) seen++
      for (const m of p.melds) for (const x of m.tiles) if (x >= 0 && tileKind(x) === hoverKind) seen++
    }
    if (view.indicator !== null && tileKind(view.indicator) === hoverKind) seen++
    const inHand = hand.filter((x) => tileKind(x) === hoverKind).length
    const total = hoverKind >= 34 ? 1 : 4
    count = { hand: inHand, seen, left: Math.max(0, total - inHand - seen) }
  }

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
          onClick={myTurn ? () => click(tile) : undefined}
        />
      </motion.div>
    )
  }

  return (
    <div className="hand-bar" style={{ height: barH }}>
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
      {myTurn && (
        <div className="turn-hint">
          {hint ?? (count && hoverKind !== null ? t.tileCount(kindName(hoverKind), count.hand, count.seen, count.left) : TOUCH ? t.yourTurnTouch : t.yourTurn)}
        </div>
      )}
      {confirm !== null && (
        <div className="modal-backdrop">
          <div className="modal small">
            <p>{t.confirmJoker}</p>
            <Tile id={confirm} width={48} joker />
            <div className="modal-buttons">
              <button className="btn" onClick={() => setConfirm(null)}>{t.cancel}</button>
              <button
                className="btn primary"
                onClick={() => {
                  act({ type: 'discard', tile: confirm })
                  setConfirm(null)
                }}
              >
                {t.yes}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

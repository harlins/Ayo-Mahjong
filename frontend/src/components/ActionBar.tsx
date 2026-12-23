import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useStore } from '../store'
import { DICTS } from '../i18n'
import { Tile } from './Tile'
import { showTips } from './Guide'
import { tileKind } from '../tiles'
import type { Action } from '../types'

const HUMAN = 0

/** Big Chi / Pong / Kong / Win / Skip buttons above your hand (rulebook §8). */
export function ActionBar({ bottom }: { bottom: number }) {
  const state = useStore((s) => s.state)
  const lang = useStore((s) => s.lang)
  const act = useStore((s) => s.act)
  const rules = useStore((s) => s.rules)
  const advice = useStore((s) => s.advice)
  const t = DICTS[lang]
  const [chiOpen, setChiOpen] = useState(false)
  const [now, setNow] = useState(Date.now())
  const deadline = state?.deadline_ms ?? null
  useEffect(() => {
    if (!deadline) return
    const id = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(id)
  }, [deadline])
  const view = state?.view
  useEffect(() => setChiOpen(false), [view?.pending?.tile, view?.phase])
  if (!view || !view.awaiting.includes(HUMAN)) return null
  const acts = view.actions.filter((a) => a.type !== 'discard')
  if (!acts.length) return null
  const win = acts.find((a) => a.type === 'win')
  const pong = acts.find((a) => a.type === 'pong')
  const kongs = acts.filter((a) => a.type === 'kong')
  const chis = acts.filter((a) => a.type === 'chi')
  const pass = acts.find((a) => a.type === 'pass')
  const jokers = new Set(view.joker_kinds)
  const offered = view.pending?.tile
  const hk = (rules as { ruleset?: string } | null)?.ruleset === 'hk'
  const words = hk ? t.inFaan : { notEnough: t.notEnough, winShort: t.tips.winShort }
  const orama = (rules as { ruleset?: string } | null)?.ruleset === 'orama108'

  const winTitle = (a: Action) =>
    a.reason === 'dead_hand' ? t.deadHand : a.reason === 'missed_win' ? (orama ? t.missedWin : t.missedWinTile) : a.reason ? words.notEnough : ''
  const winLabel = (a: Action) => (a.instant ? `${t.win} · ${t.instant}` : `${t.win} (${a.points}/${a.min_points})`)

  const total = state?.rules ? Number((state.rules as { claim_timeout_s?: number }).claim_timeout_s ?? 10) * 1000 : 10000
  const left = deadline ? Math.max(0, deadline - now) : null

  return (
    <div className="action-bar" style={{ bottom }}>
      <AnimatePresence>
        {chiOpen && chis.length > 1 && (
          <motion.div className="chi-picker" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <div className="chi-title">{t.chooseChi}</div>
            {chis.map((c, i) => {
              const tiles = [...(c.tiles ?? []), offered!].sort((a, b) => tileKind(a) - tileKind(b))
              return (
                <button key={i} className="chi-option" onClick={() => act({ type: 'chi', tiles: c.tiles })}>
                  {tiles.map((x) => (
                    <Tile key={x} id={x} width={54} highlight={x === offered} joker={jokers.has(tileKind(x))} />
                  ))}
                </button>
              )
            })}
          </motion.div>
        )}
      </AnimatePresence>
      {showTips() && !advice && (
        <div className="action-tips">
          {win && <div>{win.enabled ? t.tips.win : words.winShort}</div>}
          {kongs.length > 0 && <div>{t.tips.kong}</div>}
          {pong && <div>{t.tips.pong}</div>}
          {chis.length > 0 && <div>{t.tips.chi}</div>}
          {pass && !win?.enabled && <div>{t.tips.skip}</div>}
        </div>
      )}
      <div className="action-buttons">
        {win && (
          <button
            className={`act-btn win${win.enabled ? '' : ' disabled'}`}
            disabled={!win.enabled}
            title={winTitle(win)}
            onClick={() => act({ type: 'win' })}
          >
            {winLabel(win)}
            {!win.enabled && <small>{winTitle(win)}</small>}
          </button>
        )}
        {kongs.map((k, i) => (
          <button key={i} className="act-btn" onClick={() => act(k.kind !== undefined ? { type: 'kong', kind: k.kind } : { type: 'kong' })}>
            {t.kong}
            {k.kind !== undefined && <Tile kind={k.kind} width={22} />}
          </button>
        ))}
        {pong && (
          <button className="act-btn" onClick={() => act({ type: 'pong' })}>
            {t.pong}
          </button>
        )}
        {chis.length > 0 && (
          <button
            className="act-btn"
            onClick={() => (chis.length === 1 ? act({ type: 'chi', tiles: chis[0].tiles }) : setChiOpen((v) => !v))}
          >
            {t.chi}
          </button>
        )}
        {pass && (
          <button className="act-btn skip" onClick={() => act({ type: 'pass' })}>
            {t.skip}
          </button>
        )}
      </div>
      {left !== null && (
        <div className="countdown">
          <div className="countdown-fill" style={{ width: `${Math.min(100, (left / total) * 100)}%` }} />
        </div>
      )}
    </div>
  )
}

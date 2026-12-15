import { useState } from 'react'
import { motion } from 'framer-motion'
import { useStore } from '../store'
import { DICTS } from '../i18n'
import { Tile } from './Tile'
import { MeldView } from './Table'
import { sortTiles, tileKind } from '../tiles'
import { avatarUrl } from '../avatar'

const AVATAR_COLORS = ['#3b82f6', '#e8743b', '#a855f7', '#14b8a6']
const ORD = ['1st', '2nd', '3rd', '4th']

/** The winning tile is drawn a little larger than the rest of the hand (40). */
const WIN_W = 52

/** End-of-hand screen: winning hand, itemised points (English over Chinese/local), ranking. */
export function ScoreScreen() {
  const state = useStore((s) => s.state)
  const lang = useStore((s) => s.lang)
  const next = useStore((s) => s.next)
  const rules = useStore((s) => s.rules)
  const setShowLobby = useStore((s) => s.setShowLobby)
  const startGame = useStore((s) => s.startGame)
  const lastOptions = useStore((s) => s.lastOptions)
  const t = DICTS[lang]
  const [peek, setPeek] = useState(false)
  const rec = state?.hand_end
  if (!state || !rec) return null
  const view = state.view
  const names = state.match.names
  const jokers = new Set(view.joker_kinds)
  const res = rec.result
  const matchOver = rec.match_over
  const tournament = state.match.mode === 'tournament'
  const orama = tournament && (rules as { tournament_settlement?: string } | null)?.tournament_settlement === 'orama'

  // kong points are paid to the kong maker on top of the win; show them so the deltas add up
  const kongPay = new Map<number, { total: number; lines: number[] }>()
  for (const l of rec.lines) {
    if (l.why !== 'kong') continue
    const e = kongPay.get(l.to) ?? { total: 0, lines: [] }
    e.total += l.amount
    e.lines.push(l.amount)
    kongPay.set(l.to, e)
  }

  const ranking = [0, 1, 2, 3]
    .map((s) => ({ seat: s, delta: rec.deltas[s], total: rec.scores[s] }))
    .sort((a, b) => (matchOver ? b.total - a.total : b.delta - a.delta))

  if (peek) {
    return (
      <button className="peek-back btn primary" onClick={() => setPeek(false)}>
        {t.ok}
      </button>
    )
  }

  return (
    <motion.div className="score-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className="score-left">
        {res.type === 'draw' && <div className="draw-banner">{t.draw}</div>}
        {res.winners.map((w) => {
          const melds = view.players[w.seat].melds
          const concealed = sortTiles(w.hand.filter((x) => x !== res.tile || w.zimo))
          const winTile = res.tile
          return (
            <div key={w.seat} className="winner-block">
              <div className="winner-title">
                <b>{names[w.seat]}</b> —{' '}
                {w.zimo ? t.selfDrawn : `${t.winOnDiscard} ${res.from_seat !== null ? names[res.from_seat] : ''}`}
              </div>
              <div className="winner-hand">
                {melds.map((m, i) => (
                  <MeldView key={i} m={m} width={40} jokers={jokers} />
                ))}
                <div className="meld">
                  {concealed.map((x) => (
                      <Tile key={x} id={x} width={w.zimo && x === winTile ? WIN_W : 40} joker={jokers.has(tileKind(x))} highlight={w.zimo && x === winTile} />
                  ))}
                </div>
                {!w.zimo && winTile !== null && (
                  <div className="meld win-tile">
                    <Tile id={winTile} width={WIN_W} highlight joker={jokers.has(tileKind(winTile))} />
                  </div>
                )}
                {view.players[w.seat].flowers.length > 0 && (
                  <div className="win-flowers" title={t.seatFlowerHint(view.players[w.seat].wind + 1)}>
                    <span className="win-flowers-label">
                      {t.flower} · {t.seatNo(view.players[w.seat].wind + 1)}
                    </span>
                    <div className="meld">
                      {view.players[w.seat].flowers.map((f) => (
                        <Tile key={f} id={f} width={32} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="score-items">
                {w.score.items.map((it, i) => (
                  <motion.div
                    key={it.key}
                    className="score-item"
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.15 + i * 0.07 }}
                  >
                    <div className="item-name">
                      <span className="en">
                        {it.en}
                        {it.count > 1 ? ` × ${it.count}` : ''}
                      </span>
                      <span className="zh">
                        {it.zh} · {it.local}
                      </span>
                    </div>
                    <div className="item-pts">{it.points}</div>
                  </motion.div>
                ))}
              </div>
              <div className="score-total">
                <span className="total-badge">
                  {w.points} {t.points}
                </span>
                {w.score.capped && <small> (cap)</small>}
                {!tournament && state.match.rate && (
                  <span className="conversion">
                    {w.zimo ? `Zi-Mo: 3 × ${w.points} × ${state.match.rate}` : `${t.winOnDiscard}: 3 × ${w.points} × ${state.match.rate}`}
                    {' = '}
                    {(3 * w.points * state.match.rate).toLocaleString()}
                  </span>
                )}
                {tournament && (
                  <span className="conversion">{w.zimo ? (orama ? t.conversion.zimo : t.conversion.zimoSplit) : (orama ? t.conversion.discard : t.conversion.discardPays)}{orama ? ' · ORAMA' : ''}</span>
                )}
              </div>
            </div>
          )
        })}
        {kongPay.size > 0 && (
          <div className="kong-pay">
            {[...kongPay.entries()].map(([seat, e]) => {
              const payers = rec.lines.some((l) => l.why === 'kong' && l.to === seat && l.from !== null) ? 3 : 1
              const each = e.lines[0]
              const uniform = e.lines.every((x) => x === each) && e.lines.length % payers === 0
              return (
                <div key={seat}>
                  {t.kongPayment(names[seat], e.total.toLocaleString(), uniform ? `${e.lines.length / payers} Kong × ${each.toLocaleString()}${payers === 3 ? ` × 3 ${t.opponentsWord}` : ''}` : '')}
                </div>
              )
            })}
          </div>
        )}
      </div>
      <div className="score-right">
        {rec.player_bankrupt ? (
          <div className="match-over broke">{t.bankrupt} {t.bankruptMsg}</div>
        ) : (
          matchOver && <div className="match-over">{t.final}</div>
        )}
        {(rec.replaced ?? []).map((r) => (
          <div key={r.seat} className="replaced-note">{t.replacedBot(r.old, r.new)}</div>
        ))}
        {ranking.map((r, i) => (
          <motion.div
            key={r.seat}
            className={`rank-row${i === 0 ? ' first' : ''}`}
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2 + i * 0.1 }}
          >
            <span className="rank-ord">{ORD[i]}</span>
            <div className="rank-pic" style={{ background: AVATAR_COLORS[r.seat] }}>
              <img className="face" src={avatarUrl(rec.replaced?.find((x) => x.seat === r.seat)?.old ?? names[r.seat])} alt={names[r.seat]} draggable={false} />
            </div>
            <div className="rank-info">
              <div className="rank-name">{rec.replaced?.find((x) => x.seat === r.seat)?.old ?? names[r.seat]}</div>
              <div className="rank-delta">
                {r.delta > 0 ? '+' : ''}
                {r.delta.toLocaleString()}
              </div>
              <div className="rank-total">Σ {r.total.toLocaleString()}</div>
            </div>
          </motion.div>
        ))}
        <div className="score-buttons">
          <button className="btn ghost" onClick={() => setPeek(true)} title="Table">
            👁
          </button>
          {rec.player_bankrupt ? (
            <button
              className="btn primary big"
              onClick={async () => {
                // a new gambling game starts everyone at 10,000 coins
                if (lastOptions) await startGame(lastOptions)
                else setShowLobby(true)
              }}
            >
              {t.resetCoins(10000)}
            </button>
          ) : matchOver ? (
            <button className="btn primary big" onClick={() => setShowLobby(true)}>
              {t.newMatch}
            </button>
          ) : (
            <button className="btn primary big" onClick={next}>
              {t.ok}
            </button>
          )}
        </div>
      </div>
    </motion.div>
  )
}

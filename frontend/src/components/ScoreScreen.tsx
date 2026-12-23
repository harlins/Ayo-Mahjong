import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { useStore } from '../store'
import { DICTS } from '../i18n'
import { Tile } from './Tile'
import { MeldView } from './Table'
import { countTipRound } from './Guide'
import { FaanTable } from './FaanTable'
import { groupHand, sortTiles, tileKind } from '../tiles'
import { avatarUrl } from '../avatar'

const AVATAR_COLORS = ['#3b82f6', '#e8743b', '#a855f7', '#14b8a6']
const ORD = ['1st', '2nd', '3rd', '4th']

/** Tile width of the winning hand, larger than the table's so it reads at a glance. */
const HAND_W = 50

/** End-of-hand screen: winning hand, itemised points (English over Chinese/local), ranking. */
/** The value of a settlement formula such as `16 ÷ 2 × 100` or `8 + 4 × 50`, read left to right as it was
 * built (so `8 + 4 × 50` is (8 + 4) × 50); NaN for anything else. */
function calcValue(calc: string): number {
  const tok = calc.trim().split(/\s+/)
  let v = Number(tok[0])
  for (let i = 1; i + 1 < tok.length; i += 2) {
    const x = Number(tok[i + 1])
    v = tok[i] === '×' ? v * x : tok[i] === '÷' ? Math.ceil(v / x) : tok[i] === '+' ? v + x : NaN
  }
  return v
}

export function ScoreScreen() {
  const state = useStore((s) => s.state)
  const lang = useStore((s) => s.lang)
  const next = useStore((s) => s.next)
  const setShowLobby = useStore((s) => s.setShowLobby)
  const startGame = useStore((s) => s.startGame)
  const lastOptions = useStore((s) => s.lastOptions)
  const rules = useStore((s) => s.rules)
  const t = DICTS[lang]
  // peeking at the table: the OK button back sits where the eye button was (its rect, taken on the click)
  const [peek, setPeek] = useState<DOMRect | false>(false)
  const [openSeat, setOpenSeat] = useState<number | null>(null)
  const [award, setAward] = useState(false)
  const rec = state?.hand_end
  useEffect(() => {
    if (rec) countTipRound()
  }, [!rec]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!state || !rec) return null
  const view = state.view
  const names = state.match.names
  const jokers = new Set(view.joker_kinds)
  const res = rec.result
  const tournament = state.match.mode === 'tournament'
  // only a tournament (points, a fixed number of games) ends in the award screen; gambling just goes on
  const matchOver = tournament && rec.match_over
  const orama = tournament
  // Hong Kong / MCR: the server says how the score became payments (faan table, 8 + points)
  const convOf = (seat: number) => (rec.conv ?? []).find((c) => c.seat === seat)

  // kong points are paid to the kong maker on top of the win; show them so the deltas add up
  const kongPay = new Map<number, { total: number; lines: number[] }>()
  for (const l of rec.lines) {
    if (l.why !== 'kong') continue
    const e = kongPay.get(l.to) ?? { total: 0, lines: [] }
    e.total += l.amount
    e.lines.push(l.amount)
    kongPay.set(l.to, e)
  }

  // why each seat gained or lost: one line per settlement entry, with the formula behind it
  const rate = tournament ? 1 : (state.match.rate ?? 1)
  const winPts = (seat: number) => res.winners.find((w) => w.seat === seat)?.points ?? res.winners[0]?.points ?? 0
  const formula = (why: string, amount: number, winner: number) => {
    const p = winPts(winner)
    if (why === 'kong') return rate > 1 ? `${amount / rate} × ${rate}` : ''
    if (tournament) return `${p} × ${why === 'zimo' ? 8 : why === 'discard' ? 6 : 1}`
    return why === 'discard' ? `3 × ${p} × ${rate}` : `${p} × ${rate}`
  }
  // how a winner was paid, for the score screen: the rule in words, then each payer with the formula, payers
  // with the same formula on one line
  const payExplain = (w: (typeof res.winners)[number]) => {
    const wl = rec.lines.filter((l) => l.to === w.seat && l.from !== null && ['zimo', 'discard', 'shared', 'base'].includes(l.why))
    if (!wl.length) return null
    const kind = convOf(w.seat)?.kind
    const rule =
      kind === 'hk'
        ? w.zimo ? 'hkZimo' : wl.some((l) => l.why === 'shared') ? 'hkDiscardHalf' : 'hkDiscardAll'
        : kind === 'mcr' ? (w.zimo ? 'mcrZimo' : 'mcrDiscard') : w.zimo ? 'zimo' : 'discard'
    const groups: { names: string[]; calc: string; amount: number; short: boolean }[] = []
    for (const l of wl) {
      const calc = l.calc ?? formula(l.why, l.amount, w.seat)
      const who = names[l.from!] + (l.why === 'discard' && !w.zimo ? ` ${t.discarderTag}` : '')
      const short = calcValue(calc) !== l.amount
      const g = groups.find((x) => x.calc === calc && x.amount === l.amount && !short && !x.short && !x.names[0].endsWith(t.discarderTag))
      if (g && !who.endsWith(t.discarderTag)) g.names.push(who)
      else groups.push({ names: [who], calc, amount: l.amount, short })
    }
    return { rule: t.payRule[rule], groups, total: wl.reduce((n, l) => n + l.amount, 0) }
  }
  const breakdown = (seat: number) => {
    const out: { label: string; calc: string; amount: number }[] = []
    for (const l of rec.lines) {
      if (l.to !== seat && l.from !== seat) continue
      const gain = l.to === seat
      let label = t.why[l.why] ?? l.why
      if (l.why === 'kong') label += ` ${t.kongKind(l.amount / rate >= 6)}`
      if (l.from !== null) label += ` · ${gain ? t.fromWho(names[l.from]) : t.toWho(names[l.to])}`
      const calc = l.calc ?? formula(l.why, l.amount, l.why === 'defended' ? res.winners[0]?.seat ?? l.to : l.to)
      out.push({ label, calc, amount: gain ? l.amount : -l.amount })
    }
    // say why a seat got nothing from the win itself (a Kong line alone does not explain that)
    if (!out.some((o) => !o.label.startsWith(t.why.kong))) {
      const why =
        res.type === 'draw'
          ? t.zeroWhy.draw
          : seat === res.from_seat
            ? t.zeroWhy.discarder
            : res.winners.some((w) => w.zimo)
              ? t.zeroWhy.zimoOther
              : t.zeroWhy.none
      out.unshift({ label: why, calc: '', amount: 0 })
    }
    return out
  }

  const ranking = [0, 1, 2, 3]
    .map((s) => ({ seat: s, delta: rec.deltas[s], total: rec.scores[s] }))
    .sort((a, b) => b.delta - a.delta)

  if (award && matchOver) {
    return <AwardScreen onBack={() => setAward(false)} />
  }

  if (peek) {
    return (
      <button
        className="peek-back btn primary"
        style={{ left: peek.left, top: peek.top, minWidth: peek.width, height: peek.height, right: 'auto', bottom: 'auto' }}
        onClick={() => setPeek(false)}
      >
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
          // the hand split into the sets it was scored with; the winning tile sits inside its set
          const grouped = groupHand(w.hand, w.score.groups ?? [], jokers)
          return (
            <div key={w.seat} className="winner-block">
              <div className="winner-title">
                <b>{names[w.seat]}</b> —{' '}
                {w.zimo ? t.selfDrawn : `${t.winOnDiscard} ${res.from_seat !== null ? names[res.from_seat] : ''}`}
              </div>
              <div className="winner-hand">
                {melds.map((m, i) => (
                  <MeldView key={i} m={m} width={HAND_W} jokers={jokers} />
                ))}
                {grouped ? (
                  grouped.map((set, gi) => (
                    <div key={gi} className="meld">
                      {set.map((x) => (
                        <Tile key={x} id={x} width={HAND_W} joker={jokers.has(tileKind(x))} highlight={x === winTile} />
                      ))}
                    </div>
                  ))
                ) : (
                  <div className="meld">
                    {concealed.map((x) => (
                      <Tile key={x} id={x} width={HAND_W} joker={jokers.has(tileKind(x))} highlight={w.zimo && x === winTile} />
                    ))}
                  </div>
                )}
                {!grouped && !w.zimo && winTile !== null && (
                  <div className="meld win-tile">
                    <Tile id={winTile} width={HAND_W} highlight joker={jokers.has(tileKind(winTile))} />
                  </div>
                )}
                {view.players[w.seat].flowers.length > 0 && (
                  <div className="win-flowers" title={t.seatFlowerHint(view.players[w.seat].wind + 1)}>
                    <span className="win-flowers-label">
                      {t.flower} · {t.seatNo(view.players[w.seat].wind + 1)}
                    </span>
                    <div className="meld">
                      {view.players[w.seat].flowers.map((f) => (
                        <Tile key={f} id={f} width={38} />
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
                  {w.points} {convOf(w.seat)?.kind === 'hk' ? t.faan : t.points}
                </span>
                {w.score.capped && convOf(w.seat)?.kind !== 'hk' && <small> (cap)</small>}
                {convOf(w.seat) ? (
                  <span className="conversion">
                    {convOf(w.seat)!.kind === 'hk'
                      ? t.hkConv(convOf(w.seat)!.faan ?? w.points, convOf(w.seat)!.base ?? 0, convOf(w.seat)!.spicy ?? 'half')
                      : t.mcrConv(w.points)}
                    {!tournament && state.match.rate ? ` · × ${state.match.rate}` : ''}
                  </span>
                ) : !tournament && state.match.rate && (
                  <span className="conversion">
                    {w.zimo ? `Zi-Mo: 3 × ${w.points} × ${state.match.rate}` : `${t.winOnDiscard}: 3 × ${w.points} × ${state.match.rate}`}
                    {' = '}
                    {(3 * w.points * state.match.rate).toLocaleString()}
                  </span>
                )}
                {tournament && !convOf(w.seat) && (
                  <span className="conversion">{w.zimo ? (orama ? t.conversion.zimo : t.conversion.zimoSplit) : (orama ? t.conversion.discard : t.conversion.discardPays)}{orama ? ' · ORAMA' : ''}</span>
                )}
              </div>
              {convOf(w.seat)?.kind === 'hk' && (
                <FaanTable
                  faan={convOf(w.seat)!.faan ?? w.points}
                  raw={w.score.items.reduce((n, it) => n + it.points, 0)}
                  cap={Number((rules as { point_cap?: number | null } | null)?.point_cap ?? 13)}
                  spicy={convOf(w.seat)!.spicy ?? 'half'}
                />
              )}
              {(() => {
                const ex = payExplain(w)
                if (!ex) return null
                return (
                  <div className="kong-pay pay-explain">
                    <b>{ex.rule}</b>
                    {ex.groups.map((g, i) => (
                      <div key={i}>
                        {t.payEach(g.names.join(', '), g.calc, g.amount.toLocaleString(), g.names.length > 1)}
                        {g.short && <em> ({t.payShort})</em>}
                      </div>
                    ))}
                    {ex.groups.length > 1 || ex.groups[0].names.length > 1 ? <div>{t.payTotal(ex.total.toLocaleString())}</div> : null}
                  </div>
                )
              })()}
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
        ) : null}
        {(rec.replaced ?? []).map((r) => (
          <div key={r.seat} className="replaced-note">{t.replacedBot(r.old, r.new)}</div>
        ))}
        <div className="rank-grid">
        {ranking.map((r, i) => (
          <motion.div
            key={r.seat}
            className={`rank-row clickable${i === 0 ? ' first' : ''}${openSeat === r.seat ? ' open' : ''}`}
            onClick={() => setOpenSeat(openSeat === r.seat ? null : r.seat)}
            title={t.tapForDetail}
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2 + i * 0.1 }}
          >
            <span className="rank-ord">{ORD[i]}</span>
            <div className="rank-pic" style={{ background: AVATAR_COLORS[r.seat] }}>
              <img className="face" src={avatarUrl(rec.replaced?.find((x) => x.seat === r.seat)?.old ?? names[r.seat], r.seat)} alt={names[r.seat]} draggable={false} />
            </div>
            <div className="rank-info">
              <div className="rank-name">{rec.replaced?.find((x) => x.seat === r.seat)?.old ?? names[r.seat]}</div>
              <div className="rank-delta">
                {r.delta > 0 ? '+' : ''}
                {r.delta.toLocaleString()}
              </div>
              <div className="rank-total">Σ {r.total.toLocaleString()}</div>
              {openSeat === r.seat && (
                <div className="rank-why">
                  {breakdown(r.seat).map((b, k) => (
                    <div key={k} className="why-line">
                      <span>
                        {b.label}
                        {b.calc && <em> ({b.calc})</em>}
                      </span>
                      {b.amount !== 0 && (
                        <b className={b.amount < 0 ? 'neg' : ''}>
                          {b.amount > 0 ? '+' : ''}
                          {b.amount.toLocaleString()}
                        </b>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        ))}
        </div>
        <div className="rank-hint">{t.tapForDetail}</div>
        <div className="score-buttons">
          <button className="btn ghost" onClick={(e) => setPeek(e.currentTarget.getBoundingClientRect())} title="Table">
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
            <button className="btn primary big" onClick={() => setAward(true)}>
              {t.seeFinal}
            </button>
          ) : (
            <button className="btn primary big" onClick={next}>
              {t.nextRound} ›
            </button>
          )}
        </div>
      </div>
    </motion.div>
  )
}

/** After the last game of a tournament: the champion big in the middle, every player's total beside it. */
function AwardScreen({ onBack }: { onBack: () => void }) {
  const state = useStore((s) => s.state)
  const lang = useStore((s) => s.lang)
  const setShowLobby = useStore((s) => s.setShowLobby)
  const t = DICTS[lang]
  if (!state?.hand_end) return null
  const names = state.match.names
  const scores = state.hand_end.scores
  const order = [0, 1, 2, 3].sort((a, b) => scores[b] - scores[a] || a - b)
  // equal totals share a place
  const place = (seat: number) => 1 + order.filter((o) => scores[o] > scores[seat]).length
  const champs = order.filter((s) => place(s) === 1)
  const nameOf = (seat: number) => (seat === 0 ? names[0] || t.you : names[seat])
  return (
    <motion.div className="score-overlay award" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className="award-main">
        <motion.div className="award-trophy" initial={{ scale: 0.2, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 160, damping: 12 }}>
          🏆
        </motion.div>
        <div className="award-title">{champs.length > 1 ? t.champions : t.champion}</div>
        <div className="award-champs">
          {champs.map((s) => (
            <motion.div key={s} className="award-champ" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.35 }}>
              <div className="award-pic" style={{ background: AVATAR_COLORS[s] }}>
                <img className="face" src={avatarUrl(names[s], s)} alt={names[s]} draggable={false} />
              </div>
              <div className="award-name">{nameOf(s)}</div>
              <div className="award-points">
                {scores[s].toLocaleString()} {t.points}
              </div>
            </motion.div>
          ))}
        </div>
        {state.match.games_total && <div className="award-sub">{t.afterGames(state.match.games_total)}</div>}
      </div>
      <div className="score-right award-list">
        <div className="match-over">{t.final}</div>
        {order.map((s, i) => (
          <motion.div
            key={s}
            className={`rank-row${place(s) === 1 ? ' first' : ''}`}
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.5 + i * 0.12 }}
          >
            <span className="rank-ord">{ORD[place(s) - 1]}</span>
            <div className="rank-pic" style={{ background: AVATAR_COLORS[s] }}>
              <img className="face" src={avatarUrl(names[s], s)} alt={names[s]} draggable={false} />
            </div>
            <div className="rank-info">
              <div className="rank-name">{nameOf(s)}</div>
              <div className="rank-delta">{scores[s].toLocaleString()}</div>
            </div>
          </motion.div>
        ))}
        <div className="score-buttons">
          <button className="btn ghost" onClick={onBack} title={t.back}>
            ←
          </button>
          <button className="btn primary big" onClick={() => setShowLobby(true)}>
            {t.newMatch}
          </button>
        </div>
      </div>
    </motion.div>
  )
}

import { useMemo } from 'react'
import { useStore } from '../store'
import { DICTS } from '../i18n'
import { Modal } from './Modal'
import { Tile } from './Tile'
import { JOKER_KIND, WIND_ID, WIND_EN } from '../tiles'
import { EXAMPLES, parseExample, rulesetOf, scoreExample } from '../examples'
import { HouseRules } from '../engine/rules'
import type { RefRow } from '../types'

/** Popup with an example hand for one row of the points reference, scored by the engine. */
export function PatternExample({ row, onClose }: { row: RefRow; onClose: () => void }) {
  const lang = useStore((s) => s.lang)
  const rules = useStore((s) => s.rules)
  const config = useStore((s) => s.config)
  const jokerKinds = useStore((s) => s.state?.view.joker_kinds)
  const t = DICTS[lang]
  const ex = EXAMPLES[row.key]
  const parsed = useMemo(() => (ex ? parseExample(ex) : null), [ex])
  const score = useMemo(() => {
    if (!ex) return null
    // the table the row belongs to, with the current game's options (limit, Joker on/off, ...)
    const base = (rules ?? config?.defaults ?? {}) as Record<string, unknown>
    return scoreExample(ex, HouseRules.fromDict({ ...base, ruleset: rulesetOf(row.key) }))
  }, [ex, rules, config, row.key])
  if (!ex || !parsed) return null
  const beginner = rulesetOf(row.key) === 'beginner'
  const jokerKind = beginner ? JOKER_KIND : jokerKinds?.find((k) => k < 34)
  const winds = lang === 'id' ? WIND_ID : WIND_EN
  // the winning tile: its last copy in the concealed groups
  let winAt: [number, number] | null = null
  parsed.groups.forEach((g, gi) => {
    if (g.exposed || g.concealedKong) return
    g.tiles.forEach((tl, ti) => {
      if (!tl.joker && tl.kind === parsed.win) winAt = [gi, ti]
    })
  })
  const isWin = (gi: number, ti: number) => !ex.instant && winAt !== null && winAt[0] === gi && winAt[1] === ti
  const group = (gi: number) => {
    const g = parsed.groups[gi]
    return (
      <div key={gi} className={`ex-group${g.hi ? ' hi' : ''}`}>
        {g.tiles.map((tl, ti) => (
          <Tile key={ti} kind={tl.joker ? (jokerKind ?? tl.kind) : tl.kind} joker={tl.joker} width={32} latest={isWin(gi, ti)} />
        ))}
        {g.concealedKong && <small>{t.example.concealedKong}</small>}
      </div>
    )
  }
  const hidden = parsed.groups.map((_, i) => i).filter((i) => !parsed.groups[i].exposed)
  const open = parsed.groups.map((_, i) => i).filter((i) => parsed.groups[i].exposed)
  const unit = rulesetOf(row.key) === 'hk' ? 'faan' : ''
  const cols = row.points.split(' / ')
  const jokerCols = cols.length === 2 ? cols : null
  const usesJoker = parsed.groups.some((g) => g.tiles.some((tl) => tl.joker))
  return (
    <Modal onClose={onClose}>
      <div className="modal example-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={row.en}>
        <div className="ex-head">
          <div>
            <h2>{row.en}</h2>
            <div className="ex-sub">
              {row.zh} · {row.local}
            </div>
          </div>
          <div className="ex-points">{row.points}</div>
        </div>
        {/* "+10 / +20": with a Joker / without one; say which and which one this example gets */}
        {jokerCols && <p className="ex-note ex-cols">{t.example.jokerCols(jokerCols[0], jokerCols[1], usesJoker)}</p>}
        <div className="ex-hand">{hidden.map(group)}</div>
        {open.length > 0 && (
          <div className="ex-hand">
            <span className="ex-label">{t.example.exposed}</span>
            {open.map(group)}
          </div>
        )}
        {parsed.flowers.length > 0 && (
          <div className="ex-hand">
            <span className="ex-label">{t.flower}</span>
            <div className="ex-group">
              {parsed.flowers.map((k) => (
                <Tile key={k} kind={k} width={28} />
              ))}
            </div>
          </div>
        )}
        <div className="ex-meta">
          {!ex.instant && winAt !== null && <span>{t.example.winTile}</span>}
          {!beginner && <span>{t.example.winds(winds[parsed.seat], winds[parsed.prev])}</span>}
        </div>
        {ex.note && <p className="ex-note">{ex.note}</p>}
        {ex.instant && <p className="ex-note">{t.example.instant}</p>}
        {score ? (
          <div className="ex-score">
            <div className="ex-score-title">{t.example.scores}</div>
            {score.items.map((i) => (
              <div key={i.key} className={`ex-item${i.key === row.key ? ' on' : ''}`}>
                <span>
                  {i.en}
                  {i.count > 1 ? ` ×${i.count}` : ''} <small>{i.zh} · {i.local}</small>
                </span>
                <b>+{i.points}</b>
              </div>
            ))}
            <div className="ex-item total">
              <span>
                {t.example.total}
                {score.min_total !== score.total && <small> ({t.example.counts(score.min_total)})</small>}
              </span>
              <b>
                {score.total} {unit}
              </b>
            </div>
          </div>
        ) : (
          <p className="ex-note">{t.example.notWin}</p>
        )}
        <div className="modal-buttons">
          <button className="btn primary" onClick={onClose}>
            {t.example.close}
          </button>
        </div>
      </div>
    </Modal>
  )
}

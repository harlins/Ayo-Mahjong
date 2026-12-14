import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { DICTS } from '../i18n'
import { Tile } from './Tile'
import { OfferView, offerOf, SpotlightView } from './Table'
import { kindName } from '../tiles'

const SECTIONS = ['patterns', 'win', 'sets', 'jokers', 'flowers']

/** Right panel: Joker card on top, the pattern-points reference, then the game log. */
export function SidePanel() {
  const state = useStore((s) => s.state)
  const reference = useStore((s) => s.reference)
  const rules = useStore((s) => s.rules)
  const log = useStore((s) => s.log)
  const spotlight = useStore((s) => s.spotlight)
  const lang = useStore((s) => s.lang)
  const t = DICTS[lang]
  const [logOpen, setLogOpen] = useState(true)
  const logRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight })
  }, [log.length])
  const view = state?.view
  const fc = state?.forecast ?? null
  // key -> points: the items your hand already scores
  const active = new Map<string, number>()
  for (const x of fc?.items ?? []) active.set(x.key, x.points)
  // pattern points come as "with Joker / without Joker": bold the one that applies to your hand now
  const jokerCols = (text: string) => {
    const parts = text.split(' / ')
    if (!fc || parts.length !== 2) return text
    const on = fc.with_joker ? 0 : 1
    return (
      <>
        <span className={on === 0 ? 'col-on' : 'col-off'}>{parts[0]}</span>
        {' / '}
        <span className={on === 1 ? 'col-on' : 'col-off'}>{parts[1]}</span>
      </>
    )
  }
  const minPoints = Number((rules as { min_points?: number } | null)?.min_points ?? 5)

  return (
    <aside className="side-panel">
      {view && (
        <section className={`card joker-card${spotlight || offerOf(view) !== null ? ' spotlit' : ''}`}>
          {offerOf(view) !== null ? (
            <OfferView big />
          ) : spotlight ? (
            <SpotlightView sp={spotlight} big />
          ) : (
          <>
          <h3>{t.joker}</h3>
          <div className="joker-row">
            <div className="joker-col">
              <Tile id={view.indicator} width={56} />
              <span>{t.indicator}</span>
            </div>
            <span className="arrow">→</span>
            <div className="joker-col">
              <div className="joker-tiles">
                {view.joker_kinds.map((k) => (
                  <Tile key={k} kind={k} width={view.joker_kinds.length > 1 ? 40 : 60} joker />
                ))}
              </div>
              <span>{view.joker_kinds.length > 1 ? `4 × ${t.joker}` : kindName(view.joker_kinds[0])}</span>
            </div>
          </div>
          </>
          )}
        </section>
      )}
      <section className="card ref-card">
        <h3>
          {t.pointsRef}
          <span className="min-badge">
            {t.minNeeded}: {minPoints}
          </span>
        </h3>
        {fc && (
          <div className="forecast">
            <div className="forecast-now">
              <span>{t.pointsNow}</span>
              <b className={fc.now >= fc.min_points ? 'ok' : ''}>{fc.now}</b>
            </div>
            {/* where the number comes from (those rows can be far down the list) */}
            <div className="forecast-items">
              {fc.items
                .filter((x) => x.points > 0)
                .map((x) => (
                  <span key={x.key}>
                    {reference.find((r) => r.key === x.key)?.en ?? x.key} <b>+{x.points}</b>
                  </span>
                ))}
            </div>
          </div>
        )}
        <div className="ref-scroll">
          {SECTIONS.map((sec) => (
            <div key={sec} className="ref-section">
              <div className="ref-section-title">
                {t.sections[sec]}
                {sec === 'patterns' && <small> ({jokerCols(t.withWithout)})</small>}
              </div>
              {reference
                .filter((r) => r.section === sec)
                // rows your hand already scores go to the top of their section, highlighted with their points
                .map((r, i) => ({ r, i, on: active.get(r.key) }))
                .sort((a, b) => Number(b.on !== undefined) - Number(a.on !== undefined) || a.i - b.i)
                .map(({ r, on }) => (
                  <div key={r.key} className={`ref-row${on !== undefined ? ' active' : ''}`}>
                    <div className="ref-name">
                      <span className="en">{r.en}</span>
                      <span className="zh">
                        {r.zh} · {r.local}
                      </span>
                    </div>
                    <div className="ref-pts">{sec === 'patterns' ? jokerCols(r.points) : on !== undefined ? `+${on}` : r.points}</div>
                  </div>
                ))}
            </div>
          ))}
        </div>
      </section>
      <section className={`card log-card${logOpen ? '' : ' closed'}`}>
        <h3 onClick={() => setLogOpen((v) => !v)} className="clickable">
          {t.log} <span>{logOpen ? '▾' : '▸'}</span>
        </h3>
        {logOpen && (
          <div className="log" ref={logRef}>
            {log.map((l) => (
              <div key={l.id}>{l.text}</div>
            ))}
          </div>
        )}
      </section>
    </aside>
  )
}

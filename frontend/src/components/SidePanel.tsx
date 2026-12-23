import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { DICTS } from '../i18n'
import { Tile } from './Tile'
import { isBeginner } from './Lobby'
import { OfferView, offerOf, SpotlightView } from './Table'
import { PatternExample } from './PatternExample'
import { ReadyCard } from './ReadyCard'
import { EXAMPLES } from '../examples'
import { kindName } from '../tiles'
import { FLOWER_KEYS } from '../engine/scoring_hk'
import type { RefRow } from '../types'

/** The Beginner table lists these; the rest is one tap away. */
const COMMON = ['h_common', 'h_all_pungs', 'h_mixed_suit', 'h_full_suit', 'h_seven_pairs', 'h_dragon', 'h_zimo']

const BASE_SECTIONS = ['patterns', 'limit', 'win', 'sets', 'jokers', 'flowers']

/** Right panel: Joker card on top, the pattern-points reference, then the game log. */
export function SidePanel() {
  const state = useStore((s) => s.state)
  const reference = useStore((s) => s.reference)
  const rules = useStore((s) => s.rules)
  const log = useStore((s) => s.log)
  const spotlight = useStore((s) => s.spotlight)
  const lang = useStore((s) => s.lang)
  const t = DICTS[lang]
  const [allRows, setAllRows] = useState(false)
  const [logOpen, setLogOpen] = useState(true)
  const [example, setExample] = useState<RefRow | null>(null)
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
  const row = (r: RefRow, on?: number) => (
    <div
      key={r.key}
      className={`ref-row${on !== undefined ? (offMin.has(r.key) ? ' active off-min' : ' active') : ''}${EXAMPLES[r.key] ? ' has-example' : ''}`}
      onClick={EXAMPLES[r.key] ? () => setExample(r) : undefined}
      title={EXAMPLES[r.key] ? t.example.hint : undefined}
    >
      <div className="ref-name">
        <span className="en">{r.en}</span>
        <span className="zh">
          {r.zh} · {r.local}
        </span>
      </div>
      <div className="ref-pts">
        {r.section === 'patterns' ? jokerCols(r.points) : on !== undefined ? `+${on}` : r.points}
        {on !== undefined && offMin.has(r.key) && <small className="off-min-note">{t.noFlowersShort}</small>}
      </div>
    </div>
  )
  const ruleset = (rules as { ruleset?: string } | null)?.ruleset ?? 'orama108'
  const beginner = isBeginner(rules as { ruleset?: string; min_points?: number } | null)
  // flower items your hand scores but that do not count toward the minimum to win: shown dimmed, last
  const offMin = new Set<string>(
    beginner ? [] // no minimum, so nothing is left out of it
      : ruleset === 'mcr' ? ['m_flower']
      : ruleset === 'hk' && !(rules as { hk_flowers_count?: boolean } | null)?.hk_flowers_count ? FLOWER_KEYS : [],
  )
  const words = ruleset === 'hk' ? t.inFaan : t
  const minPoints = Number((rules as { min_points?: number } | null)?.min_points ?? 5)
  // Hong Kong and MCR have no Jokers at all: the Joker card only appears for an offer or a claim spotlight
  const jokerless = ruleset === 'hk' || ruleset === 'mcr'
  // MCR lists its 81 fan by point grade (sections "pts88" ... "pts1")
  const grades = [...new Set(reference.map((r) => r.section).filter((x) => x.startsWith('pts')))]
    .sort((a, b) => Number(b.slice(3)) - Number(a.slice(3)))
  const SECTIONS = [...BASE_SECTIONS, ...grades]
  const sectionLabel = (sec: string) => t.sections[sec] ?? t.ptsSection(sec.slice(3))

  return (
    <aside className="side-panel">
      {view && (!jokerless || spotlight || offerOf(view) !== null) && (
        <section className={`card joker-card${spotlight || offerOf(view) !== null ? ' spotlit' : ''}`}>
          {offerOf(view) !== null ? (
            <OfferView big />
          ) : spotlight ? (
            <SpotlightView sp={spotlight} big />
          ) : view.indicator === null ? (
          <div className="no-jokers">
            <h3>{t.noJokers}</h3>
            <span>{t.noJokersHint}</span>
          </div>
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
          {words.pointsRef}
          {!beginner && <span className="min-badge">
            {t.minNeeded}: {minPoints}
            {ruleset === 'hk' && ` ${t.faan.toLowerCase()}`}
            {/* Hong Kong (unless its house rule counts them) and MCR leave flowers out of the minimum */}
            {(ruleset === 'mcr' || (ruleset === 'hk' && !(rules as { hk_flowers_count?: boolean } | null)?.hk_flowers_count)) && <small className="min-note">{t.noFlowers}</small>}
          </span>}
        </h3>
        <div className="ruleset-line">
          {t.ruleset}: {beginner ? t.rulesets.beginner : t.rulesets[(rules as { ruleset?: string } | null)?.ruleset ?? 'orama108'] ?? t.rulesets.orama108}
        </div>
        {/* without a minimum the points say nothing about winning: show how far the hand is from complete */}
        {fc && fc.min_points === 0 && state?.away != null && (
          <div className="forecast">
            <div className="forecast-now away">
              <span>{t.away.title}</span>
              <b className={state.away <= 1 ? 'ok' : ''}>{t.away.short(state.away)}</b>
            </div>
            <small>{t.away.note}</small>
          </div>
        )}
        {fc && fc.min_points > 0 && (
          <div className="forecast">
            <div className="forecast-now">
              <span>{words.pointsNow}</span>
              <b className={fc.now >= fc.min_points ? 'ok' : ''}>
                {fc.now}
                <small> / {fc.min_points}{ruleset === 'hk' && ` ${t.faan.toLowerCase()}`}</small>
              </b>
            </div>
          </div>
        )}
        <ReadyCard />
        <div className="ref-hint">{t.example.hint}</div>
        <div className="ref-scroll">
          {/* everything your hand already scores, from every section, first */}
          {active.size > 0 && (
            <div className="ref-section mine">
              <div className="ref-section-title">{t.scoredNow}</div>
              {reference
                .filter((r) => active.has(r.key))
                .sort((a, b) => Number(offMin.has(a.key)) - Number(offMin.has(b.key)) || SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section))
                .map((r) => row(r, active.get(r.key)))}
            </div>
          )}
          {beginner && !allRows && (
            <div className="ref-section">
              <div className="ref-section-title">{t.common}</div>
              {COMMON.flatMap((k) => reference.filter((r) => r.key === k && !active.has(k))).map((r) => row(r))}
            </div>
          )}
          {beginner && (
            <button className="btn ref-more" onClick={() => setAllRows((v) => !v)}>
              {allRows ? t.fewPatterns : t.allPatterns(reference.length)}
            </button>
          )}
          {(!beginner || allRows) && SECTIONS.filter((sec) => reference.some((r) => r.section === sec)).map((sec) => (
            <div key={sec} className="ref-section">
              <div className="ref-section-title">
                {sectionLabel(sec)}
                {sec === 'patterns' && view?.indicator != null && <small className="ref-cols">{jokerCols(t.withWithout)}</small>}
              </div>
              {reference.filter((r) => r.section === sec && !active.has(r.key)).map((r) => row(r))}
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
      {example && <PatternExample row={example} onClose={() => setExample(null)} />}
    </aside>
  )
}

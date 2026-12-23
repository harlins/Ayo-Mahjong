import { useStore } from '../store'
import { DICTS } from '../i18n'
import { Tile } from './Tile'
import { kindName } from '../tiles'
import type { Wait } from '../engine/ready'

const MANY = 8 // a hand with Jokers can wait for almost anything: say how many instead of listing them
const CHOICES = 3

const best = (w: Wait) => Math.max(w.discard ?? 0, w.zimo)

/** In the points panel once you are one tile away: each winning tile, how many are left, and what it scores. */
export function ReadyCard() {
  const ready = useStore((s) => s.state?.ready ?? null)
  const jokerKinds = useStore((s) => s.state?.view.joker_kinds) ?? []
  const t = DICTS[useStore((s) => s.lang)].ready
  const hk = useStore((s) => (s.rules as { ruleset?: string } | null)?.ruleset === 'hk')
  // a Win you may take right now says it all
  const canWin = useStore((s) => !!s.state?.view.actions.some((a) => a.type === 'win' && a.enabled))
  if (!ready || canWin) return null
  const min = ready.min_points
  const unit = hk ? ' faan' : ''
  const pts = (label: string, v: number | null) =>
    v === null ? null : (
      <span className={v >= min ? 'ok' : 'no'}>
        {label} <b>{v}</b>{unit}
      </span>
    )
  const list = (waits: Wait[]) => {
    const shown = waits.length > MANY ? [...waits].sort((a, b) => best(b) - best(a)).slice(0, 4) : waits
    return (
      <>
        {waits.length > MANY && <div className="ready-many">{t.any(waits.length)}</div>}
        {shown.map((w) => (
          <div key={w.kind} className={`ready-wait${w.left ? '' : ' gone'}`}>
            <Tile kind={w.kind} width={26} joker={jokerKinds.includes(w.kind)} title={kindName(w.kind)} />
            <span className="ready-left" title={t.leftTitle}>{t.left(w.left)}</span>
            <span className="ready-pts">
              {pts(t.discard, w.discard)}
              {pts(t.zimo, w.zimo)}
            </span>
          </div>
        ))}
      </>
    )
  }
  return (
    <div className="ready-card">
      {ready.waits.length > 0 ? (
        <>
          <div className="ready-title">{t.now}</div>
          {list(ready.waits)}
        </>
      ) : (
        <>
          <div className="ready-title">{t.after}</div>
          {ready.discards.slice(0, CHOICES).map((d) => (
            <div key={d.kind} className="ready-choice">
              <div className="ready-discard">
                <Tile kind={d.kind} width={30} title={kindName(d.kind)} />
                <span>{t.waitsFor}</span>
              </div>
              <div>{list(d.waits)}</div>
            </div>
          ))}
          {ready.discards.length > CHOICES && <div className="ready-many">{t.more(ready.discards.length - CHOICES)}</div>}
        </>
      )}
      <small>{t.note}</small>
    </div>
  )
}

/** One line for a phone, where the panel is below the table: the tiles you wait for and their best points. */
export function ReadyLine() {
  const ready = useStore((s) => s.state?.ready ?? null)
  const jokerKinds = useStore((s) => s.state?.view.joker_kinds) ?? []
  const t = DICTS[useStore((s) => s.lang)].ready
  if (!ready?.waits.length) return null
  const waits = ready.waits
  return (
    <span className="ready-line">
      {t.short}
      {waits.length > 4 ? <b>{t.any(waits.length)}</b> : waits.map((w) => (
        <span key={w.kind} className={`${best(w) >= ready.min_points ? 'ok' : 'no'}${w.left ? '' : ' gone'}`}>
          <Tile kind={w.kind} width={13} joker={jokerKinds.includes(w.kind)} />
          {ready.min_points > 0 && <b>{best(w)}/{ready.min_points}</b>}
        </span>
      ))}
    </span>
  )
}

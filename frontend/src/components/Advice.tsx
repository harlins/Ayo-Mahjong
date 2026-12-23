import { useStore } from '../store'
import { DICTS } from '../i18n'
import { Tile } from './Tile'
import { isBeginner } from './Lobby'
import { tileKind } from '../tiles'

/** "Saran" at the Beginner table, while you have something to decide: what a strong player would do, and why. */
export function HintButton() {
  const t = DICTS[useStore((s) => s.lang)].advice
  const beginner = useStore((s) => isBeginner(s.rules as { ruleset?: string; min_points?: number } | null))
  const deciding = useStore((s) => !!s.state?.view.awaiting.includes(0) && s.state.view.actions.length > 0)
  const on = useStore((s) => !!s.advice)
  const ask = useStore((s) => s.askAdvice)
  if (!beginner) return null
  return (
    <button type="button" className={`left-toggle hint-btn${on ? ' on' : ''}`} disabled={!deciding} aria-pressed={on} onClick={ask} title={t.tip}>
      {t.button}
    </button>
  )
}

export function AdviceBox() {
  const dict = DICTS[useStore((s) => s.lang)]
  const t = dict.advice
  const a = useStore((s) => s.advice)
  const ask = useStore((s) => s.askAdvice)
  if (!a) return null
  const what = a.type === 'discard' ? t.discard : a.type === 'pass' ? t.pass : a.type === 'win' ? t.win : a.type === 'chi' ? dict.chi : a.type === 'pong' ? dict.pong : dict.kong
  const kind = a.tile !== undefined ? tileKind(a.tile) : a.kind
  return (
    <div className="advice" role="status" onClick={ask}>
      <div className="advice-what">
        <b>{what}</b>
        {kind !== undefined && <Tile kind={kind} width={26} />}
      </div>
      <div>
        {t.why[a.reason]}
        {a.waits.length > 0 ? (
          <span className="advice-waits">
            {t.waits} {a.waits.slice(0, 5).map((k) => <Tile key={k} kind={k} width={18} />)}
          </span>
        ) : (a.type === 'discard' || a.reason === 'claim') && ` ${t.after(a.away, a.useful)}`}
      </div>
    </div>
  )
}

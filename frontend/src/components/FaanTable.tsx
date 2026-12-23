import { useStore } from '../store'
import { DICTS } from '../i18n'
import { hkBasePoints } from '../engine/scoring_hk'

const NEAR = 3 // on a phone: this many columns on each side of the result

/** Hong Kong: how the faan of a hand become points, with the row of the faan table around the result. */
export function FaanTable({ faan, raw, cap, spicy }: { faan: number; raw: number; cap: number; spicy: string }) {
  const t = DICTS[useStore((s) => s.lang)].spicy
  const cols = Array.from({ length: cap + 1 }, (_, f) => f)
  const lo = Math.max(0, Math.min(faan - NEAR, cap - 2 * NEAR))
  const cls = (f: number) => `${f === faan ? 'on' : ''}${f < lo || f > lo + 2 * NEAR ? ' far' : ''}`
  const between = spicy === 'half' && faan > 4 && faan % 2 === 1
  const below = hkBasePoints(faan - 1, spicy)
  return (
    <div className="faan-table">
      <table>
        <tbody>
          <tr><th>{t.faan}</th>{cols.map((f) => <td key={f} className={cls(f)}>{f}</td>)}</tr>
          <tr><th>{t.points}</th>{cols.map((f) => <td key={f} className={cls(f)}>{hkBasePoints(f, spicy)}</td>)}</tr>
        </tbody>
      </table>
      <p>
        {raw > cap && <b>{t.capped(raw, cap)} </b>}
        {spicy === 'half' ? t.half : t.full}
        {between && ` ${t.middle(faan, below, 2 * below, hkBasePoints(faan, spicy))}`}
      </p>
    </div>
  )
}

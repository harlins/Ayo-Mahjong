import { useEffect } from 'react'
import { useStore } from './store'
import { DICTS } from './i18n'
import { Table } from './components/Table'
import { SidePanel } from './components/SidePanel'
import { ScoreScreen } from './components/ScoreScreen'
import { Lobby } from './components/Lobby'
import { isBeginner } from './components/Lobby'
import { GuideButton } from './components/Guide'
import { AutoUpdate, OfflineLock } from './components/Install'

export default function App() {
  const lang = useStore((s) => s.lang)
  const loadConfig = useStore((s) => s.loadConfig)
  const resume = useStore((s) => s.resume)
  const showLobby = useStore((s) => s.showLobby)
  const setShowLobby = useStore((s) => s.setShowLobby)
  const state = useStore((s) => s.state)
  const gameId = useStore((s) => s.gameId)
  const connected = useStore((s) => s.connected)
  const error = useStore((s) => s.error)
  const t = DICTS[lang]
  useEffect(() => {
    loadConfig().catch(() => undefined)
    void resume()
  }, [loadConfig, resume])
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  return (
    <div className="app">
      <header className="top-banner">
        <div className="brand">
          <span className="brand-tile">M</span>
          <div className="brand-text">
            <h1>{t.title}</h1>
            <TableTag />
          </div>
        </div>
        <div className="top-actions">
          <GuideButton short />
          <button className="btn ghost-dark" onClick={() => setShowLobby(true)}>
            ＋ {t.newGame}
          </button>
        </div>
      </header>
      <main className="main">
        <div className="table-col">
          <Table />
          {gameId && !state && <div className="center-note">{t.connecting}</div>}
          {gameId && state && !connected && <div className="center-note">{t.connecting}</div>}
          {/* a fresh score screen for every hand: the award / detail / peek state must not carry into the next */}
          <ScoreScreen key={`${gameId}:${state?.hand_end?.game_no ?? "-"}`} />
          {error && <div className="toast">{error}</div>}
        </div>
        <SidePanel />
      </main>
      {showLobby && <Lobby />}
      <AutoUpdate />
      <OfflineLock />
    </div>
  )
}

/** Which table is being played: the short name under the title on a phone, a chip with the main settings
 *  beside it where the banner has room (tablet / desktop) */
function TableTag() {
  const lang = useStore((s) => s.lang)
  const rules = useStore((s) => s.rules) as {
    ruleset?: string; use_jokers?: boolean; min_points?: number; point_cap?: number | null; match_mode?: string; rate?: number
  } | null
  if (!rules?.ruleset) return null
  const t = DICTS[lang]
  const beginner = isBeginner(rules)
  const name = beginner ? t.tableShort.beginner : t.tableShort[rules.ruleset] ?? rules.ruleset
  const unit = rules.ruleset === 'hk' ? 'faan' : t.points.toLowerCase()
  const details = [
    !beginner && rules.min_points ? t.tableMin(rules.min_points, unit) : null,
    beginner && rules.use_jokers ? 'Joker' : null,
    rules.point_cap ? t.tableCap(rules.point_cap) : null,
    rules.match_mode === 'tournament' ? t.tableTournament : rules.rate ? t.tableCoins(rules.rate) : null,
  ].filter(Boolean)
  return (
    <span className="table-tag" title={`${t.ruleset}: ${beginner ? t.rulesets.beginner : t.rulesets[rules.ruleset] ?? name}`}>
      <b>{name}</b>
      {details.map((d) => <span key={d} className="table-tag-detail">{d}</span>)}
    </span>
  )
}

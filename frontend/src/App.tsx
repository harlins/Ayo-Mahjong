import { useEffect } from 'react'
import { useStore } from './store'
import { DICTS } from './i18n'
import { Table } from './components/Table'
import { SidePanel } from './components/SidePanel'
import { ScoreScreen } from './components/ScoreScreen'
import { Lobby } from './components/Lobby'

export default function App() {
  const lang = useStore((s) => s.lang)
  const setLang = useStore((s) => s.setLang)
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
          <h1>{t.title}</h1>
        </div>
        <div className="top-actions">
          <button className="btn ghost-dark" onClick={() => setLang(lang === 'id' ? 'en' : 'id')}>
            🌐 {t.language}
          </button>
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
    </div>
  )
}

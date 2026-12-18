import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { DICTS } from '../i18n'
import { markAsked, promptInstall, useInstall, useUpdateReady, wasAsked } from '../install'
import { LIMIT, retryServer, useOfflineGames } from '../online-guard'

/** Asks once, on the first visit, whether to install the game as an app (dismissed for good either way; the
 * lobby keeps an install button). */
export function InstallOffer() {
  const mode = useInstall()
  const t = DICTS[useStore((s) => s.lang)].install
  const [open, setOpen] = useState(() => !wasAsked())
  const [ios, setIos] = useState(false)
  if (!open || !mode) return null
  const close = () => {
    markAsked()
    setOpen(false)
  }
  if (ios) return <IosSteps onClose={close} />
  return (
    <div className="install-offer" role="dialog">
      <img src={import.meta.env.BASE_URL + 'icon-192.png'} alt="" />
      <div className="install-text">
        <b>{t.title}</b>
        <span>{t.body}</span>
      </div>
      <div className="install-buttons">
        <button className="btn" onClick={close}>{t.later}</button>
        <button
          className="btn primary"
          onClick={async () => {
            if (mode === 'ios') return setIos(true)
            await promptInstall()
            close()
          }}
        >
          {t.button}
        </button>
      </div>
    </div>
  )
}

/** The install button in the New game screen (shown while the game can still be installed). */
export function InstallButton() {
  const mode = useInstall()
  const t = DICTS[useStore((s) => s.lang)].install
  const [ios, setIos] = useState(false)
  if (!mode) return null
  return (
    <>
      <button
        className="btn install-btn"
        title={t.title}
        onClick={() => {
          markAsked()
          if (mode === 'ios') setIos(true)
          else void promptInstall()
        }}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M12 3v11m0 0-4-4m4 4 4-4M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {t.short}
      </button>
      {ios && <IosSteps onClose={() => setIos(false)} />}
    </>
  )
}

function IosSteps({ onClose }: { onClose: () => void }) {
  const t = DICTS[useStore((s) => s.lang)].install
  return (
    <div className="modal-backdrop install-backdrop" onClick={onClose}>
      <div className="modal small" onClick={(e) => e.stopPropagation()}>
        <img src={import.meta.env.BASE_URL + 'icon-192.png'} alt="" width={64} height={64} style={{ borderRadius: 14 }} />
        <h2>{t.iosTitle}</h2>
        <ol className="install-steps">
          {t.iosSteps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <button className="btn primary" onClick={onClose}>{t.ok}</button>
      </div>
    </div>
  )
}

/** A new version was downloaded in the background: switch to it by itself, but only at a safe moment (a score
 * screen, no game running; or while the app is hidden, see install.ts), never mid-hand and never while the New
 * game screen is open: the reload would close it under the player's finger. Started from there, the new game
 * runs on the old version until its first hand ends. */
export function AutoUpdate() {
  const ready = useUpdateReady()
  const safe = useStore((s) => !s.showLobby && (!s.gameId || !!s.state?.hand_end))
  useEffect(() => {
    if (ready && safe) location.reload()
  }, [ready, safe])
  return null
}

/** After LIMIT games in a row without reaching the server the game is locked until it gets through again. */
export function OfflineLock() {
  const used = useOfflineGames()
  const t = DICTS[useStore((s) => s.lang)].offline
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const locked = used >= LIMIT
  const retry = async () => {
    setBusy(true)
    setFailed(!(await retryServer()))
    setBusy(false)
  }
  // try by itself when the device comes back online, and every 30 s
  useEffect(() => {
    if (!locked) return
    const on = () => void retryServer()
    window.addEventListener('online', on)
    const id = setInterval(on, 30000)
    return () => {
      window.removeEventListener('online', on)
      clearInterval(id)
    }
  }, [locked])
  if (!locked) return null
  return (
    <div className="modal-backdrop offline-lock">
      <div className="modal small">
        <img src={import.meta.env.BASE_URL + 'icon-192.png'} alt="" width={64} height={64} style={{ borderRadius: 14 }} />
        <h2>{t.title}</h2>
        <p>{t.body(used)}</p>
        {failed && !busy && <p className="lobby-warn">{t.failed}</p>}
        <button className="btn primary" disabled={busy} onClick={retry}>{busy ? t.checking : t.retry}</button>
      </div>
    </div>
  )
}

/** In the New game screen: how many offline games are used so far. */
export function OfflineWarn() {
  const used = useOfflineGames()
  const t = DICTS[useStore((s) => s.lang)].offline
  if (!used || used >= LIMIT) return null
  return <p className="lobby-warn">{t.warn(used, LIMIT)}</p>
}

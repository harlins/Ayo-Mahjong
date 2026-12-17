import { useSyncExternalStore } from 'react'

/** Chrome / Edge / Samsung Internet hand us this event when the page can be installed; we keep it and show our
 * own offer instead of the browser's mini bar. Safari has no such event: on iPhone / iPad we explain the
 * Share → Add to Home Screen steps instead. */
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

let deferred: InstallEvent | null = null
let installed = false
const listeners = new Set<() => void>()
const notify = () => {
  snapshot = current()
  listeners.forEach((f) => f())
}

export const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true)

export const isIOS = () =>
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as InstallEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    deferred = null
    notify()
  })
  // offline start and installability need a service worker (sw.js sits next to index.html in both builds)
  if ('serviceWorker' in navigator && window.isSecureContext) {
    const register = () => navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => undefined)
    if (document.readyState === 'complete') void register()
    else window.addEventListener('load', () => void register())
  }
}

export type InstallMode = 'prompt' | 'ios' | null

/** 'prompt': the browser can install it now; 'ios': show the Add to Home Screen steps; null: already installed
 * or not possible in this browser. */
/** Inside another page's frame (an embed): installing would install that page, not the game. */
export const framed = () => {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
}

function current(): InstallMode {
  if (installed || isStandalone() || framed()) return null
  if (deferred) return 'prompt'
  return isIOS() ? 'ios' : null
}

let snapshot: InstallMode = null
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}

snapshot = current()

export const useInstall = () => useSyncExternalStore(subscribe, () => snapshot)

/** Show the browser's install dialog; true when the player accepted. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false
  const e = deferred
  deferred = null
  await e.prompt()
  const { outcome } = await e.userChoice
  notify()
  return outcome === 'accepted'
}

const ASKED = 'jmi.installAsked'
export const wasAsked = () => localStorage.getItem(ASKED) === '1'
export const markAsked = () => localStorage.setItem(ASKED, '1')

// ---------------------------------------------------------------- background updates (see public/sw.js)
let updateReady = false
const updateListeners = new Set<() => void>()
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (e) => {
    if ((e.data as { type?: string } | null)?.type === 'update-ready') {
      updateReady = true
      updateListeners.forEach((f) => f())
    }
  })
  // back in the foreground (an installed app is often resumed, not reopened): look for a new build again
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') navigator.serviceWorker.controller?.postMessage({ type: 'check-update' })
    // nobody is looking: the safest moment of all to switch to the new version (the game resumes from storage)
    else if (updateReady) location.reload()
  })
}

/** True once a new version is downloaded and waiting: a reload shows it (App reloads at a safe moment). */
export const useUpdateReady = () =>
  useSyncExternalStore(
    (f) => {
      updateListeners.add(f)
      return () => updateListeners.delete(f)
    },
    () => updateReady,
  )

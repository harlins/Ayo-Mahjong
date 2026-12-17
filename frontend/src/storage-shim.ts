// Some embedding frames (sandboxed iframes, private modes) block localStorage: reading it throws. The game then
// keeps its settings and running game in memory for the visit instead of failing to start. Imported first in
// main.tsx, before any module reads storage.
try {
  const k = '__jmi_probe'
  window.localStorage.setItem(k, '1')
  window.localStorage.removeItem(k)
} catch {
  const mem = new Map<string, string>()
  const store: Storage = {
    get length() {
      return mem.size
    },
    clear: () => mem.clear(),
    getItem: (k) => mem.get(k) ?? null,
    key: (i) => [...mem.keys()][i] ?? null,
    removeItem: (k) => void mem.delete(k),
    setItem: (k, v) => void mem.set(k, String(v)),
  }
  try {
    Object.defineProperty(window, 'localStorage', { configurable: true, value: store })
  } catch {
    // nothing more we can do
  }
}
export {}

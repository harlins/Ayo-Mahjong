/** A random id for this browser (its storage), for the usage statistics and the archived server wallets. */
export function deviceId(): string {
  let id = localStorage.getItem('jmi.device')
  if (!id) {
    // the browser's own random UUID; it only exists on https/localhost, so plain http (LAN) builds one from
    // getRandomValues instead
    if (typeof crypto.randomUUID === 'function') {
      id = crypto.randomUUID()
      localStorage.setItem('jmi.device', id)
      return id
    }
    const b = crypto.getRandomValues(new Uint8Array(16))
    b[6] = (b[6] & 0x0f) | 0x40
    b[8] = (b[8] & 0x3f) | 0x80
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
    id = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
    localStorage.setItem('jmi.device', id)
  }
  return id
}

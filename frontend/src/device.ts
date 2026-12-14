/** A random id for this browser, used to keep the gambling wallet per device. */
export function deviceId(): string {
  let id = localStorage.getItem('jmi.device')
  if (!id) {
    // crypto.randomUUID only exists on https/localhost; getRandomValues works on plain http (LAN) too
    const b = crypto.getRandomValues(new Uint8Array(16))
    b[6] = (b[6] & 0x0f) | 0x40
    b[8] = (b[8] & 0x3f) | 0x80
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
    id = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
    localStorage.setItem('jmi.device', id)
  }
  return id
}

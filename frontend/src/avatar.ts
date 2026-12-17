// Player faces: flat SVG portraits drawn here (no outside service, so they work offline and in the standalone
// build). The seat colour behind them comes from the avatar frame. You (seat 0) always get your own face; the
// three starting bots have fixed faces; any other name (a replacement bot) gets a face built from a hash of the
// name, so the same name always looks the same.

const EYE = '#1f130c'
const SKINS = ['#f1c7a1', '#d9a47a', '#c98a5e', '#a86b45', '#9a6040', '#8a5434', '#6e4128']
const HAIRS = ['#141414', '#1c120b', '#2b1a10', '#3a1d14', '#5a3a22', '#7a4a1f']
const SHIRTS = ['#f8fafc', '#fde68a', '#dc2626', '#2563eb', '#16a34a', '#f472b6', '#0f766e', '#facc15']

interface Face {
  skin: string
  hair: string
  shirt: string
  /** shapes drawn behind the head (long hair) */
  back?: string
  /** shapes drawn over the head (hair, hats) */
  top: string
  ears?: boolean
  eyesY?: number
  mouth?: string
  cheeks?: boolean
}

const SMILE = 'M43 56 Q50 62 57 56'

const HAIR_SHORT = (c: string) => `<path d="M29 44 Q28 22 50 22 Q72 22 71 44 Q66 32 50 32 Q36 32 29 44 Z" fill="${c}"/>`
const HAIR_LONG_BACK = (c: string) => `<path d="M27 46 Q27 20 50 20 Q73 20 73 46 L74 74 Q62 80 50 80 Q38 80 26 74 Z" fill="${c}"/>`
const HAIR_FRINGE = (c: string) => `<path d="M29 42 Q32 24 50 25 Q68 24 71 42 Q62 32 52 31 Q40 31 29 42 Z" fill="${c}"/>`
const HAIR_LOW = (c: string) => `<path d="M29 44 Q28 26 50 26 Q72 26 71 44 Q66 35 50 35 Q36 35 29 44 Z" fill="${c}"/>`
const HAIR_MID = (c: string) => `<path d="M29 44 Q28 24 50 24 Q72 24 71 44 Q66 34 50 34 Q36 34 29 44 Z" fill="${c}"/>`
const HAT = (crown: string, brim: string) =>
  `<path d="M35 31 Q36 15 50 15 Q64 15 65 31 Z" fill="${crown}"/><ellipse cx="50" cy="31" rx="29" ry="5.5" fill="${brim}"/>`
const UDENG =
  '<path d="M28 38 Q50 27 72 38 L71 44 Q50 34 29 44 Z" fill="#f5f0e1"/>' +
  '<path d="M29 41 Q50 31 71 41" stroke="#c8202b" stroke-width="1.6" fill="none"/>' +
  '<path d="M45 31 L50 18 L55 31 Z" fill="#f5f0e1"/>'
const PECI = (c: string) => `<path d="M31 36 L33 22 Q50 18 67 22 L69 36 Q50 31 31 36 Z" fill="${c}"/>`
const CLIP = (c: string) => `<circle cx="66" cy="31" r="3.4" fill="${c}"/>`

const PRESETS: Record<string, Face> = {
  you: { skin: '#a86b45', hair: '#2b1a10', shirt: '#f8fafc', top: HAIR_SHORT('#2b1a10'), ears: true },
  Sari: {
    skin: '#c98a5e', hair: '#3a1d14', shirt: '#fde68a', back: HAIR_LONG_BACK('#3a1d14'),
    top: HAIR_FRINGE('#3a1d14') + CLIP('#fbbf24'), cheeks: true,
  },
  Budi: {
    skin: '#8a5434', hair: '#1c120b', shirt: '#dc2626', top: HAIR_LOW('#1c120b') + HAT('#f2c230', '#e0ac12'), ears: true,
    mouth: '<path d="M42 57 Q50 64 58 57 Z" fill="#fff" stroke="' + EYE + '" stroke-width="2" stroke-linejoin="round"/>',
  },
  Wayan: {
    skin: '#9a6040', hair: '#141414', shirt: '#f8fafc', top: HAIR_MID('#141414') + UDENG, ears: true, eyesY: 50,
    mouth: `<path d="M43 57 Q50 63 57 57" stroke="${EYE}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`,
  },
}

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** A face for any name: hair style, hat, skin, hair and shirt colour all come from the name's hash. */
function generated(name: string): Face {
  let h = hash(name)
  const pick = <T,>(xs: T[]): T => {
    const x = xs[h % xs.length]
    h = Math.floor(h / xs.length) ^ (h << 7 >>> 0)
    h >>>= 0
    return x
  }
  const skin = pick(SKINS)
  const hair = pick(HAIRS)
  const shirt = pick(SHIRTS)
  const style = pick([0, 1, 2, 3, 4, 5])
  const accent = pick(['#fbbf24', '#f472b6', '#38bdf8', '#a3e635'])
  switch (style) {
    case 0:
      return { skin, hair, shirt, top: HAIR_SHORT(hair), ears: true }
    case 1:
      return { skin, hair, shirt, back: HAIR_LONG_BACK(hair), top: HAIR_FRINGE(hair) + CLIP(accent), cheeks: true }
    case 2:
      return { skin, hair, shirt, top: HAIR_LOW(hair) + HAT(accent, '#00000033'), ears: true }
    case 3:
      return { skin, hair, shirt, top: HAIR_MID(hair) + UDENG, ears: true, eyesY: 50 }
    case 4:
      return { skin, hair, shirt, top: HAIR_MID(hair) + PECI('#1f1f1f'), ears: true }
    default:
      return { skin, hair, shirt, back: HAIR_LONG_BACK(hair), top: HAIR_FRINGE(hair), cheeks: true }
  }
}

function svg(f: Face): string {
  const ey = f.eyesY ?? 48
  const mouth = f.mouth ?? `<path d="${SMILE}" stroke="${EYE}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    (f.back ?? '') +
    `<path d="M26 88 Q28 70 50 70 Q72 70 74 88 Q62 96 50 96 Q38 96 26 88 Z" fill="${f.shirt}"/>` +
    `<rect x="44" y="62" width="12" height="10" rx="3" fill="${f.skin}"/>` +
    (f.ears ? `<circle cx="29" cy="49" r="4" fill="${f.skin}"/><circle cx="71" cy="49" r="4" fill="${f.skin}"/>` : '') +
    `<circle cx="50" cy="46" r="21" fill="${f.skin}"/>` +
    `<circle cx="42" cy="${ey}" r="2.6" fill="${EYE}"/><circle cx="58" cy="${ey}" r="2.6" fill="${EYE}"/>` +
    (f.cheeks ? '<circle cx="37" cy="55" r="3" fill="#f28b82" opacity=".55"/><circle cx="63" cy="55" r="3" fill="#f28b82" opacity=".55"/>' : '') +
    mouth +
    f.top +
    '</svg>'
  )
}

const cache = new Map<string, string>()

/** Image URL (an inline SVG data URI) for a player's face. Seat 0 is always you. */
export function avatarUrl(name: string, seat?: number): string {
  const key = seat === 0 ? 'you' : name || 'player'
  let url = cache.get(key)
  if (!url) {
    const face = PRESETS[key] ?? generated(key)
    url = `data:image/svg+xml;utf8,${encodeURIComponent(svg(face))}`
    cache.set(key, url)
  }
  return url
}

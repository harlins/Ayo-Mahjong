// Original SVG tile faces. Every tile carries an Arabic index in the corner so players who do not
// read Chinese can play: characters, dots, bamboo (1-9), winds (E/S/W/N), dragons (R/G/Wh) and
// flowers (big red or black 1-4).
import { memo } from 'react'
import { JOKER_KIND, tileKind } from '../tiles'

const CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九']
const RED_FLOWER_ZH = ['春', '夏', '秋', '冬']
const BLACK_FLOWER_ZH = ['梅', '蘭', '菊', '竹']
const CJK = "'Noto Serif CJK SC','Noto Serif SC','Source Han Serif SC','SimSun','Songti SC',serif"

const RED = '#c8202b'
const GREEN = '#167a3a'
const BLUE = '#1d4f91'
const INK = '#1c1c1c'

// pip positions in a 60x80 box
const PIPS: Record<number, [number, number][]> = {
  1: [[30, 44]],
  2: [[30, 26], [30, 60]],
  3: [[17, 22], [30, 43], [43, 64]],
  4: [[19, 27], [41, 27], [19, 59], [41, 59]],
  5: [[18, 24], [42, 24], [30, 43], [18, 62], [42, 62]],
  6: [[19, 22], [41, 22], [19, 43], [41, 43], [19, 64], [41, 64]],
  7: [[15, 18], [30, 25], [45, 32], [19, 50], [41, 50], [19, 66], [41, 66]],
  8: [[19, 17], [41, 17], [19, 33], [41, 33], [19, 49], [41, 49], [19, 65], [41, 65]],
  9: [[15, 20], [30, 20], [45, 20], [15, 43], [30, 43], [45, 43], [15, 66], [30, 66], [45, 66]],
}

function pipColor(n: number, i: number, suit: 'P' | 'S'): string {
  if (suit === 'S') {
    if (n === 1) return GREEN
    if (n === 5 || n === 7 || n === 9) return i === 4 || (n === 7 && i === 1) ? RED : i % 3 === 1 && n === 9 ? RED : GREEN
    return GREEN
  }
  if (n === 1) return RED
  const row = Math.floor(i / (n >= 6 ? (n === 9 ? 3 : 2) : 2))
  return [BLUE, GREEN, RED, BLUE][row % 4]
}

function Dots({ n }: { n: number }) {
  const r = n === 1 ? 15 : n <= 4 ? 9 : n <= 6 ? 8 : 7
  return (
    <g>
      {PIPS[n].map(([x, y], i) => {
        const c = pipColor(n, i, 'P')
        return (
          <g key={i}>
            <circle cx={x} cy={y} r={r} fill="none" stroke={c} strokeWidth={n === 1 ? 3 : 2.2} />
            <circle cx={x} cy={y} r={r * 0.55} fill="none" stroke={c} strokeWidth={1.6} />
            <circle cx={x} cy={y} r={r * 0.18} fill={c} />
          </g>
        )
      })}
    </g>
  )
}

function Bamboo({ n }: { n: number }) {
  if (n === 1) {
    return (
      <g>
        <rect x={24} y={14} width={12} height={58} rx={6} fill={GREEN} />
        <rect x={24} y={34} width={12} height={4} fill="#0d4f24" />
        <rect x={24} y={50} width={12} height={4} fill="#0d4f24" />
        <circle cx={30} cy={20} r={5} fill={RED} />
      </g>
    )
  }
  const h = n <= 4 ? 22 : n <= 6 ? 16 : 13
  return (
    <g>
      {PIPS[n].map(([x, y], i) => {
        const c = pipColor(n, i, 'S')
        return (
          <g key={i}>
            <rect x={x - 3.4} y={y - h / 2} width={6.8} height={h} rx={3.2} fill={c} />
            <rect x={x - 3.4} y={y - 0.9} width={6.8} height={1.8} fill="#ffffff" opacity={0.7} />
          </g>
        )
      })}
    </g>
  )
}

function FlowerGlyph({ color }: { color: string }) {
  return (
    <g transform="translate(30 50)">
      {[0, 72, 144, 216, 288].map((a) => (
        <ellipse key={a} cx={0} cy={-8} rx={5} ry={8} fill={color} opacity={0.85} transform={`rotate(${a})`} />
      ))}
      <circle r={3.5} fill="#f2c230" />
    </g>
  )
}

function Corner({ text, color }: { text: string; color: string }) {
  return (
    <text x={53} y={15} fontSize={12} fontWeight={700} textAnchor="end" fill={color} fontFamily="Arial, sans-serif">
      {text}
    </text>
  )
}

function Face({ kind }: { kind: number }) {
  if (kind < 9) {
    const n = kind + 1
    return (
      <g>
        <text x={30} y={38} fontSize={26} textAnchor="middle" fill={INK} fontFamily={CJK} fontWeight={700}>
          {CN_NUM[n - 1]}
        </text>
        <text x={30} y={70} fontSize={28} textAnchor="middle" fill={RED} fontFamily={CJK} fontWeight={700}>
          萬
        </text>
        <Corner text={String(n)} color={RED} />
      </g>
    )
  }
  if (kind < 18) {
    const n = kind - 8
    return (
      <g>
        <Dots n={n} />
        <Corner text={String(n)} color={RED} />
      </g>
    )
  }
  if (kind < 27) {
    const n = kind - 17
    return (
      <g>
        <Bamboo n={n} />
        <Corner text={String(n)} color={RED} />
      </g>
    )
  }
  if (kind < 31) {
    const w = kind - 27
    return (
      <g>
        <text x={30} y={60} fontSize={38} textAnchor="middle" fill={INK} fontFamily={CJK} fontWeight={700}>
          {['東', '南', '西', '北'][w]}
        </text>
        <Corner text={'ESWN'[w]} color={BLUE} />
      </g>
    )
  }
  if (kind === 31)
    return (
      <g>
        <text x={30} y={60} fontSize={40} textAnchor="middle" fill={RED} fontFamily={CJK} fontWeight={700}>
          中
        </text>
        <Corner text="R" color={RED} />
      </g>
    )
  if (kind === 32)
    return (
      <g>
        <text x={30} y={60} fontSize={38} textAnchor="middle" fill={GREEN} fontFamily={CJK} fontWeight={700}>
          發
        </text>
        <Corner text="G" color={GREEN} />
      </g>
    )
  if (kind === 33)
    return (
      <g>
        <rect x={13} y={20} width={34} height={46} rx={3} fill="none" stroke={BLUE} strokeWidth={4} />
        <rect x={19} y={26} width={22} height={34} rx={2} fill="none" stroke={BLUE} strokeWidth={1.5} />
        <Corner text="Wh" color={BLUE} />
      </g>
    )
  if (kind === JOKER_KIND)
    return (
      <g>
        <path d="M30 17 L35.3 32.7 L51.9 32.9 L38.6 42.8 L43.5 58.6 L30 49 L16.5 58.6 L21.4 42.8 L8.1 32.9 L24.7 32.7 Z" fill="#f2b705" stroke="#a87700" strokeWidth={1.8} strokeLinejoin="round" />
        <text x={30} y={73} fontSize={13} fontWeight={900} textAnchor="middle" fill="#7a2db0" fontFamily="Arial, sans-serif" letterSpacing={0.4}>
          JOKER
        </text>
      </g>
    )
  const red = kind < 38
  const n = ((kind - 34) % 4) + 1
  const color = red ? RED : INK
  return (
    <g>
      <FlowerGlyph color={red ? '#d9475a' : '#3b3b3b'} />
      <text x={10} y={30} fontSize={26} fontWeight={800} fill={color} fontFamily="Arial, sans-serif">
        {n}
      </text>
      <text x={30} y={76} fontSize={13} textAnchor="middle" fill={color} fontFamily={CJK}>
        {(red ? RED_FLOWER_ZH : BLACK_FLOWER_ZH)[n - 1]}
      </text>
      <Corner text={String(n)} color={color} />
    </g>
  )
}

export interface TileProps {
  id?: number // tile id; -1 or undefined with back=true shows the back
  kind?: number
  width?: number
  back?: boolean
  joker?: boolean
  locked?: boolean
  selected?: boolean
  highlight?: boolean
  match?: boolean
  /** the most recent discard: light blue face (yellow `match` wins) */
  latest?: boolean
  dim?: boolean
  onClick?: () => void
  title?: string
  className?: string
}

export const Tile = memo(function Tile({
  id, kind, width = 40, back, joker, locked, selected, highlight, match, latest, dim, onClick, title, className,
}: TileProps) {
  const k = kind ?? (id !== undefined && id >= 0 ? tileKind(id) : -1)
  const showBack = back || k < 0
  const h = (width * 80) / 60
  return (
    <div
      className={`tile${selected ? ' selected' : ''}${joker ? ' joker' : ''}${highlight ? ' highlight' : ''}${match ? ' match' : ''}${latest ? ' latest' : ''}${dim ? ' dim' : ''}${onClick ? ' clickable' : ''}${className ? ' ' + className : ''}`}
      style={{ width, height: h + width * 0.1 }}
      onClick={onClick}
      title={title}
      role={onClick ? 'button' : undefined}
      data-tile={id}
      data-kind={k}
    >
      <svg viewBox="0 0 60 86" width={width} height={h + width * 0.1}>
        {showBack ? (
          <>
            <rect x={1} y={7} width={58} height={78} rx={7} fill="#0f6a2c" />
            <rect x={1} y={1} width={58} height={78} rx={7} fill="#25a84a" stroke="#14803a" strokeWidth={1.5} />
            <rect x={6} y={6} width={48} height={68} rx={5} fill="none" stroke="#5fd17f" strokeWidth={1} opacity={0.6} />
          </>
        ) : (
          <>
            <rect x={1} y={7} width={58} height={78} rx={7} fill="#1f9a45" />
            <rect x={1} y={1} width={58} height={78} rx={7} fill={match ? '#ffe14d' : latest ? '#a9d8ff' : '#fbf7ea'} stroke={match ? '#e0a800' : latest ? '#1c6fd1' : '#d8d0b8'} strokeWidth={latest && !match ? 2.4 : 1.2} />
            <Face kind={k} />
            {joker && (
              <g>
                <rect x={3} y={3} width={17} height={14} rx={4} fill="#f2b705" stroke="#a87700" strokeWidth={1} />
                <text x={11.5} y={14} fontSize={11} fontWeight={900} textAnchor="middle" fill="#5a3b00" fontFamily="Arial, sans-serif">
                  J
                </text>
              </g>
            )}
            {/* the Joker tile keeps its name readable; tapping it says why it stays */}
            {locked && k !== JOKER_KIND && (
              <g transform="translate(46 64)">
                <rect x={-7} y={-3} width={14} height={11} rx={2} fill="#555" />
                <path d="M-4 -3 v-3 a4 4 0 0 1 8 0 v3" stroke="#555" strokeWidth={2} fill="none" />
              </g>
            )}
          </>
        )}
      </svg>
    </div>
  )
})

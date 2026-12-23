/** Tile kinds and the 144-tile set; a port of backend/app/engine/tiles.py.
 *
 * Kinds 0..41: 0-8 Characters, 9-17 Dots, 18-26 Bamboo, 27-30 winds E S W N, 31-33 dragons R G W,
 * 34-37 red flowers, 38-41 black flowers. Tile ids 0..143: kinds 0..33 have 4 copies (kind*4 ..),
 * flowers one each (ids 136..143).
 */

export const NUM_KINDS = 43
export const NUM_PLAY_KINDS = 34
export const NUM_TILES = 144
/** The Beginner table's own Joker tiles (ids 144..147); every other table makes an ordinary tile the Joker. */
export const JOKER_KIND = 42
export const RED_DRAGON = 31
export const GREEN_DRAGON = 32
export const WHITE_DRAGON = 33
export const RED_FLOWER_BASE = 34
export const BLACK_FLOWER_BASE = 38

const SUITS = ['M', 'P', 'S']
const WINDS = ['E', 'S', 'W', 'N']
const DRAGONS = ['RD', 'GD', 'WD']

export function kindCode(k: number): string {
  if (k < 27) return `${(k % 9) + 1}${SUITS[Math.floor(k / 9)]}`
  if (k < 31) return WINDS[k - 27]
  if (k < 34) return DRAGONS[k - 31]
  if (k < 38) return `RF${k - 33}`
  if (k === JOKER_KIND) return 'JK'
  return `BF${k - 37}`
}

export const CODE_TO_KIND: Record<string, number> = Object.fromEntries(
  Array.from({ length: NUM_KINDS }, (_, k) => [kindCode(k), k]),
)

export const tileKind = (id: number): number => (id < 136 ? Math.floor(id / 4) : id < NUM_TILES ? 34 + (id - 136) : JOKER_KIND)
export const suitOf = (k: number): number => (k < 27 ? Math.floor(k / 9) : -1)
export const isWind = (k: number): boolean => k >= 27 && k <= 30
export const isDragon = (k: number): boolean => k >= 31 && k <= 33
export const isHonor = (k: number): boolean => k >= 27 && k <= 33
export const isFlower = (k: number): boolean => k >= 34 && k < JOKER_KIND
export const isRedFlower = (k: number): boolean => k >= 34 && k <= 37
export const isBlackFlower = (k: number): boolean => k >= 38 && k <= 41
export const flowerNumber = (k: number): number => ((k - 34) % 4) + 1

export function kindName(k: number): string {
  if (k < 27) return `${(k % 9) + 1} ${['Characters', 'Dots', 'Bamboo'][Math.floor(k / 9)]}`
  if (k < 34) return ['East Wind', 'South Wind', 'West Wind', 'North Wind', 'Red Dragon', 'Green Dragon', 'White Dragon'][k - 27]
  if (k === JOKER_KIND) return 'Joker'
  return `${isRedFlower(k) ? 'Red' : 'Black'} Flower ${flowerNumber(k)}`
}

/** Python-style modulo (always non-negative for a positive divisor). */
export const mod = (a: number, n: number): number => ((a % n) + n) % n

/** Small seedable PRNG (mulberry32): the same seed gives the same game. */
export class Rng {
  private s: number
  constructor(seed?: number | null) {
    this.s = seed == null ? (Math.random() * 2 ** 32) >>> 0 : seed >>> 0
  }
  random(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  uniform(lo: number, hi: number): number {
    return lo + (hi - lo) * this.random()
  }
  int(lo: number, hi: number): number {
    return lo + Math.floor(this.random() * (hi - lo + 1))
  }
  choice<T>(xs: T[]): T {
    return xs[Math.floor(this.random() * xs.length)]
  }
  shuffle<T>(xs: T[]): void {
    for (let i = xs.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1))
      ;[xs[i], xs[j]] = [xs[j], xs[i]]
    }
  }
}

export function countOf<T>(xs: T[], x: T): number {
  let n = 0
  for (const y of xs) if (y === x) n++
  return n
}

export const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0)

/** Index of the first largest value (Python's max(range(n), key=...)). */
export function argmax(xs: number[]): number {
  let best = 0
  for (let i = 1; i < xs.length; i++) if (xs[i] > xs[best]) best = i
  return best
}

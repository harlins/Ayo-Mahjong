/** The wall and the Joker rule; a port of backend/app/engine/wall.py and joker.py.
 *
 * 72 stacks of 2. Normal draws come from the front; replacement draws from the back, top tile first. The Joker
 * indicator is the top tile of the 9th stack from the tail and is never drawn. 16 tiles stay reserved: a normal
 * draw needs more than 16 drawable tiles.
 */

import { BLACK_FLOWER_BASE, NUM_TILES, RED_FLOWER_BASE, Rng, isBlackFlower, isDragon, isRedFlower, isWind, tileKind } from './tiles'

export const RESERVED_TAIL = 16

/** Which wall a table uses; the default is the full 144-tile set with a Joker indicator and 16 reserved tiles. */
export interface WallSetup {
  tiles: number[]
  /** the Joker indicator is taken out of play */
  indicator: boolean
  reserved: number
}
const FULL: WallSetup = { tiles: Array.from({ length: NUM_TILES }, (_, i) => i), indicator: true, reserved: RESERVED_TAIL }

/** Beginner: no flowers, so only a Kong needs a replacement and 4 reserved tiles are enough; its Jokers are tiles of
 * their own (ids 144..147), so there is no indicator. */
export const beginnerWall = (jokers: boolean): WallSetup => ({
  tiles: [...FULL.tiles.slice(0, 136), ...(jokers ? [144, 145, 146, 147] : [])], indicator: false, reserved: 4,
})

export interface WallState {
  tiles: number[]
  front: number
  tailIdx: number
  taken: boolean[]
}

export class Wall {
  tiles: number[]
  indicatorPos: number
  front = 0
  tailIdx = 0
  taken: boolean[]
  tailOrder: number[]
  private nTaken = 0
  private setup: WallSetup

  constructor(rng: Rng, tiles?: number[] | null, setup: WallSetup = FULL) {
    this.setup = setup
    if (!tiles) {
      tiles = [...setup.tiles]
      rng.shuffle(tiles)
    }
    this.tiles = tiles
    const stacks = setup.tiles.length / 2
    this.indicatorPos = setup.indicator ? 2 * (stacks - 9) : -1
    this.taken = new Array(setup.tiles.length).fill(false)
    this.tailOrder = []
    for (let s = stacks - 1; s >= 0; s--) {
      for (const p of [2 * s, 2 * s + 1]) if (p !== this.indicatorPos) this.tailOrder.push(p)
    }
  }

  static restore(st: WallState, setup: WallSetup = FULL): Wall {
    const w = new Wall(new Rng(0), st.tiles, setup)
    w.front = st.front
    w.tailIdx = st.tailIdx
    w.taken = [...st.taken]
    w.nTaken = st.taken.filter(Boolean).length
    return w
  }

  toJSON(): WallState {
    return { tiles: this.tiles, front: this.front, tailIdx: this.tailIdx, taken: this.taken }
  }

  /** null on a wall without an indicator */
  get indicatorTile(): number | null {
    return this.setup.indicator ? this.tiles[this.indicatorPos] : null
  }
  get indicatorKind(): number | null {
    return this.indicatorTile === null ? null : tileKind(this.indicatorTile)
  }
  /** Drawable tiles left (indicator excluded). */
  get remaining(): number {
    return this.setup.tiles.length - (this.setup.indicator ? 1 : 0) - this.nTaken
  }
  /** Tiles left for normal draws (the number shown to players). */
  get liveRemaining(): number {
    return Math.max(0, this.remaining - this.setup.reserved)
  }
  canDraw(): boolean {
    return this.remaining > this.setup.reserved
  }
  canDrawTail(): boolean {
    return this.remaining > 0
  }
  draw(): number {
    if (!this.canDraw()) throw new Error('wall exhausted')
    while (this.taken[this.front] || this.front === this.indicatorPos) this.front++
    const pos = this.front
    this.taken[pos] = true
    this.nTaken++
    this.front++
    return this.tiles[pos]
  }
  drawTail(): number {
    if (!this.canDrawTail()) throw new Error('no tiles left')
    while (this.taken[this.tailOrder[this.tailIdx]]) this.tailIdx++
    const pos = this.tailOrder[this.tailIdx]
    this.taken[pos] = true
    this.nTaken++
    this.tailIdx++
    return this.tiles[pos]
  }
}

/** Joker kinds for an indicator: next rank (9 wraps to 1), E→S→W→N→E, R→G→W→R, red flower → all black ones. */
export function jokerKinds(k: number): number[] {
  if (k < 27) {
    const base = Math.floor(k / 9) * 9
    return [base + ((k - base + 1) % 9)]
  }
  if (isWind(k)) return [27 + ((k - 27 + 1) % 4)]
  if (isDragon(k)) return [31 + ((k - 31 + 1) % 3)]
  if (isRedFlower(k)) return [0, 1, 2, 3].map((i) => BLACK_FLOWER_BASE + i)
  if (isBlackFlower(k)) return [0, 1, 2, 3].map((i) => RED_FLOWER_BASE + i)
  throw new Error(`bad indicator kind ${k}`)
}

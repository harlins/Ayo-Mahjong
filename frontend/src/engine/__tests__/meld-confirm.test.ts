import { describe, expect, it } from 'vitest'
import { meldMatch } from '../../tiles'
import type { Meld } from '../../types'

// tile id = kind * 4 + copy
const meld = (type: Meld['type'], kinds: number[]): Meld => ({
  type, kind: kinds[0], tiles: kinds.map((k, i) => k * 4 + (i % 4)), concealed: false, from_seat: 1, added: false,
})

describe('discard confirmation for a tile that goes with a meld', () => {
  it('asks for the 4th tile of a Pong', () => {
    const p = meld('pong', [4, 4, 4])
    expect(meldMatch([p], 4)).toBe(p)
    expect(meldMatch([p], 5)).toBeNull()
  })
  it('asks for a Chow tile or the one that extends it, same suit only', () => {
    const c = meld('chow', [2, 3, 4]) // 3-4-5 Characters
    for (const k of [1, 2, 3, 4, 5]) expect(meldMatch([c], k)).toBe(c)
    expect(meldMatch([c], 6)).toBeNull()
    expect(meldMatch([c], 0)).toBeNull()
    const edge = meld('chow', [6, 7, 8]) // 7-8-9 Characters: 1 Dots is another suit
    expect(meldMatch([edge], 9)).toBeNull()
  })
  it('never asks for a Kong or a honour that is not ponged', () => {
    expect(meldMatch([meld('kong', [31, 31, 31, 31])], 31)).toBeNull()
    expect(meldMatch([meld('pong', [27, 27, 27])], 28)).toBeNull()
  })
})

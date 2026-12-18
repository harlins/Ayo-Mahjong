import { describe, expect, it } from 'vitest'
import { meldMatch } from '../../tiles'
import type { Meld } from '../../types'

// tile id = kind * 4 + copy
const meld = (type: Meld['type'], kinds: number[]): Meld => ({
  type, kind: kinds[0], tiles: kinds.map((k, i) => k * 4 + (i % 4)), concealed: false, from_seat: 1, added: false,
})

describe('discard confirmation: only the 4th tile of an open Pong', () => {
  it('asks for the 4th tile of a Pong, suited or honour', () => {
    const p = meld('pong', [4, 4, 4])
    expect(meldMatch([p], 4)).toBe(p)
    expect(meldMatch([p], 5)).toBeNull()
    const e = meld('pong', [27, 27, 27])
    expect(meldMatch([e], 27)).toBe(e)
  })
  it('never asks for a Chi: an exposed Chi takes no more tiles', () => {
    const c = meld('chow', [13, 14, 15]) // 5-6-7 Dots
    for (const k of [12, 13, 14, 15, 16]) expect(meldMatch([c], k)).toBeNull()
  })
  it('never asks for a Kong', () => {
    expect(meldMatch([meld('kong', [31, 31, 31, 31])], 31)).toBeNull()
  })
})

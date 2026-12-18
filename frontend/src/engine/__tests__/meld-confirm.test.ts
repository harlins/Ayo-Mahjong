import { describe, expect, it } from 'vitest'
import { handRun, handSet, meldMatch } from '../../tiles'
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

describe('discard confirmation: a complete run in the concealed hand', () => {
  const none = new Set<number>()
  // 5-6-7 Dots (kinds 13, 14, 15), 2 Characters (1), East (27)
  const hand = [13 * 4, 14 * 4, 15 * 4, 1 * 4, 27 * 4]
  it('asks for any tile of a 3-tile run and shows the run', () => {
    expect(handRun(hand, 14 * 4, none)).toEqual([13 * 4, 14 * 4, 15 * 4])
    expect(handRun(hand, 13 * 4, none)).toEqual([13 * 4, 14 * 4, 15 * 4])
  })
  it('does not ask for two neighbours, a loose tile or an honour', () => {
    expect(handRun([13 * 4, 14 * 4, 1 * 4], 13 * 4, none)).toBeNull()
    expect(handRun(hand, 1 * 4, none)).toBeNull()
    expect(handRun(hand, 27 * 4, none)).toBeNull()
  })
  it('does not ask when another copy keeps the run whole', () => {
    expect(handRun([...hand, 13 * 4 + 1], 13 * 4, none)).toBeNull()
  })
  it('stays in one suit and leaves Jokers out', () => {
    expect(handRun([7 * 4, 8 * 4, 9 * 4], 8 * 4, none)).toBeNull() // 8-9 Characters + 1 Dots
    expect(handRun(hand, 14 * 4, new Set([15]))).toBeNull() // the 7 Dots is a Joker
  })
})

describe('discard confirmation: a concealed Pong or four alike', () => {
  const none = new Set<number>()
  it('asks for a tile of 3 or 4 alike, not of a pair', () => {
    expect(handSet([27 * 4, 27 * 4 + 1, 27 * 4 + 2, 5 * 4], 27 * 4, none)).toHaveLength(3)
    expect(handSet([5 * 4, 5 * 4 + 1, 5 * 4 + 2, 5 * 4 + 3], 5 * 4 + 1, none)).toHaveLength(4)
    expect(handSet([27 * 4, 27 * 4 + 1, 5 * 4], 27 * 4, none)).toBeNull()
  })
  it('leaves Jokers out', () => {
    expect(handSet([5 * 4, 5 * 4 + 1, 5 * 4 + 2], 5 * 4, new Set([5]))).toBeNull()
  })
})

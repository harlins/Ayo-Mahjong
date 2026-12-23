/** Scoring examples from the official rulebook (WMCC, Mahjong Competition Rules, 2006). */
import { describe, expect, it } from 'vitest'
import { Game } from '../game'
import { HouseRules } from '../rules'
import { scoreWin } from '../scoring'
import { meld, winContext, type Meld, type WinContext } from '../stypes'

const rules = HouseRules.fromDict({ ruleset: 'mcr' })
/** "111234p" style: digits then the suit m / p / s; honours z = 1-7 (E S W N, red, green, white). */
const kinds = (text: string) =>
  [...text.matchAll(/(\d+)([mpsz])/g)].flatMap(([, ds, s]) => [...ds].map((d) => 'mpsz'.indexOf(s) * 9 + Number(d) - 1))
const fans = (hand: string, win: string, more: Partial<WinContext> = {}, melds: Meld[] = []) => {
  const r = scoreWin(winContext(kinds(hand), 0, melds, [], 1, 0, { win_kind: kinds(win)[0], ...more }), rules)!
  return Object.fromEntries(r.items.map((i) => [i.key, i.points]))
}

describe('Nine Gates needs the nine-sided wait', () => {
  it.each(['1', '2', '3', '4', '5', '6', '7', '8', '9'])('1112345678999 winning on %s', (n) => {
    const f = fans(`1112345678999${n}p`, `${n}p`)
    expect(f.m_nine_gates).toBe(88)
    expect(f).not.toHaveProperty('m_full_flush')
    expect(f).not.toHaveProperty('m_concealed_hand')
  })
  it('the same tiles from another wait are a Full Flush', () => {
    // 11123455678999 completed by a 9: it waited with 1112345567899
    const f = fans('11123455678999p', '9p')
    expect(f).not.toHaveProperty('m_nine_gates')
    expect(f.m_full_flush).toBe(24)
  })
  it('combines with Fully Concealed when self-drawn', () => {
    expect(fans('11123455678999p', '5p', { zimo: true }).m_fully_concealed).toBe(4)
  })
})

describe('implied fans', () => {
  it('Quadruple Chow leaves out Tile Hog and Pure Double Chow', () => {
    const f = fans('22223333444455p', '5p')
    expect(f.m_quadruple_chow).toBe(48)
    expect(f).not.toHaveProperty('m_tile_hog')
    expect(f).not.toHaveProperty('m_pure_double_chow')
  })
  it('Tile Hog still counts where the rulebook combines it', () => {
    expect(fans('234234234m234p44p', '4p').m_tile_hog).toBeUndefined()
    expect(fans('111123456789m11p', '1p').m_tile_hog).toBe(2)
  })
  it('All Fives leaves out All Simples and No Honors', () => {
    // example 2: Double Pung and Tile Hog only
    const f = fans('555m555p345p456s55s', '5m')
    expect(f.m_all_fives).toBe(16)
    expect(f).not.toHaveProperty('m_all_simples')
    expect(f).not.toHaveProperty('m_no_honors')
  })
  it('Seven Pairs combines with Fully Concealed when self-drawn', () => {
    const f = fans('1133m4466p7799s55z', '5z', { zimo: true })
    expect(f.m_seven_pairs).toBe(24)
    expect(f.m_fully_concealed).toBe(4)
  })
})

describe('no Kong in the same turn as a Chi or Pong', () => {
  const kongs = (ruleset: string, drew: boolean) => {
    const g = new Game(HouseRules.fromDict({ ruleset }), { seed: 1 })
    const s = g.current
    g.phase = 'play'
    g.players[s].hand = [0, 1, 2, 3, 40, 44, 48, 52, 60, 64, 68]
    g.players[s].melds = [meld('pong', 30, [120, 121, 122], { from_seat: 1 })]
    g.can_self_win = drew
    return g.legalActions(s).filter((a) => a.type === 'kong').length
  }
  it('only on the MCR table', () => {
    expect(kongs('mcr', false)).toBe(0)
    expect(kongs('mcr', true)).toBe(1)
    expect(kongs('hk', false)).toBe(1)
  })
})

/** The classic KIM table: its Jokers, and the big patterns added in December 2026. */
import { describe, expect, it } from 'vitest'
import { EXAMPLES, exampleContext, scoreExample, type Example } from '../../examples'
import { Game } from '../game'
import { HouseRules } from '../rules'
import { scoreWin } from '../scoring'
import { CODE_TO_KIND, tileKind } from '../tiles'

const rules = new HouseRules({ ruleset: 'kim_classic' })
const points = (ex: Example) => Object.fromEntries(scoreExample(ex, rules)!.items.map((i) => [i.key, i.points]))

describe('Jokers', () => {
  it('a pair or trio of Jokers replaces their +1 each', () => {
    expect(points(EXAMPLES.joker_pair)).toMatchObject({ joker_pair: 10 })
    expect(points(EXAMPLES.joker_pair)).not.toHaveProperty('joker')
    expect(points({ g: ['2M 3M 4M', '6M 7M 8M', '5P J 7P', '3S 4S 5S', 'J J'] })).toMatchObject({ joker: 1, joker_pair: 10 })
    expect(points(EXAMPLES.joker_pong)).toMatchObject({ joker_pong: 20 })
    expect(points(EXAMPLES.joker_pong)).not.toHaveProperty('joker')
  })
  it('the hand from the video: All Chows with a pair of Jokers, self-drawn, is 13', () => {
    // two Chows claimed, flowers that score nothing, so only the three items he counts are left
    const ex = { g: ['~2M 3M 4M', '~6M 7M 8M', '5P 6P 7P', '3S 4S 5S', 'J J'], fl: ['BF1'], f: { zimo: true } }
    expect(scoreExample(ex, rules)!.total).toBe(13)
  })
  it('four Jokers: 10 at once, 25 and the patterns in a complete hand', () => {
    const joker = CODE_TO_KIND['5S']
    const win = (codes: string) => {
      const g = new Game(rules, { seed: 1 })
      const seat = g.current
      const left = Array.from({ length: 136 }, (_, i) => i)
      const take = (k: number) => left.splice(left.findIndex((t) => tileKind(t) === k), 1)[0]
      g.jokers = [joker]
      g.players[seat].flowers = []
      g.players[seat].hand = codes.split(' ').map((c) => take(c === 'J' ? joker : CODE_TO_KIND[c]))
      return g.evaluateWin(seat, null)!
    }
    const loose = win('J J J J 1M 2M 5P 6P 9M E N RD 7P 3P')
    expect([loose.total, loose.instant]).toEqual([10, 'four_jokers'])
    const full = win('J J J J 2M 3M 4M 5P 6P 7P 3S 4S 9P 9P')
    expect(full.instant).toBeNull()
    expect(full.items.find((i) => i.key === 'four_jokers_hand')?.points).toBe(25)
    expect(full.items.some((i) => ['joker', 'joker_pair', 'joker_pong'].includes(i.key))).toBe(false)
    expect(full.total).toBeGreaterThan(25)
  })
  it('a game saved with the old value gets the new one', () => {
    expect(HouseRules.fromDict({ ruleset: 'kim_classic', values: { four_jokers: 30 } }).values.four_jokers).toBe(10)
  })
})

describe('patterns', () => {
  it('no flowers counts only without winds and dragons', () => {
    expect(points(EXAMPLES.no_flowers)).toMatchObject({ no_flowers: 2 })
    expect(points(EXAMPLES.red_dragon)).not.toHaveProperty('no_flowers')
  })
  it('the new patterns, without and with a Joker', () => {
    const joker = (key: string) => {
      const ex = EXAMPLES[key]
      const g = [...ex.g]
      g[0] = g[0].replace(/\S+$/, 'J')
      return points({ ...ex, g })[key]
    }
    const want = { small_three_dragons: [10, 20], small_four_winds: [30, 40], all_terminals: [30, 40], thirteen_orphans: [40, 60], four_concealed_pongs: [20, 30] }
    for (const [key, [a, b]] of Object.entries(want)) expect([key, joker(key), points(EXAMPLES[key])[key]]).toEqual([key, a, b])
  })
  it('do not count what they contain', () => {
    expect(points(EXAMPLES.small_three_dragons)).not.toHaveProperty('red_dragon')
    expect(points(EXAMPLES.small_four_winds)).not.toHaveProperty('seat_wind')
    expect(points(EXAMPLES.all_terminals)).not.toHaveProperty('all_pongs')
    expect(points(EXAMPLES.four_concealed_pongs)).not.toHaveProperty('concealed')
    expect(points(EXAMPLES.thirteen_orphans)).not.toHaveProperty('half_flush')
  })
  it('four concealed Pongs: a discard may only complete the pair', () => {
    const ctx = exampleContext(EXAMPLES.four_concealed_pongs)
    const has = (more: object) => scoreWin({ ...ctx, ...more }, rules)!.items.some((i) => i.key === 'four_concealed_pongs')
    expect(has({ win_kind: CODE_TO_KIND['3M'] })).toBe(true)
    expect(has({ win_kind: CODE_TO_KIND['2M'] })).toBe(false)
    expect(has({ win_kind: CODE_TO_KIND['2M'], zimo: true })).toBe(true)
  })
})

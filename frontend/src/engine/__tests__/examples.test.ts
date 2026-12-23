/** Every row of every points reference has an example hand, and the example really scores that row. */
import { describe, expect, it } from 'vitest'
import { EXAMPLES, rulesetOf, scoreExample } from '../../examples'
import { HouseRules } from '../rules'
import { referenceTable } from '../scoring'

const TABLES: Record<string, Partial<HouseRules>> = {
  kim_classic: { ruleset: 'kim_classic', use_jokers: true },
  orama108: { ruleset: 'orama108', use_jokers: true },
  hk: { ruleset: 'hk', hk_seven_pairs: true, hk_flower_win: true, point_cap: 13 },
  mcr: { ruleset: 'mcr' },
  beginner: { ruleset: 'beginner', use_jokers: true },
}

describe('pattern examples', () => {
  for (const [name, init] of Object.entries(TABLES)) {
    it(`${name}: every reference row has an example that scores it`, () => {
      const rules = new HouseRules(init)
      const problems: string[] = []
      for (const row of referenceTable(rules)) {
        const ex = EXAMPLES[row.key]
        if (!ex) {
          problems.push(`${row.key}: no example`)
          continue
        }
        expect(rulesetOf(row.key)).toBe(name)
        if (ex.direct) continue
        const s = scoreExample(ex, rules)
        if (!s) problems.push(`${row.key}: not a winning hand`)
        else if (!s.items.some((i) => i.key === row.key)) problems.push(`${row.key}: scores ${s.items.map((i) => i.key).join(', ')}`)
      }
      expect(problems).toEqual([])
    })
  }
  it('has no examples for unknown keys', () => {
    const known = new Set(Object.values(TABLES).flatMap((t) => referenceTable(new HouseRules(t)).map((r) => r.key)))
    expect(Object.keys(EXAMPLES).filter((k) => !known.has(k))).toEqual([])
  })
})

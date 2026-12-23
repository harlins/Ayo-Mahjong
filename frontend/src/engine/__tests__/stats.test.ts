import { expect, it } from 'vitest'
import type { HandRecord } from '../../types'
import { roundResult } from '../../stats'
import { HeuristicBot } from '../bot'
import { HouseRules } from '../rules'
import { Match } from '../settlement'

const levels = ['human', 'easy', 'normal', 'hard']

it('reports each finished round the way the server expects it', () => {
  const seen = new Set<string>()
  for (const ruleset of ['beginner', 'orama108', 'hk', 'mcr'] as const) {
    const m = new Match(HouseRules.fromDict({ ruleset, match_mode: 'tournament' }), 7)
    for (let n = 0; n < 8; n++) {
      const g = m.startGame()
      const bots = [0, 1, 2, 3].map((i) => new HeuristicBot('easy', n * 10 + i))
      for (let k = 0; k < 3000 && g.phase !== 'ended'; k++) for (const s of g.awaiting()) if (g.awaiting().includes(s)) g.submit(s, bots[s].decide(g, s, g.legalActions(s)))
      const r = roundResult(m.finishGame() as unknown as HandRecord, levels, false, n === 7)
      expect(r.levels).toBe('easy,normal,hard')
      expect(r.winners).toMatch(/^([0-3](,[0-3]){0,2})?$/)
      if (r.winners === '') expect(r).not.toHaveProperty('points')
      else expect(r.zimo ? r.loser === undefined : r.loser !== undefined && !r.winners!.split(',').includes(String(r.loser))).toBe(true)
      seen.add(r.winners === '' ? 'draw' : r.zimo ? 'zimo' : 'discard')
      if (n === 7) expect(r.places).toMatch(/^[1-4](,[1-4]){3}$/)
      else expect(r.places).toBeUndefined()
    }
  }
  expect([...seen].sort()).toEqual(['discard', 'draw', 'zimo'])
}, 60000)

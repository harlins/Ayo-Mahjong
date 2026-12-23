import { describe, expect, it } from 'vitest'
import { HeuristicBot } from '../bot'
import { Game } from '../game'
import { ready } from '../ready'
import { HouseRules } from '../rules'
import { meld, qualifying } from '../stypes'
import { tileKind } from '../tiles'

describe('one tile away', () => {
  it('lists each winning tile with its points (the 6-of-8 MCR hand)', () => {
    const g = new Game(HouseRules.fromDict({ ruleset: 'mcr' }), { seed: 1 })
    g.players.forEach((p) => Object.assign(p, { flowers: [], discards: [], melds: [] }))
    const p = g.players[0]
    const run = (k: number) => meld('chow', k, [k * 4, k * 4 + 4, k * 4 + 8], { from_seat: 3 })
    p.melds = [run(24), run(0), run(21)]
    p.hand = [12, 16, 20, 132] // 456 characters and a white dragon
    g.phase = 'draw'
    g.current = 1
    const r = ready(g, 0)!
    expect(r.waits).toEqual([{ kind: 33, left: 3, discard: 5, zimo: 6 }])
    expect(r.min_points).toBe(8)
    // your turn, with a useless tile drawn: say which discard keeps the wait
    p.hand.push(36)
    g.phase = 'play'
    g.current = 0
    expect(ready(g, 0)!.discards.map((d) => d.kind).sort((a, b) => a - b)).toEqual([9, 33])
  })

  // whatever wins in a real game was announced before it, with the same points unless luck added some
  for (const ruleset of ['hk', 'mcr', 'orama108', 'kim_classic']) {
    it(`agrees with the real wins on ${ruleset}`, () => {
      let wins = 0
      for (let seed = 1; seed <= 12; seed++) {
        const g = new Game(HouseRules.fromDict({ ruleset, min_points: 0, hk_seven_pairs: true }), { seed })
        const bots = [0, 1, 2, 3].map((s) => new HeuristicBot('normal', s))
        for (let n = 0; n < 2000 && g.phase !== 'ended'; n++) {
          for (const s of g.awaiting()) {
            if (!g.awaiting().includes(s)) continue
            const a = bots[s].decide(g, s, g.legalActions(s))
            if (a.type === 'win' && g.phase === 'claim') {
              const w = ready(g, s)!.waits.find((x) => x.kind === tileKind(g.pending!.tile))
              const real = g.evaluateWin(s, g.pending!.tile)!
              expect(w).toBeDefined()
              expect(qualifying(real)).toBeGreaterThanOrEqual(w!.discard!)
              if (!real.items.some((i) => /last|earthly/.test(i.key))) expect(qualifying(real)).toBe(w!.discard)
              wins++
            }
            g.submit(s, a)
          }
        }
      }
      expect(wins).toBeGreaterThan(2)
    }, 60000)
  }
})

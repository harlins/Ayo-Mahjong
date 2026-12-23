import { describe, expect, it } from 'vitest'
import { HeuristicBot, pongMissing, type Level } from '../bot'
import { Game } from '../game'
import { countsFromKinds } from '../hand'
import { HouseRules } from '../rules'
import { scoreWinHk } from '../scoring_hk'
import { winContext } from '../stypes'

const all4 = new Array(34).fill(4)

describe('Hong Kong faan plans', () => {
  it('counts the tiles missing for All Pongs', () => {
    // 111M 222P 33S 44S 5S + 77M: three pongs to go need 1 + 1 tiles, the 5S or 77M as the pair
    expect(pongMissing(countsFromKinds([0, 0, 0, 10, 10, 10, 20, 20, 21, 21, 22, 6, 6]), 4, all4)).toBe(2)
    // a kind with every other tile gone cannot become a pong
    const seen = [...all4]
    seen[20] = 0
    expect(pongMissing(countsFromKinds([0, 0, 0, 10, 10, 10, 20, 20, 21, 21, 21, 6, 6]), 4, seen)).toBe(1)
  })

  it('counts flower faan toward the minimum only with the house rule', () => {
    const kinds = [0, 1, 2, 3, 4, 5, 9, 10, 11, 18, 19, 20, 22, 22]
    const ctx = winContext(kinds, 0, [], [34], 0, 0) // red flower 1 = own flower of East
    const off = scoreWinHk(ctx, HouseRules.fromDict({ ruleset: 'hk', min_points: 3 }))!
    const on = scoreWinHk(ctx, HouseRules.fromDict({ ruleset: 'hk', min_points: 3, hk_flowers_count: true }))!
    expect(off.total).toBe(on.total)
    expect(on.min_total).toBe(off.min_total! + 1)
  })
})

describe('every level on every table', () => {
  const tables = [{ ruleset: 'hk', min_points: 0 }, { ruleset: 'hk', min_points: 3 }, { ruleset: 'mcr' }, { ruleset: 'orama108' }, { ruleset: 'kim_classic' }]
  for (const rules of tables) {
    it(`${rules.ruleset} ${rules.min_points ?? ''}: only legal moves, and never looks at hidden tiles`, () => {
      for (const level of ['easy', 'normal', 'hard'] as Level[]) {
        for (let seed = 1; seed <= 3; seed++) {
          const g = new Game(HouseRules.fromDict(rules), { seed })
          for (let n = 0; n < 2000 && g.phase !== 'ended'; n++) {
            for (const s of g.awaiting()) {
              if (!g.awaiting().includes(s)) continue
              const move = (game: Game) => new HeuristicBot(level, seed * 1000 + n).decide(game, s, game.legalActions(s))
              const a = move(g)
              if (n % 5 === 0) {
                // the same table with the others' hidden tiles and the wall mixed up
                const h = Game.restore(g.rules, JSON.parse(JSON.stringify(g.toJSON())))
                const hidden = h.players.filter((p) => p.seat !== s)
                const pool = hidden.flatMap((p) => p.hand).reverse()
                for (const p of hidden) p.hand = pool.splice(0, p.hand.length)
                expect(move(h)).toEqual(a)
              }
              g.submit(s, a) // throws on an illegal move
            }
          }
          expect(g.phase).toBe('ended')
        }
      }
    }, 120000)
  }
})

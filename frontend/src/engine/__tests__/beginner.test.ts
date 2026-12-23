import { beforeAll, describe, expect, it, vi } from 'vitest'
import { advise } from '../advice'
import { HeuristicBot, type Level } from '../bot'
import { Game } from '../game'
import { HouseRules } from '../rules'
import { referenceTable, scoreWin } from '../scoring'
import { settle } from '../settlement'
import { meld, winContext, type Meld } from '../stypes'
import { JOKER_KIND, isFlower, tileKind } from '../tiles'

const plain = HouseRules.fromDict({ ruleset: 'beginner', use_jokers: false })
const joker = HouseRules.fromDict({ ruleset: 'beginner', use_jokers: true })
const kinds = (t: string) => [...t.matchAll(/(\d+)([mpsz])/g)].flatMap(([, ds, s]) => [...ds].map((d) => 'mpsz'.indexOf(s) * 9 + Number(d) - 1))
const score = (t: string, rules = plain, jokers = 0, zimo = false, melds: Meld[] = []) => {
  const r = scoreWin(winContext(kinds(t), jokers, melds, [], 1, 0, { zimo }), rules)
  return r && { total: r.total, items: Object.fromEntries(r.items.map((i) => [i.key, i.points])) }
}

describe('the points agreed for the table', () => {
  it.each([
    ['any complete hand', '123m555p678s333z99m', 1],
    ['all Chi', '123m456p678s345s99m', 2],
    ['a dragon Pong', '555z123m678s456p99m', 2],
    ['all Pongs', '222m555p888s333z99m', 4],
    ['one suit with winds', '123p555p789p111z44p', 4],
    ['Seven Pairs', '1144m2277p33s11z55z', 5],
    ['one suit only', '123s444s567s789s22s', 8],
    ['one suit, all Chi', '123s456s567s789s22s', 9],
  ])('%s', (_, hand, total) => expect(score(hand)!.total).toBe(total))
  it('adds one for drawing it yourself', () => expect(score('123m555p678s333z99m', plain, 0, true)!.total).toBe(2))
  it('winds and seats score nothing', () => expect(score('111z222z345m678p99s')!.items).toEqual({ b_complete: 1 }))
  it('counts Jokers only when they are in play', () => {
    expect(score('123m555p678s333z99m', joker)!.items.b_no_joker).toBe(2)
    expect(score('13m555p678s333z9m', joker, 2)!.items.b_joker).toBe(2)
    expect(score('123m555p678s333z99m')!.items).not.toHaveProperty('b_no_joker')
  })
  it('an open set does not break a pattern', () => {
    expect(score('123m456p678s99m', plain, 0, false, [meld('chow', 20, [80, 84, 88], { from_seat: 3 })])!.items.b_chows).toBe(1)
  })
})

describe('the wall', () => {
  it('has no flowers, and four Joker tiles only with the option', () => {
    for (const [rules, size, jokers] of [[plain, 136, 0], [joker, 140, 4]] as const) {
      const g = new Game(rules, { seed: 4 })
      const all = g.wall.tiles.map(tileKind)
      expect(new Set(g.wall.tiles).size).toBe(size)
      expect(all.some(isFlower)).toBe(false)
      expect(all.filter((k) => k === JOKER_KIND)).toHaveLength(jokers)
      expect(g.view(0).indicator).toBeNull()
      expect(g.liveRemaining).toBe(size - 53 - 4)
    }
  })
  it('four Jokers in hand win at once', () => {
    const g = new Game(joker, { seed: 4 })
    const p = g.players[g.current]
    p.hand = [144, 145, 146, 147, 0, 5, 40, 50, 60, 70, 80, 90, 108, 112]
    expect(g.legalActions(g.current).find((a) => a.type === 'win')).toMatchObject({ enabled: true, points: 10 })
  })
})

describe('whole games', () => {
  for (const rules of [plain, joker]) {
    it(`${rules.use_jokers ? 'with' : 'without'} Jokers: tiles are kept, Jokers are never thrown, the coins add up`, () => {
      let wins = 0
      for (let seed = 1; seed <= 40; seed++) {
        let g = new Game(rules, { seed, dealer: seed % 4 })
        const bots = (['easy', 'normal', 'hard', 'easy'] as Level[]).map((l, i) => new HeuristicBot(l, seed + i))
        for (let n = 0; n < 2000 && g.phase !== 'ended'; n++) {
          for (const s of g.awaiting()) if (g.awaiting().includes(s)) g.submit(s, bots[s].decide(g, s, g.legalActions(s)))
          if (n === 20) g = Game.restore(rules, JSON.parse(JSON.stringify(g.toJSON()))) // a reload in the middle
        }
        expect(g.phase).toBe('ended')
        const thrown = g.players.flatMap((p) => p.discards.map((d) => d.tile))
        expect(thrown.some((t) => tileKind(t) === JOKER_KIND)).toBe(false)
        const held = g.players.flatMap((p) => [...p.hand, ...p.melds.flatMap((m) => m.tiles)]).concat(g.players.flatMap((p) => p.discards.filter((d) => !d.claimed).map((d) => d.tile)))
        expect(new Set(held).size).toBeGreaterThanOrEqual(held.length)
        const st = settle(g, rules, [10000, 10000, 10000, 10000])
        expect(st.deltas.reduce((a, b) => a + b, 0)).toBe(0)
        if (g.result!.type === 'win') {
          wins++
          expect(Math.max(...st.deltas)).toBe(Math.min(300 * g.result!.winners[0].points, 30000))
        }
      }
      expect(wins).toBeGreaterThan(25)
    }, 60000)
  }
  it('the suggestion works with Jokers too', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const g = new Game(joker, { seed })
      const bots = [0, 1, 2, 3].map((i) => new HeuristicBot('easy', i))
      for (let n = 0; n < 2000 && g.phase !== 'ended'; n++) for (const s of g.awaiting()) if (g.awaiting().includes(s)) {
        const a = s === 0 ? advise(g, 0)! : null
        g.submit(s, a ? g.legalActions(0).find((x) => x.type === a.type && (a.tile === undefined || x.tile === a.tile))! : bots[s].decide(g, s, g.legalActions(s)))
      }
      expect(g.phase).toBe('ended')
    }
  }, 60000)
})

describe('the guide', () => {
  beforeAll(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined }))
  it('names only patterns its table really has, and draws only real tiles', async () => {
    const { GUIDE_RULES, GUIDE_TABLES } = await import('../../components/Guide')
    const { CODE_TO_KIND } = await import('../tiles')
    for (const [table, pages] of Object.entries(GUIDE_TABLES)) {
      const known = new Set(referenceTable(HouseRules.fromDict(GUIDE_RULES[table as keyof typeof GUIDE_RULES])).map((r) => r.key))
      for (const p of pages) {
        expect((p.rows ?? []).filter((k) => !known.has(k))).toEqual([])
        expect((p.groups ?? []).flatMap((x) => x.tiles.split(' ')).filter((c) => CODE_TO_KIND[c] === undefined)).toEqual([])
      }
    }
  })
})

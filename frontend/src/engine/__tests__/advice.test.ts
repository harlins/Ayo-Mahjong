import { describe, expect, it } from 'vitest'
import { DICTS } from '../../i18n'
import { advise, tilesAway } from '../advice'
import { HeuristicBot } from '../bot'
import { Game } from '../game'
import { ready } from '../ready'
import { HouseRules } from '../rules'
import { hkBasePoints } from '../scoring_hk'
import { tileKind } from '../tiles'

const beginner = () => HouseRules.fromDict({ ruleset: 'hk', min_points: 0, point_cap: 8, hk_seven_pairs: true })

describe('the suggestion', () => {
  it('is always a legal move, and its reason is true', () => {
    const seen = new Set<string>()
    let follow = 0
    for (let seed = 1; seed <= 30; seed++) {
      const g = new Game(beginner(), { seed, dealer: seed % 4 })
      const bots = [0, 1, 2, 3].map((s) => new HeuristicBot('easy', seed * 10 + s))
      for (let n = 0; n < 2000 && g.phase !== 'ended'; n++) {
        for (const s of g.awaiting()) {
          if (!g.awaiting().includes(s)) continue
          if (s !== 0) {
            g.submit(s, bots[s].decide(g, s, g.legalActions(s)))
            continue
          }
          const a = advise(g, 0)!
          const hand = g.players[0].hand
          const now = tilesAway(g, 0)
          seen.add(a.reason)
          expect(DICTS.id.advice.why[a.reason]).toBeTruthy()
          const legal = g.legalActions(0).find((x) => x.type === a.type && x.enabled !== false && (a.tile === undefined || x.tile === a.tile))
          expect(legal).toBeDefined()
          if (a.type === 'discard') {
            const k = tileKind(a.tile!)
            const rest = hand.filter((t) => t !== a.tile).map(tileKind)
            expect(a.away).toBe(tilesAway(g, 0, hand.filter((t) => t !== a.tile)))
            if (a.reason === 'extra') expect(a.away).toBeLessThanOrEqual(now)
            if (a.reason === 'keep') expect(a.away).toBeGreaterThan(now)
            if (a.reason === 'loneHonor') expect(k >= 27 && !rest.includes(k)).toBe(true)
            if (a.reason === 'loneNumber') expect(rest.some((x) => x < 27 && Math.floor(x / 9) === Math.floor(k / 9) && Math.abs(x - k) <= 2)).toBe(false)
            if (a.reason === 'waiting') expect(ready(g, 0)!.discards.find((d) => d.kind === k)!.waits.map((w) => w.kind)).toEqual(a.waits)
          }
          const before = now
          g.submit(0, legal!)
          if (a.reason === 'claim') {
            // the claim may have lost to another player; when it went through, the hand really is closer
            const mine = g.players[0]
            if (g.phase === 'play' && g.current === 0 && 3 * mine.melds.length + mine.hand.length === 14) expect(tilesAway(g, 0)).toBeLessThan(before)
          }
          follow++
        }
      }
    }
    expect(follow).toBeGreaterThan(200)
    for (const r of ['win', 'waiting', 'loneHonor', 'extra', 'claim', 'noCloser']) expect(seen).toContain(r)
  }, 60000)

  it('wins far more than an easy player', () => {
    let wins = 0
    const N = 80
    for (let seed = 1; seed <= N; seed++) {
      const g = new Game(beginner(), { seed, dealer: seed % 4 })
      const bots = [0, 1, 2, 3].map((s) => new HeuristicBot('easy', seed * 10 + s))
      for (let n = 0; n < 2000 && g.phase !== 'ended'; n++) {
        for (const s of g.awaiting()) {
          if (!g.awaiting().includes(s)) continue
          const a = s === 0 ? advise(g, 0)! : null
          g.submit(s, a ? g.legalActions(0).find((x) => x.type === a.type && (a.tile === undefined || x.tile === a.tile))! : bots[s].decide(g, s, g.legalActions(s)))
        }
      }
      if (g.result!.winners.some((w: { seat: number }) => w.seat === 0)) wins++
    }
    console.log(`following the suggestion wins ${wins} of ${N}`)
    expect(wins / N).toBeGreaterThan(0.4)
  }, 60000)
})

it('the half-spicy sentence on the score screen matches the faan table', () => {
  for (let f = 1; f <= 4; f++) expect(hkBasePoints(f)).toBe(2 * hkBasePoints(f - 1))
  for (let f = 6; f <= 13; f++) expect(hkBasePoints(f)).toBe(2 * hkBasePoints(f - 2))
  for (let f = 5; f <= 13; f += 2) expect(hkBasePoints(f)).toBe((hkBasePoints(f - 1) + 2 * hkBasePoints(f - 1)) / 2)
})

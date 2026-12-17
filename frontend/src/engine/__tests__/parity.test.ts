/** The TypeScript engine must score and play exactly like the Python one.
 *
 * The fixture is exported from the Python engine by backend/scripts/export_parity.py: random scored hands, and
 * whole bot games (normal/hard bots, which use no randomness) with their wall, every action, some "points now"
 * forecasts, the result and the settlement. PARITY_FIXTURE=<file> runs a bigger export instead of the small
 * one kept in the repo.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { HeuristicBot, type Level } from '../bot'
import { forecast } from '../forecast'
import { Game } from '../game'
import { HouseRules } from '../rules'
import { scoreWin } from '../scoring'
import { settle } from '../settlement'
import { qualifying, winContext, type Meld } from '../stypes'

const path = process.env.PARITY_FIXTURE ?? new URL('./parity.fixture.json', import.meta.url).pathname
const fx = JSON.parse(readFileSync(path, 'utf8'))

const NAME_KEYS = new Set(['en', 'local', 'zh', 'name_en', 'name_local', 'name_zh'])

describe('scoring matches Python', () => {
  it(`${fx.scoring.length} random hands`, () => {
    const bad: unknown[] = []
    let totalsBad = 0
    for (const c of fx.scoring) {
      const rules = HouseRules.fromDict(c.rules)
      const x = c.ctx
      const ctx = winContext(x.concealed_kinds, x.jokers, x.melds as Meld[], x.flowers, x.seat_wind, x.prevalent_wind, x)
      const res = scoreWin(ctx, rules)
      const got = res === null ? null : {
        total: res.total, min_total: qualifying(res),
        items: res.items.filter((i) => i.key !== 'h_chicken').map((i) => [i.key, i.points, i.count]).sort((a, b) => (String(a) < String(b) ? -1 : 1)),
        capped: res.capped,
      }
      const want = c.result === null ? null : { ...c.result, items: [...c.result.items].sort((a: unknown[], b: unknown[]) => (String(a) < String(b) ? -1 : 1)) }
      // totals must match exactly; the item list may differ only where two readings tie (Python keeps the
      // readings in a set, so which tied reading it shows is arbitrary)
      if (JSON.stringify(got && { ...got, items: 0 }) !== JSON.stringify(want && { ...want, items: 0 })) totalsBad++
      if (JSON.stringify(got) !== JSON.stringify(want)) {
        const m = (x.melds as Meld[]).map((mm) => `${mm.type}${mm.concealed ? '*' : ''}:${mm.kind}`).join(' ')
        bad.push(`${JSON.stringify(c.rules)} hand=${x.concealed_kinds} j=${x.jokers} melds=[${m}] fl=${x.flowers} zimo=${x.zimo} win=${x.win_kind}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`)
      }
    }
    if (bad.length) console.log(`${bad.length} differ\n` + bad.slice(0, 12).join('\n'))
    expect(totalsBad).toBe(0)
    expect(bad.length).toBeLessThanOrEqual(fx.scoring.length / 100)
  })
})

describe('bot games match Python', () => {
  fx.games.forEach((c: any, n: number) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    it(`game ${n} (${c.rules.ruleset}, ${c.rules.match_mode})`, () => {
      const rules = HouseRules.fromDict(c.rules)
      const g = new Game(rules, { wall_tiles: [...c.wall], dealer: c.dealer, prevalent_wind: c.prevalent_wind })
      const bots = (c.levels as Level[]).map((l) => new HeuristicBot(l))
      const replay = rules.ruleset === 'hk' && rules.min_points > 0 && (c.levels as Level[]).some((l) => l !== 'easy')
      const fcs = new Map<number, unknown>(c.forecasts.map((f: [number, unknown]) => [f[0], f[1]]))
      const actions: unknown[] = []
      let steps = 0
      while (g.phase !== 'ended' && steps < 2000) {
        steps++
        for (const s of g.awaiting()) {
          if (g.phase === 'ended' || !g.awaiting().includes(s)) continue
          // the TS bot plans its faan on a Hong Kong table with a minimum (the frozen Python bot does not):
          // there the recorded Python actions are replayed, so the engine is still compared move by move
          const a = replay ? c.actions[actions.length][1] : bots[s].decide(g, s, g.legalActions(s))
          expect([actions.length, s, a]).toEqual([actions.length, ...c.actions[actions.length]])
          actions.push([s, a])
          g.submit(s, a)
        }
        if (actions.length % 7 === 0 && g.phase !== 'ended' && fcs.has(actions.length)) {
          expect(forecast(g, 0)).toEqual(fcs.get(actions.length))
        }
      }
      expect(actions.length).toBe(c.actions.length)
      // Python returns the readings of a hand from a set, so among equally scored readings the one shown is
      // arbitrary: compare everything but the groups
      // the Python engine is archived (frozen): display names and the 0-faan Chicken Hand line were changed
      // after it, so they are left out; points, totals and payments must still match
      const noGroups = (r: any) => JSON.parse(JSON.stringify(r, (k, v) => (k === 'groups' || NAME_KEYS.has(k) ? undefined : Array.isArray(v) ? v.filter((x) => x?.key !== 'h_chicken') : v))) // eslint-disable-line @typescript-eslint/no-explicit-any
      expect(noGroups(g.result)).toEqual(noGroups(c.result))
      expect(g.events.length).toBe(c.events)
      const st = settle(g, rules, rules.match_mode === 'gambling' ? [10000, 10000, 10000, 10000] : null)
      expect(st).toEqual(c.settle)
    })
  })
})

/** The engine must keep scoring and settling the same recorded hands and games.
 *
 * The fixture holds 400 random scored hands and 12 whole games on every table: the wall, each action, some
 * "points now" forecasts, the result and the settlement. The recorded actions are replayed, so a change to the
 * bots does not touch it. It was first exported from the Python engine (archived since 2026-12) and matched it.
 *
 * After a deliberate rule change: UPDATE_FIXTURE=1 npx vitest run regression, then read the diff it prints.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { forecast } from '../forecast'
import { Game, type Action } from '../game'
import { HouseRules } from '../rules'
import { scoreWin } from '../scoring'
import { settle } from '../settlement'
import { qualifying, winContext, type Meld, type ScoreResult } from '../stypes'

/* eslint-disable @typescript-eslint/no-explicit-any */
const path = new URL('./regression.fixture.json', import.meta.url).pathname
const fx = JSON.parse(readFileSync(path, 'utf8'))
const UPDATE = process.env.UPDATE_FIXTURE === '1'

const brief = (r: ScoreResult | null) => r && {
  total: r.total, min_total: qualifying(r), items: r.items.map((i) => [i.key, i.points, i.count]), capped: r.capped,
}
const score = (c: any) => {
  const x = c.ctx
  return brief(scoreWin(winContext(x.concealed_kinds, x.jokers, x.melds as Meld[], x.flowers, x.seat_wind, x.prevalent_wind, x), HouseRules.fromDict(c.rules)))
}
/** Display names may change freely; they are not part of the engine's results. */
const noNames = (r: unknown) => JSON.parse(JSON.stringify(r, (k, v) => (['en', 'local', 'zh', 'name_en', 'name_local', 'name_zh'].includes(k) ? undefined : v)))

const play = (c: any) => {
  const rules = HouseRules.fromDict(c.rules)
  const g = new Game(rules, { wall_tiles: [...c.wall], dealer: c.dealer, prevalent_wind: c.prevalent_wind })
  const forecasts: unknown[] = []
  c.actions.forEach(([seat, a]: [number, Action], n: number) => {
    g.submit(seat, a)
    if ((n + 1) % 7 === 0 && g.phase !== 'ended') forecasts.push([n + 1, forecast(g, 0)])
  })
  return {
    phase: g.phase, forecasts: noNames(forecasts), result: noNames(g.result), events: g.events.length,
    settle: noNames(settle(g, rules, rules.match_mode === 'gambling' ? [10000, 10000, 10000, 10000] : null)),
  }
}

describe.runIf(UPDATE)('update the fixture', () => {
  it('rewrites the expected results', () => {
    let changed = 0
    for (const c of fx.scoring) {
      const now = score(c)
      if (JSON.stringify(now) !== JSON.stringify(c.result)) {
        changed++
        console.log(`${c.rules.ruleset} ${c.ctx.concealed_kinds}\n  was ${JSON.stringify(c.result)}\n  now ${JSON.stringify(now)}`)
      }
      c.result = now
    }
    for (const c of fx.games) {
      for (const k of ['levels', 'result', 'settle', 'forecasts', 'events']) delete c[k]
      delete c.expected
      c.expected = play(c)
    }
    console.log(`${changed} scored hands changed`)
    writeFileSync(path, JSON.stringify(fx))
  })
})

describe.skipIf(UPDATE)('recorded results', () => {
  it(`${fx.scoring.length} scored hands`, () => {
    for (const c of fx.scoring) expect({ hand: c.ctx, ...score(c) }).toEqual({ hand: c.ctx, ...c.result })
  })
  fx.games.forEach((c: any, n: number) => {
    it(`game ${n} (${c.rules.ruleset}, ${c.rules.match_mode})`, () => {
      const got = play(c)
      expect(got.phase).toBe('ended')
      expect(got).toEqual(c.expected)
    })
  })
})

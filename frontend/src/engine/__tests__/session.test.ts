import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HouseRules } from '../rules'
import { LocalSession } from '../session'
import { Match } from '../settlement'

/** A running session at a fixed position: the bot in seat 3 discards a tile you can Pong and Chi. */
/* eslint-disable @typescript-eslint/no-explicit-any */
const store = new Map<string, string>()
let messages: any[]
let session: LocalSession
const last = () => messages[messages.length - 1]
const states = () => messages.filter((m) => m.type === 'state')
const tap = (action: Record<string, unknown>) => session.receive({ type: 'action', action: action as any })
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms)

function claimPosition() {
  const s = LocalSession.create(
    { rules: { ruleset: 'hk', min_points: 0, match_mode: 'gambling' }, opponents: ['easy', 'easy', 'easy'], player_name: 'x', bot_speed: 'slow', seed: 3 },
    (m) => messages.push(m),
  )
  const g = s.match.game!
  const kinds = (ks: number[], copy: number) => ks.map((k) => k * 4 + copy)
  g.players.forEach((p) => (p.flowers = []))
  g.players[0].hand = [...kinds([4], 0), ...kinds([4, 2, 3], 1), ...kinds([9, 11, 13, 18, 20, 22, 27, 28, 29], 0)]
  // seat 2 can Chi nothing (not next in turn) but holds a pair too, so it also has to answer
  g.players[1].hand = kinds([0, 0, 6, 8, 10, 12, 14, 16, 19, 21, 23, 25, 30], 2).map((t, i) => (i === 1 ? 3 : t))
  g.players[2].hand = kinds([1, 5, 7, 10, 12, 14, 15, 19, 21, 23, 26, 31, 32], 3)
  g.players[3].hand = [4 * 4 + 2, ...kinds([1, 5, 7, 10, 12, 14, 15, 19, 21, 23, 26, 31, 32], 0)]
  g.current = 3
  g.phase = 'play'
  g.submit(3, { type: 'discard', tile: 4 * 4 + 2 })
  return s
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  })
  messages = []
})
afterEach(() => {
  session?.stop()
  store.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('your decisions', () => {
  it('waits for a claim as long as it takes', async () => {
    session = claimPosition()
    session.start()
    await tick(60 * 60 * 1000)
    expect(session.match.game!.phase).toBe('claim')
    expect(last().view.awaiting).toContain(0)
    expect(last().deadline_ms).toBeNull()
    tap({ type: 'pong' })
    await tick(5000)
    expect(session.match.game!.players[0].melds).toHaveLength(1)
  })

  it('takes the buttons away at once while a bot still thinks, and forgets a second tap', async () => {
    session = claimPosition()
    const g = session.match.game!
    // seat 1 may also answer this discard, and takes its time
    g.pending!.options[1] = [{ type: 'pong', tiles: g.players[1].hand.slice(0, 2) }, { type: 'pass' }]
    const slow = vi.spyOn(session as any, 'botClaim').mockImplementation(async () => {
      await (session as any).sleep(3)
      g.submit(1, { type: 'pass' })
    })
    session.start()
    await tick(100)
    expect(last().view.awaiting).toContain(0)
    tap({ type: 'pass' })
    await tick(50)
    expect(g.phase).toBe('claim') // still waiting for the bot
    expect(last().view.awaiting).not.toContain(0)
    expect(last().view.actions).toEqual([])
    tap({ type: 'pass' }) // the second tap
    await tick(8000)
    slow.mockRestore()
    expect(messages.filter((m) => m.type === 'error')).toEqual([])
    expect(g.phase).toBe('play')
    expect(g.current).toBe(0) // your own turn came, and the old tap did nothing to it
    expect(states().at(-1).view.actions.some((a: any) => a.type === 'discard')).toBe(true)
  })

  it('ignores an impossible move and shows the current one again', async () => {
    session = claimPosition()
    session.start()
    await tick(100)
    const n = messages.length
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    tap({ type: 'discard', tile: 0 })
    await tick(100)
    expect(messages.length).toBe(n + 1)
    expect(last().type).toBe('state')
    expect(last().view.awaiting).toContain(0)
  })
})

describe('whole matches', () => {
  // your seat plays the first legal discard and skips every claim; the wins of the bots end the hands
  for (const ruleset of ['hk', 'mcr', 'orama108', 'kim_classic']) {
    it(`${ruleset}: hands follow each other, survive a reload, and the coins add up`, async () => {
      const rules = { ruleset, match_mode: 'gambling', min_points: ruleset === 'hk' ? 0 : 5, rate: 1 }
      session = LocalSession.create({ rules, opponents: ['easy', 'easy', 'easy'], player_name: 'x', bot_speed: 'fast', seed: 11 }, (m) => messages.push(m))
      session.start()
      let ended = 0
      for (let i = 0; i < 20000 && ended < 2; i++) {
        await tick(400)
        const v = last().view
        if (last().hand_end) {
          ended++
          expect(last().match.scores.reduce((a: number, b: number) => a + b, 0)).toBe(40000)
          session.receive({ type: 'next' })
          await tick(50)
          // a reload in the middle of a game picks it up where it was
          session.stop()
          session = LocalSession.restore((m) => messages.push(m))!
          session.start()
          await tick(50)
          expect(last().match.game_no).toBe(ended)
        } else if (v.awaiting.includes(0)) {
          const a = v.phase === 'play' ? v.actions.find((x: any) => x.type === 'discard' && x.enabled !== false) : { type: 'pass' }
          tap(a.type === 'discard' ? { type: 'discard', tile: a.tile } : a)
        }
      }
      expect(ended).toBe(2)
    }, 60000)
  }

  it('a tournament ends after its last game', () => {
    const m = new Match(HouseRules.fromDict({ ruleset: 'mcr', match_mode: 'tournament' }), 5)
    for (let i = 0; i < 16; i++) {
      const g = m.startGame()
      g.phase = 'ended'
      g.result = { type: 'draw', winners: [], from_seat: null, tile: null }
      expect(m.over).toBe(false)
      m.finishGame()
    }
    expect(m.over).toBe(true)
  })
})

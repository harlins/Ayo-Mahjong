/** "What should I do?" for the player: the Hard bot's choice for your seat, with a reason that can be checked on the
 * table. Like the bots it only uses what you can see. */

import { HeuristicBot } from './bot'
import type { Action, Game } from './game'
import { countsFromKinds, needed } from './hand'
import { ready } from './ready'
import type { Meld } from './stypes'
import { NUM_PLAY_KINDS, tileKind } from './tiles'

export type Reason = 'win' | 'waiting' | 'loneHonor' | 'loneNumber' | 'extra' | 'kong' | 'claim' | 'noCloser' | 'keep'

export interface Advice {
  type: string // discard | win | kong | pong | chi | pass
  /** the tile to throw, or the kind for a Kong */
  tile?: number
  kind?: number
  reason: Reason
  /** tiles still missing after the move */
  away: number
  /** how many unseen tiles bring the hand closer after it */
  useful: number
  /** the kinds you would wait for */
  waits: number[]
}

/** Tiles still missing for a complete hand (0 = complete), Seven Pairs included where the table allows it. */
export function tilesAway(game: Game, seat: number, hand = game.players[seat].hand, melds: Meld[] = game.players[seat].melds): number {
  const [kinds, jokers] = game.handSplit(hand)
  const sets = 4 - melds.length
  return needed(countsFromKinds(kinds.filter((k) => k < NUM_PLAY_KINDS)), jokers, sets, sets === 4 && game.rules.sevenPairsOk)
}

function usefulTiles(game: Game, seat: number, hand: number[], away: number): number {
  const p = game.players[seat]
  const unseen = HeuristicBot.unseen(game, seat)
  let n = 0
  for (let k = 0; k < NUM_PLAY_KINDS; k++) {
    if (unseen[k] && !game.jokers.includes(k) && tilesAway(game, seat, [...hand, k * 4], p.melds) < away) n += unseen[k]
  }
  return n
}

export function advise(game: Game, seat: number): Advice | null {
  const actions = game.legalActions(seat)
  if (!actions.length) return null
  const p = game.players[seat]
  const a: Action = new HeuristicBot('hard', 1).decide(game, seat, actions)
  const now = tilesAway(game, seat)
  const base = { type: a.type, useful: 0, waits: [], away: now }
  if (a.type === 'win') return { ...base, reason: 'win', away: 0 }
  if (a.type === 'kong') return { ...base, reason: 'kong', kind: a.kind ?? (game.pending ? tileKind(game.pending.tile) : undefined) }
  if (a.type === 'discard') {
    const kind = tileKind(a.tile)
    const hand = p.hand.filter((t) => t !== a.tile)
    const away = tilesAway(game, seat, hand)
    const waits = (away === 1 && ready(game, seat)?.discards.find((d) => d.kind === kind)?.waits.map((w) => w.kind)) || []
    const alone = !hand.some((t) => {
      const k = tileKind(t)
      return k === kind || (kind < 27 && k < 27 && Math.floor(k / 9) === Math.floor(kind / 9) && Math.abs(k - kind) <= 2)
    })
    const reason: Reason = waits.length ? 'waiting' : alone && !game.isJoker(a.tile) ? (kind >= 27 ? 'loneHonor' : 'loneNumber') : away > now ? 'keep' : 'extra'
    return { type: 'discard', tile: a.tile, reason, away, waits, useful: waits.length ? 0 : usefulTiles(game, seat, hand, away) }
  }
  // a claim: how many tiles would be missing after each set on offer and its best discard
  const after = (tiles: number[]) => {
    const hand = p.hand.filter((t) => !tiles.includes(t))
    const melds = [...p.melds, { type: 'pong' } as Meld] // only the number of open sets matters here
    return Math.min(...hand.map((t) => tilesAway(game, seat, hand.filter((x) => x !== t), melds)))
  }
  const options = actions.filter((x) => x.type === 'pong' || x.type === 'chi')
  if (a.type !== 'pass') {
    const tiles: number[] = a.tiles ?? options.find((x) => x.type === a.type)?.tiles ?? []
    const away = after(tiles)
    return { ...base, away, reason: away < now ? 'claim' : 'keep' }
  }
  const best = Math.min(99, ...options.map((x) => after(x.tiles)))
  return { ...base, reason: best >= now ? 'noCloser' : 'keep' }
}

/** "Points toward the minimum" (Poin syarat menang) for the side panel; a port of backend/app/engine/forecast.py. */

import type { Game } from './game'
import { PATTERNS, flowerItems, jokerItems } from './scoring'
import { beginnerSoFar } from './scoring_beginner'
import { hkFlowerItems } from './scoring_hk'
import { ORAMA_PATTERNS, oramaFlowerItems } from './scoring_orama'
import { item, qualifying, sumPoints, type Meld, type ScoreItem } from './stypes'
import { GREEN_DRAGON, NUM_PLAY_KINDS, RED_DRAGON, WHITE_DRAGON, isHonor, suitOf, tileKind } from './tiles'

const DRAGONS = [RED_DRAGON, GREEN_DRAGON, WHITE_DRAGON]
const WINDS = [27, 28, 29, 30]

type Counts = Map<number, number>

const countMap = (kinds: number[]): Counts => {
  const m: Counts = new Map()
  for (const k of kinds) m.set(k, (m.get(k) ?? 0) + 1)
  return m
}
const sumCounts = (c: Counts) => [...c.values()].reduce((a, b) => a + b, 0)

function setItems(counts: Counts, pongKinds: Set<number>, melds: Meld[], seatWind: number, prevalent: number): ScoreItem[] {
  const have = new Set([...pongKinds, ...[...counts].filter(([, c]) => c >= 3).map(([k]) => k)])
  const items: ScoreItem[] = []
  if (have.has(27 + prevalent)) items.push(item('prevalent_wind', 1))
  if (have.has(27 + seatWind)) items.push(item('seat_wind', 1))
  for (const [key, kind, pts] of [['red_dragon', RED_DRAGON, 2], ['green_dragon', GREEN_DRAGON, 1], ['white_dragon', WHITE_DRAGON, 1]] as const) {
    if (have.has(kind)) items.push(item(key, pts))
  }
  const ek = melds.filter((m) => m.type === 'kong' && !m.concealed).length
  const ck = melds.filter((m) => m.type === 'kong' && m.concealed).length
  if (ek) items.push(item('exposed_kong', 3 * ek, ek))
  if (ck) items.push(item('concealed_kong', 6 * ck, ck))
  return items
}

function achievedPatterns(counts: Counts, jokers: number, melds: Meld[]): string[] {
  const allKinds = [...counts.keys(), ...melds.map((m) => m.kind)]
  if (!allKinds.length) return []
  const suits = new Set(allKinds.filter((k) => k < 27).map(suitOf))
  const honors = allKinds.some(isHonor)
  const vals = [...counts.values()]
  const singles = vals.filter((c) => c === 1).length
  const havePong = new Set([...melds.filter((m) => m.type === 'pong' || m.type === 'kong').map((m) => m.kind), ...[...counts].filter(([, c]) => c >= 3).map(([k]) => k)])
  const allPongs = !melds.some((m) => m.type === 'chow') && singles <= jokers
  const allChows =
    melds.filter((m) => m.type === 'chow').length >= 2 && !melds.some((m) => m.type !== 'chow') &&
    !vals.some((c) => c >= 3) && [...counts.keys()].filter(isHonor).length <= 1
  const out: string[] = []
  if (suits.size === 1 && !honors) out.push(allChows ? 'full_flush_chows' : allPongs ? 'full_flush_pongs' : 'full_flush')
  else if (!suits.size) out.push('all_honors')
  else {
    if (suits.size === 1) out.push('half_flush')
    if (allChows) out.push('all_chows')
  }
  const bigWinds = WINDS.every((k) => havePong.has(k))
  const terminals = suits.size > 1 && !honors && !melds.some((m) => m.type === 'chow') && allKinds.every((k) => k % 9 === 0 || k % 9 === 8)
  if (terminals) out.push('all_terminals')
  if (allPongs && !terminals && !out.includes('all_honors') && !out.includes('full_flush_pongs') && !bigWinds) out.push('all_pongs')
  if (!melds.length && counts.size && singles <= jokers && sumCounts(counts) + jokers >= 12) out.push('seven_pairs')
  // two (three) Pongs and a pair of the last one
  const small = (all: number[]) => all.filter((k) => havePong.has(k)).length === all.length - 1 && all.some((k) => counts.get(k) === 2)
  if (DRAGONS.every((k) => havePong.has(k))) out.push('big_three_dragons')
  else if (small(DRAGONS)) out.push('small_three_dragons')
  if (bigWinds) out.push('big_four_winds')
  else if (small(WINDS)) out.push('small_four_winds')
  return out
}

export interface Forecast {
  now: number
  items: { key: string; points: number }[]
  with_joker: boolean
  min_points: number
}

const out = (items: ScoreItem[], withJoker: boolean, min: number, extra = 0): Forecast => ({
  now: sumPoints(items) - extra,
  items: items.map((i) => ({ key: i.key, points: i.points })),
  with_joker: withJoker,
  min_points: min,
})

/** The real score, while a Win (enabled or short of points) is on offer to `seat`: the Win button's own points. */
function completeWin(game: Game, seat: number): Forecast | null {
  if (!game.legalActions(seat).some((a) => a.type === 'win')) return null
  const tile = game.phase === 'claim' || game.phase === 'rob' ? game.pending!.tile : null
  const res = game.evaluateWin(seat, tile, game.phase === 'rob')
  if (!res) return null
  const hand = game.players[seat].hand
  const [, jokers] = game.handSplit(tile !== null ? [...hand, tile] : hand)
  return {
    now: qualifying(res),
    items: res.items.map((i) => ({ key: i.key, points: i.points })),
    with_joker: !!jokers,
    min_points: game.rules.min_points,
  }
}

export function forecast(game: Game, seat: number): Forecast {
  const win = completeWin(game, seat)
  if (win) return win
  const p = game.players[seat]
  const [kinds0, jokers] = game.handSplit(p.hand)
  const counts = countMap(kinds0.filter((k) => k < NUM_PLAY_KINDS))
  const seatWind = game.seatWind(seat)
  const flowers = p.flowers.map(tileKind)
  const pongKinds = new Set(p.melds.filter((m) => m.type === 'pong' || m.type === 'kong').map((m) => m.kind))
  if (game.rules.ruleset === 'beginner') {
    const melds = p.melds.map((m) => m.kind)
    return out(beginnerSoFar(kinds0, jokers, pongKinds, melds, game.rules), !!jokers, game.rules.min_points)
  }
  if (game.rules.orama) return forecastOrama(game, seat, counts, jokers, pongKinds)
  if (game.rules.ruleset === 'hk' || game.rules.ruleset === 'mcr') return forecastHkMcr(game, seat, counts, pongKinds)
  const honors = [...counts.keys(), ...p.melds.map((m) => m.kind)].some(isHonor)
  const items = [...flowerItems(flowers, seatWind, honors), ...jokerItems(jokers, 0, 0, game.rules)]
  const patterns = achievedPatterns(counts, jokers, p.melds)
  const dragons = patterns.some((k) => k.endsWith('three_dragons'))
  const winds = patterns.some((k) => k.endsWith('four_winds'))
  items.push(...setItems(counts, pongKinds, p.melds, seatWind, game.prevalent_wind)
    .filter((i) => !(dragons && i.key.endsWith('_dragon')) && !(winds && i.key.endsWith('_wind'))))
  const col = jokers ? 0 : 1
  for (const k of patterns) items.push(item(k, PATTERNS[k][col]))
  return out(items, !!jokers, game.rules.min_points)
}

function forecastOrama(game: Game, seat: number, counts: Counts, jokers: number, pongKinds: Set<number>): Forecast {
  const p = game.players[seat]
  const seatWind = game.seatWind(seat)
  const flowers = p.flowers.map(tileKind)
  const have = new Set([...pongKinds, ...[...counts].filter(([, c]) => c >= 3).map(([k]) => k)])
  const allKinds = [...counts.keys(), ...p.melds.map((m) => m.kind)]
  const honors = allKinds.some(isHonor)
  const items = oramaFlowerItems(flowers, seatWind)
  if (!flowers.length && allKinds.length && !honors) items.push(item('o_clean', 2))
  if (jokers) items.push(item('o_joker', jokers, jokers))
  else if (game.rules.use_jokers) items.push(item('o_no_joker', 2))
  if (have.has(RED_DRAGON)) items.push(item('o_red_dragon', 2))
  const others = [GREEN_DRAGON, WHITE_DRAGON].filter((k) => have.has(k)).length
  if (others) items.push(item('o_other_dragon', others, others))
  if (have.has(27 + game.prevalent_wind)) items.push(item('o_round_wind', 1))
  if (have.has(27 + seatWind)) items.push(item('o_seat_wind', 1))
  const ek = p.melds.filter((m) => m.type === 'kong' && !m.concealed).length
  const ck = p.melds.filter((m) => m.type === 'kong' && m.concealed).length
  if (ek) items.push(item('o_open_kong', 3 * ek, ek))
  if (ck) items.push(item('o_concealed_kong', 6 * ck, ck))
  const col = jokers ? 0 : 1
  for (const k of achievedOrama(counts, jokers, p.melds, have)) items.push(item(k, ORAMA_PATTERNS[k][col]))
  return out(items, !!jokers, game.rules.min_points)
}

function achievedOrama(counts: Counts, jokers: number, melds: Meld[], have: Set<number>): string[] {
  const allKinds = [...counts.keys(), ...melds.map((m) => m.kind)]
  if (!allKinds.length) return []
  const suits = new Set(allKinds.filter((k) => k < 27).map(suitOf))
  const honors = allKinds.some(isHonor)
  const chow = melds.some((m) => m.type === 'chow')
  const terminal = !chow && allKinds.every((k) => k >= 27 || k % 9 === 0 || k % 9 === 8)
  const singles = [...counts.values()].filter((c) => c === 1).length
  const allPongs = !chow && singles <= jokers
  const o: string[] = []
  if (suits.size === 1 && !honors) o.push('o_all_flush')
  else if (suits.size === 1) o.push('o_mixed_flush')
  else if (!suits.size) o.push('o_all_honors')
  if (suits.size && terminal) o.push(honors ? 'o_mixed_terminals' : 'o_all_terminals')
  const bigWinds = WINDS.every((k) => have.has(k))
  if (allPongs && !o.includes('o_all_honors') && !bigWinds) o.push('o_all_triplets')
  if (!melds.length && counts.size && singles <= jokers && sumCounts(counts) + jokers >= 12) o.push('o_seven_pairs')
  if (DRAGONS.every((k) => have.has(k))) o.push('o_big_dragons')
  if (bigWinds) o.push('o_big_winds')
  return o
}

function forecastHkMcr(game: Game, seat: number, counts: Counts, pongKinds: Set<number>): Forecast {
  const p = game.players[seat]
  const seatWind = game.seatWind(seat)
  const flowers = p.flowers.map(tileKind)
  const have = new Set([...pongKinds, ...[...counts].filter(([, c]) => c >= 3).map(([k]) => k)])
  const allKinds = [...counts.keys(), ...p.melds.map((m) => m.kind)]
  const suits = new Set(allKinds.filter((k) => k < 27).map(suitOf))
  const honors = allKinds.some(isHonor)
  const items: ScoreItem[] = []
  let extra = 0
  const dragons = DRAGONS.filter((k) => have.has(k)).length
  if (game.rules.ruleset === 'hk') {
    items.push(...hkFlowerItems(flowers, seatWind))
    // flower faan do not count toward the minimum (花不計起糊) unless the table's house rule counts them
    if (!game.rules.hk_flowers_count) extra = sumPoints(items)
    if (have.has(27 + seatWind)) items.push(item('h_seat_wind', 1))
    if (have.has(27 + game.prevalent_wind)) items.push(item('h_prevalent_wind', 1))
    if (dragons) items.push(item('h_dragon', dragons, dragons))
    if (allKinds.length && suits.size === 1) items.push(honors ? item('h_mixed_suit', 3) : item('h_full_suit', 7))
  } else {
    if (flowers.length) {
      items.push(item('m_flower', flowers.length, flowers.length))
      extra = flowers.length
    }
    if (have.has(27 + seatWind)) items.push(item('m_seat_wind', 2))
    if (have.has(27 + game.prevalent_wind)) items.push(item('m_prevalent_wind', 2))
    if (dragons === 1) items.push(item('m_dragon_pung', 2))
    else if (dragons === 2) items.push(item('m_two_dragon_pungs', 6))
    const ek = p.melds.filter((m) => m.type === 'kong' && !m.concealed).length
    const ck = p.melds.filter((m) => m.type === 'kong' && m.concealed).length
    const kong: Record<string, [string, number]> = {
      '1,0': ['m_melded_kong', 1], '0,1': ['m_concealed_kong', 2], '2,0': ['m_two_melded_kongs', 4],
      '1,1': ['m_melded_concealed_kong', 6], '0,2': ['m_two_concealed_kongs', 8],
    }
    const kk = kong[`${ek},${ck}`]
    if (kk) items.push(item(kk[0], kk[1]))
    if (allKinds.length && suits.size === 1) items.push(honors ? item('m_half_flush', 6) : item('m_full_flush', 24))
  }
  return out(items, false, game.rules.min_points, extra)
}

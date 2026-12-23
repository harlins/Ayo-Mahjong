/** The Beginner table: our own short list of patterns, scored in points. Any complete hand wins and is worth 1; no
 * flowers, winds or limits. With the Joker option the wall gets four Joker tiles of their own. */

import { countsFromKinds, decompositions, sevenPairs, type Group } from './hand'
import type { HouseRules } from './rules'
import type { RefRow } from './scoring_orama'
import { item, meldGroups, scoreResult, sumPoints, type ScoreItem, type ScoreResult, type WinContext } from './stypes'
import { countOf, isDragon, isHonor, suitOf } from './tiles'

export const BEGINNER_NAMES: Record<string, [string, string, string]> = {
  b_complete: ['Complete Hand', 'Tangan Lengkap', '和牌'],
  b_zimo: ['Self-Drawn', 'Tarikan Sendiri', '自摸'],
  b_chows: ['All Chows/Chi', 'Semua Chi', '平和'],
  b_dragon: ['Dragon Pong', 'Pong Naga', '箭刻'],
  b_pongs: ['All Pongs', 'Semua Pong', '碰碰和'],
  b_half_flush: ['Half Flush', 'Setengah Seragam', '混一色'],
  b_seven_pairs: ['Seven Pairs', 'Tujuh Pasang', '七对'],
  b_full_flush: ['Full Flush', 'Seragam Penuh', '清一色'],
  b_no_joker: ['No Joker', 'Tanpa Joker', '无百搭'],
  b_joker: ['Joker', 'Joker', '百搭'],
  b_four_jokers: ['Four Jokers', '4 Joker: langsung menang', '四百搭'],
}
export const BEGINNER_POINTS: Record<string, number> = {
  b_complete: 1, b_zimo: 1, b_chows: 1, b_dragon: 1, b_pongs: 3, b_half_flush: 3, b_seven_pairs: 4, b_full_flush: 7,
  b_no_joker: 2, b_joker: 1, b_four_jokers: 10,
}
const pts = (key: string, count = 1) => item(key, BEGINNER_POINTS[key] * count, count)

/** One suit only, or one suit with winds / dragons; nothing for a hand of honours alone. */
export function flushItem(kinds: number[]): ScoreItem[] {
  const suits = new Set(kinds.filter((k) => k < 27).map(suitOf))
  if (suits.size !== 1) return []
  return [pts(kinds.some(isHonor) ? 'b_half_flush' : 'b_full_flush')]
}

export function jokerItem(jokers: number, rules: HouseRules): ScoreItem[] {
  if (!rules.use_jokers) return []
  return [jokers ? pts('b_joker', jokers) : pts('b_no_joker')]
}

function scoreGroups(groups: Group[], ctx: WinContext, rules: HouseRules, seven: boolean): ScoreItem[] {
  const items = [pts('b_complete')]
  if (ctx.zimo) items.push(pts('b_zimo'))
  const sets = groups.filter((g) => g.type !== 'pair' && g.type !== 'jpair')
  if (seven) items.push(pts('b_seven_pairs'))
  else {
    // three Jokers on their own pass for either kind of set
    if (sets.every((g) => ['chow', 'mchow', 'jpong'].includes(g.type))) items.push(pts('b_chows'))
    if (sets.every((g) => ['pong', 'mpong', 'kong', 'jpong'].includes(g.type))) items.push(pts('b_pongs'))
    const dragons = sets.filter((g) => ['pong', 'mpong', 'kong'].includes(g.type) && isDragon(g.kind)).length
    if (dragons) items.push(pts('b_dragon', dragons))
  }
  items.push(...flushItem(groups.filter((g) => g.kind >= 0).map((g) => g.kind)))
  items.push(...jokerItem(ctx.jokers, rules))
  return items
}

export function scoreWinBeginner(ctx: WinContext, rules: HouseRules): ScoreResult | null {
  const counts = countsFromKinds(ctx.concealed_kinds)
  const cands: [Group[], boolean][] = decompositions(counts, ctx.jokers, 4 - ctx.melds.length).map((d) => [[...d, ...meldGroups(ctx.melds)], false])
  if (!ctx.melds.length) {
    const sp = sevenPairs(counts, ctx.jokers)
    if (sp) cands.push([sp, true])
  }
  let best: ScoreResult | null = null
  for (const [groups, seven] of cands) {
    const items = scoreGroups(groups, ctx, rules, seven)
    const total = sumPoints(items)
    if (best === null || total > best.total) best = scoreResult(items, total, groups)
  }
  return best
}

export const beginnerInstant = (): ScoreResult =>
  scoreResult([pts('b_four_jokers')], BEGINNER_POINTS.b_four_jokers, [], { instant: 'four_jokers' })

/** What the hand is sure to score already: dragon Pongs, one suit so far, the Jokers held. */
export function beginnerSoFar(kinds: number[], jokers: number, pongKinds: Set<number>, meldKinds: number[], rules: HouseRules): ScoreItem[] {
  const dragons = [31, 32, 33].filter((k) => pongKinds.has(k) || countOf(kinds, k) >= 3).length
  return [...(dragons ? [pts('b_dragon', dragons)] : []), ...flushItem([...kinds, ...meldKinds]), ...jokerItem(jokers, rules)]
}

export function beginnerReference(rules: HouseRules): RefRow[] {
  const row = (key: string, section: string, points = `+${BEGINNER_POINTS[key]}`): RefRow => {
    const [en, local, zh] = BEGINNER_NAMES[key]
    return { key, en, local, zh, points, section }
  }
  return [
    row('b_complete', 'patterns'), row('b_zimo', 'patterns'), row('b_chows', 'patterns'), row('b_dragon', 'patterns', '+1 each'),
    row('b_pongs', 'patterns'), row('b_half_flush', 'patterns'), row('b_seven_pairs', 'patterns'), row('b_full_flush', 'patterns'),
    ...(rules.use_jokers ? [row('b_no_joker', 'jokers'), row('b_joker', 'jokers', '+1 each'), row('b_four_jokers', 'jokers', '10')] : []),
  ]
}

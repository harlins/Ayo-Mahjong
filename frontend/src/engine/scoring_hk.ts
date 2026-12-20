/** Hong Kong faan table (ruleset hk); a port of backend/app/engine/scoring_hk.py. */

import { countsFromKinds, decompositions, sevenPairs, type Group } from './hand'
import type { HouseRules } from './rules'
import type { RefRow } from './scoring_orama'
import { item, meldGroups, scoreResult, sumPoints, type ScoreItem, type ScoreResult, type WinContext } from './stypes'
import { flowerNumber, isBlackFlower, isDragon, isHonor, isRedFlower, isWind, suitOf } from './tiles'

export const HK_NAMES: Record<string, [string, string, string]> = {
  h_chicken: ['Chicken Hand', 'Tangan Ayam (tanpa pola)', '雞糊'],
  h_common: ['All Chows/Chi', 'Semua Deret', '平糊'],
  h_all_pungs: ['All Pongs', 'Semua Trio', '對對糊'],
  h_mixed_suit: ['Half Flush', 'Setengah Seragam', '混一色'],
  h_full_suit: ['Full Flush', 'Seragam Lengkap', '清一色'],
  h_mixed_orphans: ['Mixed Orphans', 'Campuran Terminal', '花么九'],
  h_small_dragons: ['Small Dragons', 'Tiga Naga Kecil', '小三元'],
  h_great_dragons: ['Great Dragons', 'Tiga Naga Besar', '大三元'],
  h_small_winds: ['Small Winds', 'Empat Angin Kecil', '小四喜'],
  h_seven_pairs: ['Seven Pairs', 'Tujuh Pasangan', '七對子'],
  h_seat_wind: ['Seat Wind', 'Angin Kursi', '門風'],
  h_prevalent_wind: ['Prevailing Wind', 'Angin Meja', '圈風'],
  h_dragon: ['Dragon Pong', 'Trio Naga', '三元牌'],
  h_no_flowers: ['No Flowers', 'Tanpa Bunga', '無花'],
  h_seat_flower: ['Own Flower / Season', 'Bunga Sesuai Kursi', '正花'],
  h_flower_set: ['All Four Flowers / Seasons', 'Satu Set Bunga', '一台花'],
  h_zimo: ['Self-Drawn', 'Tarikan Sendiri', '自摸'],
  h_concealed: ['Concealed Hand', 'Tangan Tertutup', '門前清'],
  h_robbing_kong: ['Robbing the Kong', 'Merebut Kong', '搶槓'],
  h_last_catch: ['Win by Last Catch', 'Ubin Terakhir', '海底撈月'],
  h_kong_win: ['Win by Kong', 'Menang dari Ubin Pengganti Kong', '槓上開花'],
  h_flower_win: ['Win on Flower Replacement', 'Menang dari Ubin Pengganti Bunga', '花上自摸'],
  h_double_kong: ['Win by Double Kong', 'Menang dari Kong Beruntun', '槓上槓'],
  h_all_honors: ['All Honor Tiles', 'Semua Huruf', '字一色'],
  h_four_concealed: ['All Concealed Pongs', 'Empat Trio Tertutup', '坎坎糊'],
  h_all_terminals: ['All Terminals', 'Semua Terminal', '清么九'],
  h_nine_gates: ['Nine Gates', 'Sembilan Pintu', '九子連環'],
  h_great_winds: ['Great Winds', 'Empat Angin Besar', '大四喜'],
  h_all_kongs: ['All Kongs', 'Empat Kong', '十八羅漢'],
  h_thirteen_orphans: ['Thirteen Orphans', '13 Pusaka', '十三么'],
  h_heavenly: ['Heavenly Hand', 'Tangan Surga', '天糊'],
  h_earthly: ['Earthly Hand', 'Tangan Bumi', '地糊'],
  h_eight_flowers: ['Eight Flowers', '8 Bunga Lengkap', '八仙過海'],
}

export const FULL_LIMIT = 13
export const HK_LIMITS: Record<string, number> = {
  h_thirteen_orphans: 13,
  h_great_winds: 13,
  h_all_kongs: 13,
  h_heavenly: 13,
  h_earthly: 13,
  h_eight_flowers: 13,
  h_all_honors: 10,
  h_four_concealed: 10,
  h_all_terminals: 10,
  h_nine_gates: 10,
}
const ORPHANS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33]
const HALF = [1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384]

export function hkBasePoints(faan: number, spicy = 'half'): number {
  const f = Math.max(0, Math.min(FULL_LIMIT, faan))
  return spicy === 'full' ? 2 ** f : HALF[f]
}

export function hkFlowerItems(flowers: number[], seatWind: number): ScoreItem[] {
  if (!flowers.length) return [item('h_no_flowers', 1)]
  const seatNo = seatWind + 1
  let items: ScoreItem[] = []
  let own = 0
  for (const g of [flowers.filter(isRedFlower), flowers.filter(isBlackFlower)]) {
    if (g.length === 4) items.push(item('h_flower_set', 2))
    else if (g.some((f) => flowerNumber(f) === seatNo)) own += 1
  }
  if (own) items.push(item('h_seat_flower', own, own))
  const sets = items.filter((i) => i.key === 'h_flower_set').length
  if (sets > 1) items = [...items.filter((i) => i.key !== 'h_flower_set'), item('h_flower_set', 2 * sets, sets)]
  return items
}

function thirteen(counts: number[]): boolean {
  const total = counts.reduce((a, b) => a + b, 0)
  return ORPHANS.every((k) => counts[k] >= 1) && ORPHANS.reduce((a, k) => a + counts[k], 0) === 14 && total === 14
}

function nine(counts: number[]): boolean {
  const used = counts.map((c, k) => (c ? k : -1)).filter((k) => k >= 0)
  const suits = new Set(used.map(suitOf))
  if (suits.size !== 1 || used.some((k) => k >= 27) || counts.reduce((a, b) => a + b, 0) !== 14) return false
  const base = [...suits][0] * 9
  const need = [3, 1, 1, 1, 1, 1, 1, 1, 3]
  return need.every((n, r) => counts[base + r] >= n)
}

function expand(groups: Group[]): number[] {
  const out: number[] = []
  for (const g of groups) {
    if (g.type === 'chow' || g.type === 'mchow') out.push(g.kind, g.kind + 1, g.kind + 2)
    else if (g.type === 'pong' || g.type === 'mpong') out.push(g.kind, g.kind, g.kind)
    else if (g.type === 'kong') out.push(g.kind, g.kind, g.kind, g.kind)
    else out.push(g.kind, g.kind)
  }
  return out
}

function limits(groups: Group[], shape: string, kinds: number[], ctx: WinContext, counts: number[]): string[] {
  const out: string[] = []
  if (shape === 'orphans') out.push('h_thirteen_orphans')
  if (ctx.heavenly) out.push('h_heavenly')
  if (ctx.earthly) out.push('h_earthly')
  if (kinds.length && kinds.every(isHonor)) out.push('h_all_honors')
  if (kinds.length && kinds.every((k) => k < 27 && (k % 9 === 0 || k % 9 === 8))) out.push('h_all_terminals')
  if (!ctx.melds.length && nine(counts)) out.push('h_nine_gates')
  if (shape === 'std') {
    const sets = groups.filter((g) => g.type !== 'pair')
    const winds = new Set(sets.filter((g) => ['pong', 'mpong', 'kong'].includes(g.type) && isWind(g.kind)).map((g) => g.kind))
    if (winds.size === 4) out.push('h_great_winds')
    if (sets.filter((g) => g.type === 'kong').length === 4) out.push('h_all_kongs')
    const concealed = sets.filter((g) => g.type === 'pong' || (g.type === 'kong' && g.concealed))
    if (concealed.length === 4) {
      // a pong completed by the winning discard is not concealed; winning on the pair is fine
      const w = ctx.win_kind
      const pongOnDiscard = !ctx.zimo && w !== null && !groups.some((g) => g.type === 'pair' && g.kind === w)
      if (!pongOnDiscard) out.push('h_four_concealed')
    }
  }
  return out
}

function winItems(ctx: WinContext, concealedCounts: boolean): ScoreItem[] {
  const items: ScoreItem[] = []
  if (ctx.replacement && ctx.replacement_kong && ctx.kong_chain >= 2) items.push(item('h_double_kong', 8))
  else if (ctx.replacement && ctx.replacement_kong) items.push(item('h_kong_win', 2))
  else if (ctx.replacement) items.push(item('h_flower_win', 2)) // a flower's replacement: same faan, its own name
  else if (ctx.zimo) items.push(item('h_zimo', 1))
  if (concealedCounts && ctx.melds.every((m) => m.type === 'kong' && m.concealed)) items.push(item('h_concealed', 1))
  if (ctx.robbing_kong) items.push(item('h_robbing_kong', 1))
  if (ctx.last_tile || ctx.last_discard) items.push(item('h_last_catch', 1))
  return items
}

function scoreGroups(groups: Group[], ctx: WinContext, shape: string, counts: number[]): ScoreItem[] {
  const kinds = shape === 'std' ? expand(groups) : counts.flatMap((c, k) => new Array(c).fill(k) as number[])
  const lim = limits(groups, shape, kinds, ctx, counts)
  if (lim.length) {
    let best = lim[0]
    for (const k of lim) if (HK_LIMITS[k] > HK_LIMITS[best]) best = k
    const byDefinition = ['h_thirteen_orphans', 'h_nine_gates', 'h_four_concealed'].includes(best)
    return [item(best, HK_LIMITS[best]), ...winItems(ctx, shape === 'std' && !byDefinition)]
  }
  const items: ScoreItem[] = []
  const suits = new Set(kinds.filter((k) => k < 27).map(suitOf))
  const honors = kinds.some(isHonor)
  if (suits.size === 1 && !honors) items.push(item('h_full_suit', 7))
  else if (suits.size === 1) items.push(item('h_mixed_suit', 3))
  if (honors && suits.size && kinds.every((k) => k >= 27 || k % 9 === 0 || k % 9 === 8)) items.push(item('h_mixed_orphans', 1))
  if (shape === 'seven') items.push(item('h_seven_pairs', 4))
  const excluded = new Set<string>()
  if (shape === 'std') {
    const sets = groups.filter((g) => g.type !== 'pair')
    const pair = groups.find((g) => g.type === 'pair')!
    const pongKinds = sets.filter((g) => ['pong', 'mpong', 'kong'].includes(g.type)).map((g) => g.kind)
    if (sets.every((g) => g.type === 'chow' || g.type === 'mchow')) items.push(item('h_common', 1))
    if (pongKinds.length === 4) items.push(item('h_all_pungs', 3))
    const dragons = pongKinds.filter(isDragon)
    const winds = pongKinds.filter(isWind)
    if (dragons.length === 3) {
      items.push(item('h_great_dragons', 8))
      excluded.add('h_dragon')
    } else if (dragons.length === 2 && isDragon(pair.kind)) {
      items.push(item('h_small_dragons', 5))
      excluded.add('h_dragon')
    }
    if (winds.length === 3 && isWind(pair.kind)) {
      items.push(item('h_small_winds', 6))
      excluded.add('h_seat_wind').add('h_prevalent_wind')
    }
    if (pongKinds.includes(27 + ctx.seat_wind)) items.push(item('h_seat_wind', 1))
    if (pongKinds.includes(27 + ctx.prevalent_wind)) items.push(item('h_prevalent_wind', 1))
    if (dragons.length) items.push(item('h_dragon', dragons.length, dragons.length))
  }
  // 雞糊: a complete hand with no pattern or set faan at all (0 faan; how it was won and flowers may still add)
  if (!items.some((i) => !excluded.has(i.key))) items.push(item('h_chicken', 0))
  items.push(...winItems(ctx, shape === 'std'))
  items.push(...hkFlowerItems(ctx.flowers, ctx.seat_wind))
  return items.filter((i) => !excluded.has(i.key))
}

function cap(res: ScoreResult, rules: HouseRules): void {
  const c = rules.point_cap || FULL_LIMIT
  if (res.total > c) {
    res.total = c
    res.capped = true
  }
}

export function scoreWinHk(ctx: WinContext, rules: HouseRules): ScoreResult | null {
  const counts = countsFromKinds(ctx.concealed_kinds)
  const cands: [Group[], string][] = []
  for (const d of decompositions(counts, 0, 4 - ctx.melds.length)) cands.push([[...d, ...meldGroups(ctx.melds)], 'std'])
  if (!ctx.melds.length) {
    const sp = rules.hk_seven_pairs ? sevenPairs(counts, 0) : null
    if (sp) cands.push([sp, 'seven'])
    if (thirteen(counts)) cands.push([[], 'orphans'])
  }
  let best: ScoreResult | null = null
  for (const [groups, shape] of cands) {
    const items = scoreGroups(groups, ctx, shape, counts)
    const total = sumPoints(items)
    if (best === null || total > best.total) best = scoreResult(items, total, groups)
  }
  if (best) {
    const b: ScoreResult = best
    cap(b, rules)
    // 花不計起糊: flower faan are paid but do not count toward the minimum faan needed to win, unless the
    // table's house rule counts them
    const base = rules.hk_flowers_count ? sumPoints(b.items) : sumPoints(b.items.filter((i) => !FLOWER_KEYS.includes(i.key)))
    b.min_total = Math.min(base, rules.point_cap || FULL_LIMIT)
  }
  return best
}

export const FLOWER_KEYS = ['h_no_flowers', 'h_seat_flower', 'h_flower_set']

export function hkInstant(rules: HouseRules): ScoreResult {
  const res = scoreResult([item('h_eight_flowers', HK_LIMITS.h_eight_flowers)], HK_LIMITS.h_eight_flowers, [], { instant: 'eight_flowers' })
  cap(res, rules)
  return res
}

export function hkReference(rules: HouseRules): RefRow[] {
  const row = (key: string, points: string, section: string): RefRow => {
    const [en, local, zh] = HK_NAMES[key]
    return { key, en, local, zh, points, section }
  }
  const c = rules.point_cap || FULL_LIMIT
  const rows: RefRow[] = [
    row('h_chicken', '0', 'patterns'), row('h_common', '+1', 'patterns'), row('h_all_pungs', '+3', 'patterns'), row('h_mixed_suit', '+3', 'patterns'),
    row('h_full_suit', '+7', 'patterns'), row('h_mixed_orphans', '+1', 'patterns'),
    ...(rules.hk_seven_pairs ? [row('h_seven_pairs', '+4', 'patterns')] : []),
    row('h_small_dragons', '+5', 'patterns'), row('h_great_dragons', '+8', 'patterns'), row('h_small_winds', '+6', 'patterns'),
    row('h_seat_wind', '+1', 'sets'), row('h_prevalent_wind', '+1', 'sets'), row('h_dragon', '+1 each', 'sets'),
    row('h_zimo', '+1', 'win'), row('h_concealed', '+1', 'win'), row('h_kong_win', '+2', 'win'),
    row('h_flower_win', '+2', 'win'), row('h_double_kong', '+8', 'win'), row('h_robbing_kong', '+1', 'win'), row('h_last_catch', '+1', 'win'),
    row('h_no_flowers', '+1', 'flowers'), row('h_seat_flower', '+1 each', 'flowers'), row('h_flower_set', '+2', 'flowers'),
  ]
  // Python sorts the limits by faan, highest first; ties keep their table order
  const lims = Object.entries(HK_LIMITS).sort((a, b) => b[1] - a[1])
  for (const [key, f] of lims) {
    if (key === 'h_eight_flowers' && !rules.hk_flower_win) continue
    rows.push(row(key, String(Math.min(f, c)), 'limit'))
  }
  return rows
}

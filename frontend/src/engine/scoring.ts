/** Point calculation dispatch and the classic KIM table; a port of backend/app/engine/scoring.py. */

import { BEGINNER_NAMES, beginnerInstant, beginnerReference, scoreWinBeginner } from './scoring_beginner'
import { countsFromKinds, decompositions, sevenPairs, type Group } from './hand'
import type { HouseRules } from './rules'
import { HK_NAMES, hkInstant, hkReference, scoreWinHk } from './scoring_hk'
import { MCR_NAMES, mcrReference, scoreWinMcr } from './scoring_mcr'
import { INSTANT_POINTS, ORAMA_NAMES, oramaReference, scoreWinOrama, type RefRow } from './scoring_orama'
import { item, meldGroups, qualifying, scoreResult, sumPoints, type Meld, type ScoreItem, type ScoreResult, type WinContext } from './stypes'
import { GREEN_DRAGON, RED_DRAGON, WHITE_DRAGON, flowerNumber, isBlackFlower, isHonor, isRedFlower, suitOf } from './tiles'

export type { RefRow }

export const NAMES: Record<string, [string, string, string]> = {
  red_flower: ['Red Flower', 'Bunga Merah', '紅花'],
  seat_flower: ['Seat Flower', 'Bunga Sesuai Kursi', '正花'],
  four_red_flowers: ['Four Red Flowers', '4 Bunga Merah Lengkap', '四紅花'],
  four_black_flowers: ['Four Black Flowers', '4 Bunga Hitam Lengkap', '四黑花'],
  no_flowers: ['No Flowers', 'Tanpa Bunga', '無花'],
  eight_flowers: ['Eight Flowers', '8 Bunga Lengkap', '八仙過海'],
  joker: ['Joker', 'Joker', '金'],
  no_joker: ['No Joker', 'Tanpa Joker', '無金'],
  joker_pair: ['Pair of Jokers', 'Sepasang Joker', '金對'],
  joker_pong: ['Pong of Jokers', 'Trio Joker', '金刻'],
  four_jokers: ['Four Jokers', '4 Joker Tertutup', '四金'],
  prevalent_wind: ['Prevalent Wind Pong', 'Trio Angin Meja', '圈風刻'],
  seat_wind: ['Seat Wind Pong', 'Trio Angin Kursi', '門風刻'],
  red_dragon: ['Red Dragon Pong', 'Trio Naga Merah', '紅中'],
  green_dragon: ['Green Dragon Pong', 'Trio Naga Hijau', '發財'],
  white_dragon: ['White Dragon Pong', 'Trio Naga Putih', '白板'],
  exposed_kong: ['Exposed Kong', 'Kong Terbuka', '明槓'],
  concealed_kong: ['Concealed Kong', 'Kong Tertutup', '暗槓'],
  zimo: ['Self-Drawn', 'Zi-Mo', '自摸'],
  concealed: ['Concealed Hand', 'Men Qing', '門清'],
  replacement_win: ['Win on Kong Replacement', 'Kong Shang Kai Hua', '槓上開花'],
  flower_replacement_win: ['Win on Flower Replacement', 'Menang dari Ubin Pengganti Bunga', '花上自摸'],
  last_tile: ['Last Tile Win', 'Hai Di Lao Yue', '海底撈月'],
  robbing_kong: ['Robbing the Kong', 'Qiang Gang', '搶槓'],
  heavenly: ['Heavenly Hand', 'Tian Hu', '天胡'],
  earthly: ['Earthly Hand', 'Di Hu', '地胡'],
  all_chows: ['All Chows/Chi', 'Ping Fu', '平和'],
  half_flush: ['Half Flush', 'Chow It', '混一色'],
  all_pongs: ['All Pongs', 'Tuei Tuei', '碰碰和'],
  seven_pairs: ['Seven Pairs', 'Tujuh Pasangan', '七對'],
  full_flush: ['Full Flush', 'It Set', '清一色'],
  full_flush_chows: ['Full Flush All Chows', 'It Set Ping Fu', '清一色平和'],
  full_flush_pongs: ['Full Flush All Pongs', 'It Set Tuei Tuei', '清一色碰碰和'],
  all_honors: ['All Honors', 'It Set Surat', '字一色'],
  big_three_dragons: ['Big Three Dragons', '3 Naga Besar', '大三元'],
  big_four_winds: ['Big Four Winds', '4 Angin Besar', '大四喜'],
}

export const PATTERNS: Record<string, [number, number]> = {
  all_chows: [2, 3],
  half_flush: [5, 10],
  all_pongs: [5, 10],
  seven_pairs: [10, 20],
  full_flush: [20, 30],
  full_flush_chows: [30, 40],
  full_flush_pongs: [40, 50],
  all_honors: [30, 40],
  big_three_dragons: [30, 40],
  big_four_winds: [40, 60],
}

export function itemDict(i: ScoreItem) {
  const [en, local, zh] = NAMES[i.key] ?? ORAMA_NAMES[i.key] ?? HK_NAMES[i.key] ?? MCR_NAMES[i.key] ?? BEGINNER_NAMES[i.key]
  return { key: i.key, en, local, zh, points: i.points, count: i.count }
}

export function resultDict(r: ScoreResult) {
  return {
    items: r.items.map(itemDict),
    total: r.total,
    min_total: qualifying(r),
    capped: r.capped,
    instant: r.instant,
    groups: r.groups.map((g) => ({ type: g.type, kind: g.kind, jokers: g.jokers, concealed: g.concealed })),
  }
}

export function flowerItems(flowers: number[], seatWind: number): ScoreItem[] {
  let items: ScoreItem[] = []
  const seatNo = seatWind + 1
  const reds = flowers.filter(isRedFlower)
  const blacks = flowers.filter(isBlackFlower)
  if (!flowers.length) return [item('no_flowers', 2)]
  if (reds.length === 4) items.push(item('four_red_flowers', 7))
  else {
    if (reds.length) items.push(item('red_flower', reds.length, reds.length))
    if (reds.some((f) => flowerNumber(f) === seatNo)) items.push(item('seat_flower', 1))
  }
  if (blacks.length === 4) items.push(item('four_black_flowers', 3))
  else if (blacks.some((f) => flowerNumber(f) === seatNo)) items.push(item('seat_flower', 1))
  if (items.filter((i) => i.key === 'seat_flower').length > 1) {
    items = [...items.filter((i) => i.key !== 'seat_flower'), item('seat_flower', 2, 2)]
  }
  return items
}

export function isInstantWin(jokersInHand: number, flowers: number[], jokerSetSize: number): string | null {
  if (flowers.length === 8) return 'eight_flowers'
  if (jokersInHand >= 4 && jokerSetSize >= 1) return 'four_jokers'
  return null
}

export function instantScore(kind: string, rules: HouseRules): ScoreResult {
  if (rules.ruleset === 'beginner') return beginnerInstant()
  if (rules.ruleset === 'hk') return hkInstant(rules)
  if (rules.orama) {
    const key = kind === 'eight_flowers' ? 'o_eight_flowers' : 'o_four_jokers'
    return scoreResult([item(key, INSTANT_POINTS)], INSTANT_POINTS, [], { instant: kind })
  }
  const pts = kind === 'eight_flowers' ? rules.values.eight_flowers : rules.values.four_jokers
  return scoreResult([item(kind, pts)], pts, [], { instant: kind })
}

const pongish = (g: Group) => g.type === 'pong' || g.type === 'mpong' || g.type === 'kong'

function scoreGroups(groups: Group[], ctx: WinContext, rules: HouseRules, isSeven: boolean): ScoreItem[] {
  let items: ScoreItem[] = []
  const v = rules.values
  const col = ctx.jokers > 0 ? 0 : 1
  const pat = (key: string) => items.push(item(key, PATTERNS[key][col]))

  items.push(...flowerItems(ctx.flowers, ctx.seat_wind))
  if (ctx.jokers) items.push(item('joker', ctx.jokers, ctx.jokers))
  else if (rules.use_jokers) items.push(item('no_joker', 2))
  const jp = groups.filter((g) => g.type === 'jpair').length
  const jt = groups.filter((g) => g.type === 'jpong').length
  if (jp) items.push(item('joker_pair', 10 * jp, jp))
  if (jt) items.push(item('joker_pong', 20 * jt, jt))

  const sets = groups.filter((g) => g.type !== 'pair' && g.type !== 'jpair')
  const pongKinds = new Set(sets.filter(pongish).map((g) => g.kind))
  const kinds = groups.filter((g) => g.kind >= 0).map((g) => g.kind)
  const suits = new Set(kinds.filter((k) => k < 27).map(suitOf))
  const honors = kinds.some(isHonor)
  const allChows = !isSeven && sets.every((g) => ['chow', 'mchow', 'jpong'].includes(g.type))
  const allPongs = !isSeven && sets.every((g) => ['pong', 'mpong', 'kong', 'jpong'].includes(g.type))
  const bigDragons = [RED_DRAGON, GREEN_DRAGON, WHITE_DRAGON].every((k) => pongKinds.has(k))
  const bigWinds = [27, 28, 29, 30].every((k) => pongKinds.has(k))
  const excluded = new Set<string>()

  if (isSeven) pat('seven_pairs')
  if (suits.size === 1 && !honors) {
    if (allChows) pat('full_flush_chows')
    else if (allPongs) pat('full_flush_pongs')
    else pat('full_flush')
  } else if (!suits.size && honors) {
    pat('all_honors')
    excluded.add('all_pongs')
  } else {
    if (suits.size === 1 && honors) pat('half_flush')
    if (allChows) pat('all_chows')
    if (allPongs && !bigWinds) pat('all_pongs')
  }
  if (bigDragons) {
    pat('big_three_dragons')
    excluded.add('red_dragon').add('green_dragon').add('white_dragon')
  }
  if (bigWinds) {
    pat('big_four_winds')
    excluded.add('prevalent_wind').add('seat_wind').add('all_pongs')
  }
  items = items.filter((i) => !excluded.has(i.key))

  if (!bigWinds) {
    if (pongKinds.has(27 + ctx.prevalent_wind)) items.push(item('prevalent_wind', 1))
    if (pongKinds.has(27 + ctx.seat_wind)) items.push(item('seat_wind', 1))
  }
  if (!bigDragons) {
    if (pongKinds.has(RED_DRAGON)) items.push(item('red_dragon', 2))
    if (pongKinds.has(GREEN_DRAGON)) items.push(item('green_dragon', 1))
    if (pongKinds.has(WHITE_DRAGON)) items.push(item('white_dragon', 1))
  }
  const ek = ctx.melds.filter((m) => m.type === 'kong' && !m.concealed).length
  const ck = ctx.melds.filter((m) => m.type === 'kong' && m.concealed).length
  if (ek) items.push(item('exposed_kong', 3 * ek, ek))
  if (ck) items.push(item('concealed_kong', 6 * ck, ck))

  if (ctx.zimo) items.push(item('zimo', v.zimo))
  if (!isSeven && ctx.melds.every((m) => m.type === 'kong' && m.concealed)) items.push(item('concealed', v.concealed))
  if (ctx.replacement) items.push(item(ctx.replacement_kong ? 'replacement_win' : 'flower_replacement_win', v.replacement_win))
  if (ctx.last_tile) items.push(item('last_tile', v.last_tile))
  if (ctx.robbing_kong) items.push(item('robbing_kong', v.robbing_kong))
  if (ctx.heavenly) items.push(item('heavenly', v.heavenly_earthly))
  if (ctx.earthly) items.push(item('earthly', v.heavenly_earthly))
  return items
}

/** Best score for a structurally complete hand, or null if the hand is not complete. */
export function scoreWin(ctx: WinContext, rules: HouseRules): ScoreResult | null {
  if (rules.orama) return scoreWinOrama(ctx, rules)
  if (rules.ruleset === 'hk') return scoreWinHk(ctx, rules)
  if (rules.ruleset === 'mcr') return scoreWinMcr(ctx, rules)
  if (rules.ruleset === 'beginner') return scoreWinBeginner(ctx, rules)
  const counts = countsFromKinds(ctx.concealed_kinds)
  const cands: [Group[], boolean][] = []
  for (const d of decompositions(counts, ctx.jokers, 4 - ctx.melds.length)) cands.push([[...d, ...meldGroups(ctx.melds)], false])
  if (!ctx.melds.length) {
    const sp = sevenPairs(counts, ctx.jokers)
    if (sp) cands.push([sp, true])
  }
  let best: ScoreResult | null = null
  for (const [groups, isSeven] of cands) {
    const items = scoreGroups(groups, ctx, rules, isSeven)
    const total = sumPoints(items)
    if (best === null || total > best.total) best = scoreResult(items, total, groups)
  }
  if (best && rules.point_cap && best.total > rules.point_cap) {
    best.total = rules.point_cap
    best.capped = true
  }
  return best
}

export const kongPoints = (m: Meld): number => (m.concealed ? 6 : 3)

export function referenceTable(rules: HouseRules): RefRow[] {
  if (rules.orama) return oramaReference(rules)
  if (rules.ruleset === 'hk') return hkReference(rules)
  if (rules.ruleset === 'mcr') return mcrReference()
  if (rules.ruleset === 'beginner') return beginnerReference(rules)
  const v = rules.values
  const row = (key: string, points: string, section: string): RefRow => {
    const [en, local, zh] = NAMES[key]
    return { key, en, local, zh, points, section }
  }
  const jokerRows = [
    row('joker', '+1 each', 'jokers'), row('no_joker', '+2', 'jokers'), row('joker_pair', '+10', 'jokers'),
    row('joker_pong', '+20', 'jokers'), row('four_jokers', `${v.four_jokers} (instant)`, 'jokers'),
  ]
  const rows = [
    row('red_flower', '+1 each', 'flowers'), row('seat_flower', '+1', 'flowers'), row('four_red_flowers', '+7', 'flowers'),
    row('four_black_flowers', '+3', 'flowers'), row('no_flowers', '+2', 'flowers'),
    row('eight_flowers', `${v.eight_flowers} (instant)`, 'flowers'),
    ...(rules.use_jokers ? jokerRows : []),
    row('prevalent_wind', '+1', 'sets'), row('seat_wind', '+1', 'sets'), row('red_dragon', '+2', 'sets'),
    row('green_dragon', '+1', 'sets'), row('white_dragon', '+1', 'sets'), row('exposed_kong', '+3', 'sets'),
    row('concealed_kong', '+6', 'sets'),
    row('zimo', `+${v.zimo}`, 'win'), row('concealed', `+${v.concealed}`, 'win'),
    row('replacement_win', `+${v.replacement_win}`, 'win'), row('flower_replacement_win', `+${v.replacement_win}`, 'win'), row('last_tile', `+${v.last_tile}`, 'win'),
    row('robbing_kong', `+${v.robbing_kong}`, 'win'), row('heavenly', `+${v.heavenly_earthly}`, 'win'),
    row('earthly', `+${v.heavenly_earthly}`, 'win'),
  ]
  for (const [key, [a, b]] of Object.entries(PATTERNS)) rows.push(row(key, rules.use_jokers ? `+${a} / +${b}` : `+${b}`, 'patterns'))
  return rows
}

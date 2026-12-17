/** PB ORAMA "Peraturan Poin 108" point table (ruleset orama108); a port of backend/app/engine/scoring_orama.py. */

import { countsFromKinds, decompositions, sevenPairs, type Group } from './hand'
import type { HouseRules } from './rules'
import { item, meldGroups, scoreResult, sumPoints, type ScoreItem, type ScoreResult, type WinContext } from './stypes'
import { GREEN_DRAGON, RED_DRAGON, WHITE_DRAGON, countOf, flowerNumber, isBlackFlower, isDragon, isHonor, isRedFlower, isWind, suitOf } from './tiles'

export const ORAMA_NAMES: Record<string, [string, string, string]> = {
  o_all_sequences: ['All Chows/Chi', '4 Deret Urut · ORAMA: All Sequences', '平和'],
  o_all_triplets: ['All Pongs', '4 Trio · ORAMA: All Triplets', '碰碰和'],
  o_mixed_flush: ['Half Flush', 'Setengah Seragam · ORAMA: Mixed Flush', '混一色'],
  o_pure_sequence: ['Pure Sequence', 'Urutan Lengkap', '一條龍'],
  o_mixed_terminals: ['Mixed Terminals', 'Campuran Terminal', '混么九'],
  o_small_dragons: ['Small 3 Dragons', 'Tiga Surat Kecil', '小三元'],
  o_seven_pairs: ['Seven Pairs', 'Tujuh Pasangan', '七對'],
  o_all_flush: ['Full Flush', 'Seragam Lengkap · ORAMA: All Flush', '清一色'],
  o_big_dragons: ['Big 3 Dragons', 'Tiga Surat Besar', '大三元'],
  o_all_honors: ['All Honors', 'Semua Angin/Surat', '字一色'],
  o_all_terminals: ['All Terminals', 'Semua Terminal', '清么九'],
  o_small_winds: ['Small 4 Winds', 'Empat Angin Kecil', '小四喜'],
  o_big_winds: ['Big 4 Winds', 'Empat Angin Besar', '大四喜'],
  o_thirteen_orphans: ['13 Orphans', '13 Pusaka', '十三么'],
  o_nine_gates: ['9 Gates', '9 Pintu', '九蓮寶燈'],
  o_all_quads: ['All Quads', 'Semua Kuartet', '十八羅漢'],
  o_zimo: ['Self-Drawn', 'Menang Sendiri · Zi-Mo', '自摸'],
  o_closed: ['Closed Hand', 'Tangan Tertutup', '門清'],
  o_pure_wall: ['Pure Win from Wall', 'Menang dari Dinding Seluruhnya', '門清自摸'],
  o_red_dragon: ['Red Dragon Triplet', 'Trio/Kuartet Surat Merah', '紅中'],
  o_other_dragon: ['Green/White Dragon Triplet', 'Trio/Kuartet Surat Lainnya', '發 · 白'],
  o_round_wind: ['Round Wind Triplet', 'Trio/Kuartet Angin Meja', '圈風'],
  o_seat_wind: ['Seat Wind Triplet', 'Trio/Kuartet Angin Duduk', '門風'],
  o_pair_28: ['Pair of 2s or 8s', 'Pasangan Angka 2 atau 8', '二八將'],
  o_joker: ['Joker', 'Setiap Joker', '金'],
  o_no_joker: ['No Joker', 'Tanpa Joker', '無金'],
  o_joker_pair: ['Pair of Jokers', 'Pasangan Joker', '金對'],
  o_joker_trio: ['Triplet of Jokers', 'Trio Joker', '金刻'],
  o_four_jokers: ['Four Jokers', '4 Joker', '四金'],
  o_red_flower: ['Red Flower', 'Bunga Merah', '紅花'],
  o_seat_flower: ['Seat Flower', 'Bunga Nomor Sesuai Tempat Duduk', '正花'],
  o_four_black: ['Four Black Flowers', '4 Bunga Hitam', '四黑花'],
  o_four_red: ['Four Red Flowers', '4 Bunga Merah', '四紅花'],
  o_eight_flowers: ['Eight Flowers', '8 Bunga Lengkap', '八仙過海'],
  o_clean: ['No Flowers, Dragons or Winds', 'Tanpa Bunga, Tanpa Surat, Tanpa Angin', '無花無字'],
  o_concealed_kong: ['Concealed Quad (direct)', 'Kuartet Tertutup', '暗槓'],
  o_open_kong: ['Open / Promoted Quad (direct)', 'Kuartet Terbuka', '明槓'],
}

/** Main structures (#1-16): [with Joker, without Joker]. */
export const ORAMA_PATTERNS: Record<string, [number, number]> = {
  o_all_sequences: [2, 2],
  o_all_triplets: [3, 3],
  o_mixed_flush: [3, 3],
  o_pure_sequence: [3, 3],
  o_mixed_terminals: [3, 3],
  o_small_dragons: [3, 3],
  o_seven_pairs: [10, 20],
  o_all_flush: [15, 25],
  o_big_dragons: [20, 30],
  o_all_honors: [20, 30],
  o_all_terminals: [20, 30],
  o_small_winds: [25, 35],
  o_big_winds: [30, 40],
  o_thirteen_orphans: [30, 40],
  o_nine_gates: [30, 40],
  o_all_quads: [40, 50],
}
export const INSTANT_POINTS = 10
const ORPHANS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33]
const DRAGONS = [RED_DRAGON, GREEN_DRAGON, WHITE_DRAGON]

export function oramaFlowerItems(flowers: number[], seatWind: number): ScoreItem[] {
  const seatNo = seatWind + 1
  const reds = flowers.filter(isRedFlower)
  const blacks = flowers.filter(isBlackFlower)
  const items: ScoreItem[] = []
  let seat = 0
  if (reds.length === 4) items.push(item('o_four_red', 7))
  else {
    if (reds.length) items.push(item('o_red_flower', reds.length, reds.length))
    seat += reds.some((f) => flowerNumber(f) === seatNo) ? 1 : 0
  }
  if (blacks.length === 4) items.push(item('o_four_black', 3))
  else seat += blacks.some((f) => flowerNumber(f) === seatNo) ? 1 : 0
  if (seat) items.push(item('o_seat_flower', seat, seat))
  return items
}

export function thirteenOrphans(counts: number[], jokers: number): boolean {
  if (counts.some((c, k) => c && !ORPHANS.includes(k))) return false
  if (ORPHANS.some((k) => counts[k] > 2) || ORPHANS.filter((k) => counts[k] === 2).length > 1) return false
  const missing = ORPHANS.filter((k) => counts[k] === 0).length
  return counts.reduce((a, b) => a + b, 0) + jokers === 14 && missing <= jokers
}

export function nineGates(kinds: number[], jokers: number): boolean {
  if (kinds.length + jokers !== 14 || !kinds.length || kinds.some((k) => k >= 27)) return false
  const suits = new Set(kinds.map(suitOf))
  if (suits.size !== 1) return false
  const base = [...suits][0] * 9
  const need = [3, 1, 1, 1, 1, 1, 1, 1, 3]
  let short = 0
  need.forEach((n, r) => (short += Math.max(0, n - countOf(kinds, base + r))))
  return short <= jokers
}

function isTerminalGroup(g: Group): boolean {
  if (g.kind < 0) return true
  if (g.kind >= 27) return false
  if (g.type === 'chow' || g.type === 'mchow') return false
  return g.kind % 9 === 0 || g.kind % 9 === 8
}

function scoreGroups(groups: Group[], ctx: WinContext, rules: HouseRules, shape: string, allKinds: number[]): ScoreItem[] {
  const items: ScoreItem[] = []
  const col = ctx.jokers ? 0 : 1
  const pat = (key: string) => items.push(item(key, ORAMA_PATTERNS[key][col]))
  let kinds = groups.filter((g) => g.kind >= 0).map((g) => g.kind)
  if (shape === 'orphans') kinds = [...ctx.concealed_kinds]
  const suits = new Set(kinds.filter((k) => k < 27).map(suitOf))
  const honors = kinds.some(isHonor)
  const std = shape === 'std'
  const sets = std ? groups.filter((g) => g.type !== 'pair' && g.type !== 'jpair') : []
  const pair = std ? (groups.find((g) => g.type === 'pair' || g.type === 'jpair') ?? null) : null
  const pongKinds = sets.filter((g) => ['pong', 'mpong', 'kong'].includes(g.type) && g.kind >= 0).map((g) => g.kind)
  const dragonPongs = pongKinds.filter(isDragon)
  const windPongs = pongKinds.filter(isWind)
  const excluded = new Set<string>()

  if (shape === 'orphans') pat('o_thirteen_orphans')
  if (shape === 'seven') pat('o_seven_pairs')
  const terminalish = shape !== 'orphans' ? groups.filter((g) => g.kind < 27).every(isTerminalGroup) : true
  if (suits.size && !honors && terminalish && shape !== 'orphans') pat('o_all_terminals')
  else if (suits.size && honors && terminalish && shape !== 'orphans') pat('o_mixed_terminals')
  if (suits.size === 1 && !honors) pat('o_all_flush')
  else if (suits.size === 1 && honors) pat('o_mixed_flush')
  if (!suits.size && honors && shape !== 'orphans') {
    pat('o_all_honors')
    for (const k of ['o_all_triplets', 'o_red_dragon', 'o_other_dragon', 'o_round_wind', 'o_seat_wind']) excluded.add(k)
  }
  if (std) {
    if (sets.every((g) => ['chow', 'mchow', 'jpong'].includes(g.type))) {
      const bad = new Set([27 + ctx.prevalent_wind, 27 + ctx.seat_wind, ...DRAGONS])
      if (pair === null || !bad.has(pair.kind)) pat('o_all_sequences')
    }
    if (sets.every((g) => ['pong', 'mpong', 'kong', 'jpong'].includes(g.type))) pat('o_all_triplets')
    const starts = new Set(sets.filter((g) => g.type === 'chow' || g.type === 'mchow').map((g) => g.kind))
    const wild = sets.filter((g) => g.type === 'jpong').length
    for (const base of [0, 9, 18]) {
      if ([base, base + 3, base + 6].filter((s) => !starts.has(s)).length <= wild) {
        pat('o_pure_sequence')
        break
      }
    }
    const pairDragon = pair !== null && isDragon(pair.kind)
    const pairWind = pair !== null && isWind(pair.kind)
    const nd = new Set(dragonPongs).size
    const nw = new Set(windPongs).size
    if (nd === 3) {
      pat('o_big_dragons')
      excluded.add('o_red_dragon').add('o_other_dragon')
    } else if (nd === 2 && pairDragon) pat('o_small_dragons')
    if (nw === 4) {
      pat('o_big_winds')
      excluded.add('o_all_triplets').add('o_round_wind').add('o_seat_wind')
    } else if (nw === 3 && pairWind) {
      pat('o_small_winds')
      excluded.add('o_round_wind').add('o_seat_wind')
    }
    if (sets.filter((g) => g.type === 'kong').length === 4) {
      pat('o_all_quads')
      excluded.add('o_all_triplets')
    }
  }
  if (nineGates(allKinds, ctx.jokers)) pat('o_nine_gates')

  const closed = ctx.melds.every((m) => m.type === 'kong' && m.concealed)
  if (ctx.zimo && closed) items.push(item('o_pure_wall', 3))
  else if (ctx.zimo) items.push(item('o_zimo', 1))
  else if (closed) items.push(item('o_closed', 1))

  if (pongKinds.includes(RED_DRAGON)) items.push(item('o_red_dragon', 2))
  const others = [GREEN_DRAGON, WHITE_DRAGON].filter((k) => pongKinds.includes(k)).length
  if (others) items.push(item('o_other_dragon', others, others))
  if (pongKinds.includes(27 + ctx.prevalent_wind)) items.push(item('o_round_wind', 1))
  if (pongKinds.includes(27 + ctx.seat_wind)) items.push(item('o_seat_wind', 1))
  if (std && pair !== null && pair.type === 'pair' && pair.kind < 27 && (pair.kind % 9 === 1 || pair.kind % 9 === 7)) {
    items.push(item('o_pair_28', 1))
  }

  const jp = groups.filter((g) => g.type === 'jpair').length
  const jt = groups.filter((g) => g.type === 'jpong').length
  if (std && jp) items.push(item('o_joker_pair', 10 * jp, jp))
  if (std && jt) items.push(item('o_joker_trio', 20 * jt, jt))
  const loose = ctx.jokers - (std ? 2 * jp + 3 * jt : 0)
  if (loose > 0) items.push(item('o_joker', loose, loose))
  if (!ctx.jokers && rules.use_jokers && shape !== 'seven') items.push(item('o_no_joker', 2))

  items.push(...oramaFlowerItems(ctx.flowers, ctx.seat_wind))
  if (!ctx.flowers.length && !honors) items.push(item('o_clean', 2))
  return items.filter((i) => !excluded.has(i.key))
}

export function scoreWinOrama(ctx: WinContext, rules: HouseRules): ScoreResult | null {
  const counts = countsFromKinds(ctx.concealed_kinds)
  const meldKinds: number[] = []
  for (const m of ctx.melds) {
    const ds = m.type === 'chow' ? [0, 1, 2] : m.type === 'kong' ? [0, 0, 0, 0] : [0, 0, 0]
    for (const d of ds) meldKinds.push(m.kind + d)
  }
  const allKinds = [...ctx.concealed_kinds, ...meldKinds]
  const cands: [Group[], string][] = []
  for (const d of decompositions(counts, ctx.jokers, 4 - ctx.melds.length)) cands.push([[...d, ...meldGroups(ctx.melds)], 'std'])
  if (!ctx.melds.length) {
    const sp = sevenPairs(counts, ctx.jokers)
    if (sp) cands.push([sp, 'seven'])
    if (thirteenOrphans(counts, ctx.jokers)) cands.push([[], 'orphans'])
  }
  let best: ScoreResult | null = null
  for (const [groups, shape] of cands) {
    const items = scoreGroups(groups, ctx, rules, shape, allKinds)
    const total = sumPoints(items)
    if (best === null || total > best.total) best = scoreResult(items, total, groups)
  }
  if (best && rules.point_cap && best.total > rules.point_cap) {
    best.total = rules.point_cap
    best.capped = true
  }
  return best
}

export interface RefRow {
  key: string
  en: string
  local: string
  zh: string
  points: string
  section: string
}

export function oramaReference(rules: HouseRules): RefRow[] {
  const row = (key: string, points: string, section: string): RefRow => {
    const [en, local, zh] = ORAMA_NAMES[key]
    return { key, en, local, zh, points, section }
  }
  const rows: RefRow[] = []
  for (const [key, [a, b]] of Object.entries(ORAMA_PATTERNS)) {
    const pts = a === b ? `+${a}` : rules.use_jokers ? `+${a} / +${b}` : `+${b}`
    rows.push(row(key, pts, 'patterns'))
  }
  rows.push(
    row('o_zimo', '+1', 'win'), row('o_closed', '+1', 'win'), row('o_pure_wall', '+3', 'win'),
    row('o_red_dragon', '+2', 'sets'), row('o_other_dragon', '+1', 'sets'), row('o_round_wind', '+1', 'sets'),
    row('o_seat_wind', '+1', 'sets'), row('o_pair_28', '+1', 'sets'), row('o_concealed_kong', '+6', 'sets'),
    row('o_open_kong', '+3', 'sets'),
  )
  if (rules.use_jokers) {
    rows.push(
      row('o_joker', '+1 each', 'jokers'), row('o_no_joker', '+2', 'jokers'), row('o_joker_pair', '+10', 'jokers'),
      row('o_joker_trio', '+20', 'jokers'), row('o_four_jokers', `${INSTANT_POINTS} (instant)`, 'jokers'),
    )
  }
  rows.push(
    row('o_red_flower', '+1 each', 'flowers'), row('o_seat_flower', '+1', 'flowers'), row('o_four_black', '+3', 'flowers'),
    row('o_four_red', '+7', 'flowers'), row('o_eight_flowers', `${INSTANT_POINTS} (instant)`, 'flowers'),
    row('o_clean', '+2', 'flowers'),
  )
  return rows
}

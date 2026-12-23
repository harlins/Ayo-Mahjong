/** Chinese Official mahjong (MCR, 81 fan, ruleset mcr); a port of backend/app/engine/scoring_mcr.py. */

import { countsFromKinds, decompositions, group, needed, sevenPairs, type Group } from './hand'
import type { HouseRules } from './rules'
import type { RefRow } from './scoring_orama'
import { item, meldGroups, scoreResult, sumPoints, type ScoreItem, type ScoreResult, type WinContext } from './stypes'
import { GREEN_DRAGON, NUM_PLAY_KINDS, countOf, isDragon, isWind, suitOf } from './tiles'

export const MCR_FANS: Record<string, [number, string, string, string]> = {
  m_big_four_winds: [88, 'Big Four Winds', 'Empat Angin Besar', '大四喜'],
  m_big_three_dragons: [88, 'Big Three Dragons', 'Tiga Naga Besar', '大三元'],
  m_all_green: [88, 'All Green', 'Semua Hijau', '绿一色'],
  m_nine_gates: [88, 'Nine Gates', 'Sembilan Pintu', '九莲宝灯'],
  m_four_kongs: [88, 'Four Kongs', 'Empat Kong', '四杠'],
  m_seven_shifted_pairs: [88, 'Seven Shifted Pairs', 'Tujuh Pasangan Berurut', '连七对'],
  m_thirteen_orphans: [88, 'Thirteen Orphans', '13 Pusaka', '十三幺'],
  m_all_terminals: [64, 'All Terminals', 'Semua Terminal', '清幺九'],
  m_little_four_winds: [64, 'Little Four Winds', 'Empat Angin Kecil', '小四喜'],
  m_little_three_dragons: [64, 'Little Three Dragons', 'Tiga Naga Kecil', '小三元'],
  m_all_honors: [64, 'All Honors', 'Semua Huruf', '字一色'],
  m_four_concealed_pungs: [64, 'Four Concealed Pongs', 'Empat Trio Tertutup', '四暗刻'],
  m_pure_terminal_chows: [64, 'Pure Terminal Chows', '123+789 Ganda Satu Warna, Pasangan 5', '一色双龙会'],
  m_quadruple_chow: [48, 'Quadruple Chow', 'Empat Deret Kembar', '一色四同顺'],
  m_four_pure_shifted_pungs: [48, 'Four Pure Shifted Pongs', 'Empat Trio Bertingkat', '一色四节高'],
  m_four_pure_shifted_chows: [32, 'Four Pure Shifted Chows', 'Empat Deret Bertingkat', '一色四步高'],
  m_three_kongs: [32, 'Three Kongs', 'Tiga Kong', '三杠'],
  m_all_terminals_and_honors: [32, 'All Terminals and Honors', 'Terminal dan Huruf', '混幺九'],
  m_seven_pairs: [24, 'Seven Pairs', 'Tujuh Pasangan', '七对'],
  m_greater_honors_knitted: [24, 'Greater Honors and Knitted Tiles', '7 Huruf + Ubin Silang Lepas', '七星不靠'],
  m_all_even_pungs: [24, 'All Even Pongs', 'Semua Trio Genap', '全双刻'],
  m_full_flush: [24, 'Full Flush', 'Seragam Lengkap', '清一色'],
  m_pure_triple_chow: [24, 'Pure Triple Chow', 'Tiga Deret Kembar', '一色三同顺'],
  m_pure_shifted_pungs: [24, 'Pure Shifted Pongs', 'Tiga Trio Bertingkat', '一色三节高'],
  m_upper_tiles: [24, 'Upper Tiles', 'Semua 7-8-9', '全大'],
  m_middle_tiles: [24, 'Middle Tiles', 'Semua 4-5-6', '全中'],
  m_lower_tiles: [24, 'Lower Tiles', 'Semua 1-2-3', '全小'],
  m_pure_straight: [16, 'Pure Straight', 'Deret 1-9 Satu Warna', '清龙'],
  m_three_suited_terminal_chows: [16, 'Three-Suited Terminal Chows', '123+789 Dua Warna, Pasangan 5', '三色双龙会'],
  m_pure_shifted_chows: [16, 'Pure Shifted Chows', 'Tiga Deret Bertingkat', '一色三步高'],
  m_all_fives: [16, 'All Fives', 'Semua Lima', '全带五'],
  m_triple_pung: [16, 'Triple Pong', 'Tiga Trio Sama', '三同刻'],
  m_three_concealed_pungs: [16, 'Three Concealed Pongs', 'Tiga Trio Tertutup', '三暗刻'],
  m_lesser_honors_knitted: [12, 'Lesser Honors and Knitted Tiles', 'Huruf dan Ubin Tak Terhubung', '全不靠'],
  m_knitted_straight: [12, 'Knitted Straight', 'Deret 1-9 Silang (147·258·369)', '组合龙'],
  m_upper_four: [12, 'Upper Four', 'Semua 6-9', '大于五'],
  m_lower_four: [12, 'Lower Four', 'Semua 1-4', '小于五'],
  m_big_three_winds: [12, 'Big Three Winds', 'Tiga Trio Angin', '三风刻'],
  m_mixed_straight: [8, 'Mixed Straight', 'Deret 1-9 Tiga Warna', '花龙'],
  m_reversible_tiles: [8, 'Reversible Tiles', 'Ubin Simetris', '推不倒'],
  m_mixed_triple_chow: [8, 'Mixed Triple Chow', 'Tiga Deret Tiga Warna', '三色三同顺'],
  m_mixed_shifted_pungs: [8, 'Mixed Shifted Pongs', 'Trio Bertingkat Tiga Warna', '三色三节高'],
  m_chicken_hand: [8, 'Chicken Hand', 'Tangan Ayam', '无番和'],
  m_last_tile_draw: [8, 'Last Tile Draw', 'Tarikan Terakhir', '妙手回春'],
  m_last_tile_claim: [8, 'Last Tile Claim', 'Buangan Terakhir', '海底捞月'],
  m_out_with_replacement: [8, 'Out with Replacement Tile', 'Menang dari Ubin Pengganti Kong', '杠上开花'],
  m_robbing_the_kong: [8, 'Robbing the Kong', 'Merebut Kong', '抢杠和'],
  m_two_concealed_kongs: [8, 'Two Concealed Kongs', 'Dua Kong Tertutup', '双暗杠'],
  m_all_pungs: [6, 'All Pongs', 'Semua Trio', '碰碰和'],
  m_half_flush: [6, 'Half Flush', 'Setengah Seragam', '混一色'],
  m_mixed_shifted_chows: [6, 'Mixed Shifted Chows', 'Deret Bertingkat Tiga Warna', '三色三步高'],
  m_all_types: [6, 'All Types', 'Lima Jenis', '五门齐'],
  m_melded_hand: [6, 'Melded Hand', 'Semua dari Lawan', '全求人'],
  m_two_dragon_pungs: [6, 'Two Dragon Pongs', 'Dua Trio Naga', '双箭刻'],
  m_melded_concealed_kong: [6, 'Melded and Concealed Kong', 'Kong Terbuka + Tertutup', '明暗杠'],
  m_outside_hand: [4, 'Outside Hand', 'Tiap Set Ada Terminal/Huruf', '全带幺'],
  m_fully_concealed: [4, 'Fully Concealed Hand', 'Tertutup dan Tarikan Sendiri', '不求人'],
  m_two_melded_kongs: [4, 'Two Melded Kongs', 'Dua Kong Terbuka', '双明杠'],
  m_last_tile: [4, 'Last Tile', 'Ubin Terakhir dari Jenisnya', '和绝张'],
  m_dragon_pung: [2, 'Dragon Pong', 'Trio Naga', '箭刻'],
  m_prevalent_wind: [2, 'Prevalent Wind', 'Angin Meja', '圈风刻'],
  m_seat_wind: [2, 'Seat Wind', 'Angin Kursi', '门风刻'],
  m_concealed_hand: [2, 'Concealed Hand', 'Tangan Tertutup', '门前清'],
  m_all_chows: [2, 'All Chows/Chi', 'Semua Deret', '平和'],
  m_tile_hog: [2, 'Tile Hog', 'Empat Ubin Sama', '四归一'],
  m_double_pung: [2, 'Double Pong', 'Dua Trio Sama', '双同刻'],
  m_two_concealed_pungs: [2, 'Two Concealed Pongs', 'Dua Trio Tertutup', '双暗刻'],
  m_concealed_kong: [2, 'Concealed Kong', 'Kong Tertutup', '暗杠'],
  m_all_simples: [2, 'All Simples', 'Semua Angka Tengah', '断幺'],
  m_pure_double_chow: [1, 'Pure Double Chow', 'Deret Kembar', '一般高'],
  m_mixed_double_chow: [1, 'Mixed Double Chow', 'Deret Kembar Dua Warna', '喜相逢'],
  m_short_straight: [1, 'Short Straight', 'Deret Sambung 6 Ubin', '连六'],
  m_two_terminal_chows: [1, 'Two Terminal Chows', 'Deret Ujung 123+789', '老少副'],
  m_pung_terminals_honors: [1, 'Pong of Terminals or Honors', 'Trio Terminal/Angin', '幺九刻'],
  m_melded_kong: [1, 'Melded Kong', 'Kong Terbuka', '明杠'],
  m_one_voided_suit: [1, 'One Voided Suit', 'Kurang Satu Jenis', '缺一门'],
  m_no_honors: [1, 'No Honors', 'Tanpa Huruf', '无字'],
  m_edge_wait: [1, 'Edge Wait', 'Menunggu di Ujung', '边张'],
  m_closed_wait: [1, 'Closed Wait', 'Menunggu di Tengah', '坎张'],
  m_single_wait: [1, 'Single Wait', 'Menunggu Pasangan', '单钓将'],
  m_self_drawn: [1, 'Self-Drawn', 'Tarikan Sendiri', '自摸'],
  m_flower: [1, 'Flower Tiles', 'Bunga', '花牌'],
}
export const MCR_NAMES: Record<string, [string, string, string]> = Object.fromEntries(
  Object.entries(MCR_FANS).map(([k, [, en, local, zh]]) => [k, [en, local, zh]]),
)
const P = (k: string) => MCR_FANS[k][0]

/** Non-repeat principle: a fan here means the listed ones are implied and not scored (WMCC, Mahjong Competition
 * Rules, 2006, section 3.9 and the fan explanations). */
const EXCLUDES: Record<string, string[]> = {
  m_big_four_winds: ['m_big_three_winds', 'm_all_pungs', 'm_seat_wind', 'm_prevalent_wind', 'm_little_four_winds'],
  m_big_three_dragons: ['m_two_dragon_pungs', 'm_dragon_pung', 'm_little_three_dragons'],
  m_all_green: ['m_half_flush', 'm_one_voided_suit'],
  m_nine_gates: ['m_full_flush', 'm_concealed_hand', 'm_no_honors', 'm_one_voided_suit', 'm_pung_terminals_honors', 'm_two_concealed_pungs'],
  m_four_kongs: ['m_three_kongs', 'm_two_melded_kongs', 'm_two_concealed_kongs', 'm_melded_kong', 'm_concealed_kong', 'm_melded_concealed_kong', 'm_all_pungs', 'm_single_wait'],
  m_seven_shifted_pairs: ['m_seven_pairs', 'm_full_flush', 'm_concealed_hand', 'm_single_wait', 'm_no_honors', 'm_one_voided_suit'],
  m_thirteen_orphans: ['m_all_types', 'm_concealed_hand', 'm_single_wait'],
  m_all_terminals: ['m_all_pungs', 'm_outside_hand', 'm_no_honors', 'm_all_terminals_and_honors'],
  m_little_four_winds: ['m_big_three_winds'],
  m_little_three_dragons: ['m_two_dragon_pungs', 'm_dragon_pung'],
  m_all_honors: ['m_all_pungs', 'm_outside_hand', 'm_all_terminals_and_honors'],
  m_four_concealed_pungs: ['m_all_pungs', 'm_three_concealed_pungs', 'm_two_concealed_pungs', 'm_concealed_hand'],
  m_pure_terminal_chows: ['m_seven_pairs', 'm_full_flush', 'm_all_chows', 'm_pure_double_chow', 'm_two_terminal_chows', 'm_no_honors', 'm_one_voided_suit'],
  m_quadruple_chow: ['m_pure_shifted_pungs', 'm_tile_hog', 'm_pure_double_chow'],
  m_three_kongs: ['m_two_melded_kongs', 'm_two_concealed_kongs', 'm_melded_kong', 'm_concealed_kong', 'm_melded_concealed_kong'],
  m_all_terminals_and_honors: ['m_all_pungs', 'm_outside_hand'],
  m_seven_pairs: ['m_concealed_hand', 'm_single_wait'],
  m_greater_honors_knitted: ['m_lesser_honors_knitted', 'm_all_types', 'm_concealed_hand', 'm_single_wait'],
  m_all_even_pungs: ['m_all_pungs', 'm_all_simples', 'm_no_honors'],
  m_full_flush: ['m_no_honors', 'm_one_voided_suit'],
  m_upper_tiles: ['m_upper_four', 'm_no_honors'],
  m_middle_tiles: ['m_all_simples', 'm_no_honors'],
  m_lower_tiles: ['m_lower_four', 'm_no_honors'],
  m_three_suited_terminal_chows: ['m_all_chows', 'm_no_honors', 'm_two_terminal_chows', 'm_mixed_double_chow', 'm_pure_double_chow'],
  m_all_fives: ['m_all_simples', 'm_no_honors'],
  m_three_concealed_pungs: ['m_two_concealed_pungs'],
  m_lesser_honors_knitted: ['m_concealed_hand', 'm_all_types', 'm_single_wait'],
  m_upper_four: ['m_no_honors'],
  m_lower_four: ['m_no_honors'],
  m_reversible_tiles: ['m_one_voided_suit'],
  m_last_tile_draw: ['m_self_drawn'],
  m_out_with_replacement: ['m_self_drawn'],
  m_robbing_the_kong: ['m_last_tile'],
  m_two_concealed_kongs: ['m_concealed_kong', 'm_two_concealed_pungs'],
  m_half_flush: ['m_one_voided_suit'],
  m_melded_hand: ['m_single_wait'],
  m_two_dragon_pungs: ['m_dragon_pung'],
  m_melded_concealed_kong: ['m_melded_kong', 'm_concealed_kong'],
  m_fully_concealed: ['m_self_drawn', 'm_concealed_hand'],
  m_two_melded_kongs: ['m_melded_kong'],
  m_all_chows: ['m_no_honors'],
  m_all_simples: ['m_no_honors'],
}

const ORPHANS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33]
const GREEN = new Set([19, 20, 21, 23, 25, GREEN_DRAGON])
const REVERSIBLE = new Set([9, 10, 11, 12, 13, 16, 17, 19, 21, 22, 23, 25, 26, 33])

function combinations<T>(xs: T[], r: number): T[][] {
  const out: T[][] = []
  const rec = (start: number, acc: T[]) => {
    if (acc.length === r) {
      out.push([...acc])
      return
    }
    for (let i = start; i < xs.length; i++) {
      acc.push(xs[i])
      rec(i + 1, acc)
      acc.pop()
    }
  }
  rec(0, [])
  return out
}

function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs]
  const out: T[][] = []
  xs.forEach((x, i) => {
    for (const p of permutations([...xs.slice(0, i), ...xs.slice(i + 1)])) out.push([x, ...p])
  })
  return out
}

const total = (c: number[]) => c.reduce((a, b) => a + b, 0)

function thirteen(counts: number[]): boolean {
  return ORPHANS.every((k) => counts[k] >= 1) && ORPHANS.reduce((a, k) => a + counts[k], 0) === 14 && total(counts) === 14
}

/** The six knitted straights: suit s takes ranks o, o+3, o+6 with a different offset o per suit. */
export const KNITTED_STRAIGHTS: number[][] = permutations([0, 1, 2]).map((offs) =>
  offs.flatMap((o, s) => [0, 1, 2].map((i) => s * 9 + o + 3 * i)),
)

function honorsKnitted(counts: number[]): number[] | null {
  if (total(counts) !== 14 || counts.some((c) => c > 1)) return null
  const tiles = counts.map((c, k) => (c ? k : -1)).filter((k) => k >= 0)
  for (const ks of KNITTED_STRAIGHTS) {
    const allowed = new Set(ks)
    if (tiles.every((k) => k >= 27 || allowed.has(k))) return ks
  }
  return null
}

function complete(counts: number[], nMelds: number): boolean {
  const sets = 4 - nMelds
  if (needed(counts, 0, sets, sets === 4) === 0) return true
  if (nMelds === 0 && (thirteen(counts) || honorsKnitted(counts))) return true
  return knittedReadings(counts, nMelds).length > 0
}

function knittedReadings(counts: number[], nMelds: number): Group[][] {
  if (nMelds > 1) return []
  const out: Group[][] = []
  for (const ks of KNITTED_STRAIGHTS) {
    if (ks.every((k) => counts[k] >= 1)) {
      const rest = [...counts]
      for (const k of ks) rest[k] -= 1
      out.push(...decompositions(rest, 0, 1 - nMelds))
    }
  }
  return out
}

/** Tile kinds that complete this 13-tile (minus melds) hand. */
export function waits(hand13: number[], nMelds: number): number[] {
  const out: number[] = []
  for (let k = 0; k < NUM_PLAY_KINDS; k++) {
    if (hand13[k] >= 4) continue
    hand13[k] += 1
    if (complete(hand13, nMelds)) out.push(k)
    hand13[k] -= 1
  }
  return out
}

// ------------------------------------------------------------------ set combinations (account once)

type SetT = [string, number] // [chow | pung, kind]
type Cand = [string, number[]]

function comboCandidates(sets: SetT[]): Cand[] {
  const chows = sets.map((s, i) => (s[0] === 'chow' ? i : -1)).filter((i) => i >= 0)
  const pungs = sets.map((s, i) => (s[0] === 'pung' && s[1] < 27 ? i : -1)).filter((i) => i >= 0)
  const out: Cand[] = []
  const suit = (i: number) => Math.floor(sets[i][1] / 9)
  const rank = (i: number) => sets[i][1] % 9
  const sortN = (xs: number[]) => [...xs].sort((a, b) => a - b)
  const eq = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i])
  const run = (rs: number[]) => eq(rs, rs.map((_, i) => rs[0] + i))

  for (const c of combinations(chows, 4)) {
    if (new Set(c.map(suit)).size === 1) {
      const rs = sortN(c.map(rank))
      if (new Set(rs).size === 1) out.push(['m_quadruple_chow', c])
      else if (rs[1] - rs[0] === rs[2] - rs[1] && rs[2] - rs[1] === rs[3] - rs[2] && [1, 2].includes(rs[1] - rs[0])) {
        out.push(['m_four_pure_shifted_chows', c])
      }
    }
  }
  for (const c of combinations(chows, 3)) {
    const su = new Set(c.map(suit))
    const rs = sortN(c.map(rank))
    if (su.size === 1) {
      if (new Set(rs).size === 1) out.push(['m_pure_triple_chow', c])
      else if (eq(rs, [0, 3, 6])) out.push(['m_pure_straight', c])
      else if (rs[1] - rs[0] === rs[2] - rs[1] && [1, 2].includes(rs[1] - rs[0])) out.push(['m_pure_shifted_chows', c])
    } else if (su.size === 3) {
      const r = sortN(c.map(rank))
      if (eq(r, [0, 3, 6])) out.push(['m_mixed_straight', c])
      else if (new Set(r).size === 1) out.push(['m_mixed_triple_chow', c])
      else if (r[1] - r[0] === 1 && r[2] - r[1] === 1) out.push(['m_mixed_shifted_chows', c])
    }
  }
  for (const [a, b] of combinations(chows, 2)) {
    if (suit(a) === suit(b)) {
      const d = Math.abs(rank(a) - rank(b))
      if (d === 0) out.push(['m_pure_double_chow', [a, b]])
      else if (d === 3) out.push(['m_short_straight', [a, b]])
      else if (d === 6) out.push(['m_two_terminal_chows', [a, b]])
    } else if (rank(a) === rank(b)) out.push(['m_mixed_double_chow', [a, b]])
  }
  for (const c of combinations(pungs, 4)) {
    const rs = sortN(c.map(rank))
    if (new Set(c.map(suit)).size === 1 && run(rs)) out.push(['m_four_pure_shifted_pungs', c])
  }
  for (const c of combinations(pungs, 3)) {
    const su = new Set(c.map(suit))
    const rs = sortN(c.map(rank))
    if (su.size === 1 && run(rs)) out.push(['m_pure_shifted_pungs', c])
    else if (su.size === 3 && new Set(rs).size === 1) out.push(['m_triple_pung', c])
    else if (su.size === 3 && run(rs)) out.push(['m_mixed_shifted_pungs', c])
  }
  for (const [a, b] of combinations(pungs, 2)) {
    if (suit(a) !== suit(b) && rank(a) === rank(b)) out.push(['m_double_pung', [a, b]])
  }
  return out
}

function find(parent: number[], x: number): number {
  while (parent[x] !== x) {
    parent[x] = parent[parent[x]]
    x = parent[x]
  }
  return x
}

/** Highest-scoring choice of combination fans whose links between sets form no cycle. */
function bestCombos(cands: Cand[]): string[] {
  let best: [number, string[]] = [0, []]
  const idx = cands.map((_, i) => i)
  for (let r = 1; r <= Math.min(3, cands.length); r++) {
    for (const pick of combinations(idx, r)) {
      const parent = [0, 1, 2, 3]
      let ok = true
      for (const p of pick) {
        const roots = cands[p][1].map((i) => find(parent, i))
        if (new Set(roots).size !== roots.length) {
          ok = false
          break
        }
        for (const x of roots.slice(1)) parent[x] = roots[0]
      }
      if (!ok) continue
      const pts = pick.reduce((a, p) => a + P(cands[p][0]), 0)
      if (pts > best[0]) best = [pts, pick.map((p) => cands[p][0])]
    }
  }
  return best[1]
}

// ------------------------------------------------------------------ one reading

type Fans = Map<string, number>

function tileFans(kinds: number[], fans: Fans): void {
  const suits = new Set(kinds.filter((k) => k < 27).map(suitOf))
  const honors = kinds.filter((k) => k >= 27)
  const nums = kinds.filter((k) => k < 27).map((k) => k % 9)
  if (suits.size && !honors.length && suits.size === 1) fans.set('m_full_flush', 1)
  else if (suits.size === 1 && honors.length) fans.set('m_half_flush', 1)
  if (suits.size === 2) fans.set('m_one_voided_suit', 1)
  if (!honors.length) fans.set('m_no_honors', 1)
  if (!honors.length && nums.every((r) => r >= 1 && r <= 7)) fans.set('m_all_simples', 1)
  if (honors.length && !suits.size) fans.set('m_all_honors', 1)
  if (suits.size && !honors.length && nums.every((r) => r === 0 || r === 8)) fans.set('m_all_terminals', 1)
  if (suits.size && honors.length && nums.every((r) => r === 0 || r === 8)) fans.set('m_all_terminals_and_honors', 1)
  if (kinds.every((k) => GREEN.has(k))) fans.set('m_all_green', 1)
  if (kinds.every((k) => REVERSIBLE.has(k))) fans.set('m_reversible_tiles', 1)
  if (!honors.length) {
    if (nums.every((r) => r >= 6)) fans.set('m_upper_tiles', 1)
    else if (nums.every((r) => r >= 3 && r <= 5)) fans.set('m_middle_tiles', 1)
    else if (nums.every((r) => r <= 2)) fans.set('m_lower_tiles', 1)
    else if (nums.every((r) => r >= 5)) fans.set('m_upper_four', 1)
    else if (nums.every((r) => r <= 3)) fans.set('m_lower_four', 1)
  }
  const types = new Set<string>([...suits].map(String))
  if (honors.some(isWind)) types.add('w')
  if (honors.some(isDragon)) types.add('d')
  if (types.size === 5) fans.set('m_all_types', 1)
}

function hogs(kindsNoKong: number[]): number {
  return [...new Set(kindsNoKong)].filter((k) => countOf(kindsNoKong, k) === 4).length
}

function winFans(ctx: WinContext, fans: Fans, openMelds: boolean): void {
  if (ctx.zimo) {
    fans.set('m_self_drawn', 1)
    if (!openMelds) fans.set('m_fully_concealed', 1)
  } else if (!openMelds) fans.set('m_concealed_hand', 1)
  if (ctx.zimo && ctx.last_tile) fans.set('m_last_tile_draw', 1)
  if (!ctx.zimo && ctx.last_discard) fans.set('m_last_tile_claim', 1)
  if (ctx.zimo && ctx.replacement_kong) fans.set('m_out_with_replacement', 1)
  if (ctx.robbing_kong) fans.set('m_robbing_the_kong', 1)
  if (ctx.win_visible >= 3) fans.set('m_last_tile', 1)
}

/** Sort keys by points, highest first; ties keep insertion order (Python's stable sort). */
const byPoints = (keys: string[]) => keys.map((k, i) => [k, i] as const).sort((a, b) => P(b[0]) - P(a[0]) || a[1] - b[1]).map((x) => x[0])

function finish(fans: Fans, flowers: number): [ScoreItem[], number] {
  const removed = new Set<string>()
  for (const key of byPoints([...fans.keys()])) {
    if (removed.has(key)) continue
    for (const x of EXCLUDES[key] ?? []) if (x !== key) removed.add(x)
  }
  const kept = new Map<string, number>()
  for (const [k, c] of fans) if (!removed.has(k) && c > 0) kept.set(k, c)
  if (!kept.size) kept.set('m_chicken_hand', 1)
  const items = byPoints([...kept.keys()]).map((k) => item(k, P(k) * kept.get(k)!, kept.get(k)!))
  const base = sumPoints(items)
  if (flowers) items.push(item('m_flower', P('m_flower') * flowers, flowers))
  return [items, base]
}

const hasFive = (t: string, k: number) => {
  if (k >= 27) return false
  const r = k % 9
  return t === 'pung' ? r === 4 : r <= 4 && 4 <= r + 2
}
const outside = (t: string, k: number) => {
  if (k >= 27) return true
  const r = k % 9
  return t === 'pung' ? r === 0 || r === 8 : r === 0 || r === 6
}

/** The hand waited with exactly 1112345678999 of one suit (the nine-sided wait): the same 14 tiles reached from
 * another wait are only a Full Flush. */
function nineGatesKinds(kinds: number[], winKind: number | null): boolean {
  if (kinds.length !== 14 || winKind === null || kinds.some((k) => k >= 27) || new Set(kinds.map((k) => Math.floor(k / 9))).size !== 1) return false
  const base = Math.floor(kinds[0] / 9) * 9
  const need = [3, 1, 1, 1, 1, 1, 1, 1, 3]
  return need.every((n, r) => countOf(kinds, base + r) - (winKind === base + r ? 1 : 0) === n)
}

function scoreStd(groups: Group[], ctx: WinContext, role: number | null, singleWaitKind: boolean, knitted = false): [ScoreItem[], number] {
  const fans: Fans = new Map()
  const sets: SetT[] = []
  const pair = groups.find((g) => g.type === 'pair')!
  let concealedPungs = 0
  let meldedKongs = 0
  let concealedKongs = 0
  const kinds: number[] = []
  const kindsNoKong: number[] = []
  const openMelds = ctx.melds.some((m) => m.type !== 'kong' || !m.concealed)
  groups.forEach((g, i) => {
    if (g.type === 'pair') {
      kinds.push(g.kind, g.kind)
      kindsNoKong.push(g.kind, g.kind)
      return
    }
    if (g.type === 'chow' || g.type === 'mchow') {
      sets.push(['chow', g.kind])
      kinds.push(g.kind, g.kind + 1, g.kind + 2)
      kindsNoKong.push(g.kind, g.kind + 1, g.kind + 2)
      return
    }
    sets.push(['pung', g.kind])
    if (g.type === 'kong') {
      kinds.push(g.kind, g.kind, g.kind, g.kind)
      if (g.concealed) {
        concealedKongs += 1
        concealedPungs += 1
      } else meldedKongs += 1
    } else {
      kinds.push(g.kind, g.kind, g.kind)
      kindsNoKong.push(g.kind, g.kind, g.kind)
      if (g.type === 'pong' && !(!ctx.zimo && role === i)) concealedPungs += 1
    }
  })
  if (knitted) {
    fans.set('m_knitted_straight', 1)
    kinds.push(...(ctx.knitted ?? []))
    kindsNoKong.push(...(ctx.knitted ?? []))
  }
  tileFans(kinds, fans)

  const pungKinds = sets.filter((s) => s[0] === 'pung').map((s) => s[1])
  const chowCount = sets.filter((s) => s[0] === 'chow').length + (knitted ? 3 : 0)
  if (pungKinds.length === 4) fans.set('m_all_pungs', 1)
  if (chowCount === 4 && pair.kind < 27) fans.set('m_all_chows', 1)
  const winds = pungKinds.filter(isWind)
  const dragons = pungKinds.filter(isDragon)
  if (winds.length === 4) fans.set('m_big_four_winds', 1)
  else if (winds.length === 3 && isWind(pair.kind)) fans.set('m_little_four_winds', 1)
  else if (winds.length === 3) fans.set('m_big_three_winds', 1)
  if (dragons.length === 3) fans.set('m_big_three_dragons', 1)
  else if (dragons.length === 2 && isDragon(pair.kind)) fans.set('m_little_three_dragons', 1)
  else if (dragons.length === 2) fans.set('m_two_dragon_pungs', 1)
  else if (dragons.length === 1) fans.set('m_dragon_pung', 1)
  const prev = 27 + ctx.prevalent_wind
  const seat = 27 + ctx.seat_wind
  if (pungKinds.includes(prev)) fans.set('m_prevalent_wind', 1)
  if (pungKinds.includes(seat)) fans.set('m_seat_wind', 1)
  const windPattern = winds.length >= 3
  let pth = pungKinds.filter((k) => k < 27 && (k % 9 === 0 || k % 9 === 8)).length
  pth += winds.filter((k) => k !== prev && k !== seat && !windPattern).length
  if (pth && !['m_all_terminals', 'm_all_honors', 'm_all_terminals_and_honors'].some((f) => fans.has(f))) {
    fans.set('m_pung_terminals_honors', pth)
  }
  if (pungKinds.length === 4 && pair.kind < 27 && [...pungKinds, pair.kind].every((k) => k < 27 && [1, 3, 5, 7].includes(k % 9))) {
    fans.set('m_all_even_pungs', 1)
  }
  if (sets.every(([t, k]) => hasFive(t, k)) && pair.kind < 27 && pair.kind % 9 === 4 && !knitted) fans.set('m_all_fives', 1)
  if (!knitted && sets.every(([t, k]) => outside(t, k)) && (pair.kind >= 27 || pair.kind % 9 === 0 || pair.kind % 9 === 8)) {
    fans.set('m_outside_hand', 1)
  }
  const chows = sets.filter((s) => s[0] === 'chow').map((s) => s[1]).sort((a, b) => a - b)
  if (
    chows.length === 4 && new Set(chows.map((k) => Math.floor(k / 9))).size === 1 &&
    chows.map((k) => k % 9).join(',') === '0,0,6,6' && pair.kind === Math.floor(chows[0] / 9) * 9 + 4
  ) fans.set('m_pure_terminal_chows', 1)
  if (chows.length === 4 && pair.kind < 27 && pair.kind % 9 === 4) {
    const suitsOf = new Set(chows.map((k) => Math.floor(k / 9)))
    const bySuit = [...suitsOf].map((s) => chows.filter((k) => Math.floor(k / 9) === s).map((k) => k % 9).sort((a, b) => a - b).join(','))
    if (suitsOf.size === 2 && bySuit.every((v) => v === '0,6') && !suitsOf.has(Math.floor(pair.kind / 9))) {
      fans.set('m_three_suited_terminal_chows', 1)
    }
  }
  if (!ctx.melds.length && nineGatesKinds(kinds, ctx.win_kind)) fans.set('m_nine_gates', 1)
  const nK = meldedKongs + concealedKongs
  if (nK === 4) fans.set('m_four_kongs', 1)
  else if (nK === 3) fans.set('m_three_kongs', 1)
  else if (nK === 2) {
    if (concealedKongs === 2) fans.set('m_two_concealed_kongs', 1)
    else if (concealedKongs === 1) fans.set('m_melded_concealed_kong', 1)
    else fans.set('m_two_melded_kongs', 1)
  } else if (concealedKongs) fans.set('m_concealed_kong', 1)
  else if (meldedKongs) fans.set('m_melded_kong', 1)
  if (concealedPungs === 4) fans.set('m_four_concealed_pungs', 1)
  else if (concealedPungs === 3) fans.set('m_three_concealed_pungs', 1)
  else if (concealedPungs === 2) fans.set('m_two_concealed_pungs', 1)
  const h = hogs(kindsNoKong)
  if (h) fans.set('m_tile_hog', h)
  if (!ctx.zimo && ctx.melds.length === 4 && ctx.melds.every((m) => !(m.type === 'kong' && m.concealed))) fans.set('m_melded_hand', 1)
  winFans(ctx, fans, openMelds)
  if (singleWaitKind && role !== null && ctx.win_kind !== null) {
    const g = groups[role]
    const w = ctx.win_kind
    if (g.type === 'pair') fans.set('m_single_wait', 1)
    else if (g.type === 'chow') {
      const pos = w - g.kind
      if (pos === 1) fans.set('m_closed_wait', 1)
      else if ((pos === 2 && g.kind % 9 === 0) || (pos === 0 && g.kind % 9 === 6)) fans.set('m_edge_wait', 1)
    }
  }
  const banned = new Set<string>()
  for (const f of fans.keys()) for (const x of EXCLUDES[f] ?? []) banned.add(x)
  const cands = comboCandidates(sets).filter((c) => !banned.has(c[0]))
  for (const key of bestCombos(cands)) fans.set(key, (fans.get(key) ?? 0) + 1)
  return finish(fans, ctx.flowers.length)
}

function scoreSpecial(kinds: number[], ctx: WinContext, main: string): [ScoreItem[], number] {
  const fans: Fans = new Map([[main, 1]])
  if (main === 'm_seven_pairs' || main === 'm_seven_shifted_pairs') {
    tileFans(kinds, fans)
    const h = [...new Set(kinds)].filter((k) => countOf(kinds, k) === 4).length
    if (h) fans.set('m_tile_hog', h)
  } else if (main === 'm_lesser_honors_knitted' || main === 'm_greater_honors_knitted') {
    if (kinds.filter((k) => k < 27).length === 9) fans.set('m_knitted_straight', 1)
  }
  winFans(ctx, fans, false)
  return finish(fans, ctx.flowers.length)
}

function contains(g: Group, k: number): boolean {
  if (g.type === 'chow') return g.kind <= k && k <= g.kind + 2 && Math.floor(k / 9) === Math.floor(g.kind / 9) && k < 27
  return g.kind === k
}

export function scoreWinMcr(ctx: WinContext, _rules: HouseRules): ScoreResult | null {
  void _rules
  const counts = countsFromKinds(ctx.concealed_kinds)
  if (total(counts) + 3 * ctx.melds.length !== 14) return null
  const w = ctx.win_kind
  let single = false
  if (w !== null) {
    const h13 = [...counts]
    h13[w] -= 1
    single = waits(h13, ctx.melds.length).length === 1
  }
  let best: ScoreResult | null = null
  const consider = (items: ScoreItem[], base: number, groups: Group[]) => {
    const t = sumPoints(items)
    const b0 = best?.min_total ?? 0
    if (best === null || base > b0 || (base === b0 && t > best.total)) best = scoreResult(items, t, groups, { min_total: base })
  }
  const melds = meldGroups(ctx.melds)
  for (const d of decompositions(counts, 0, 4 - ctx.melds.length)) {
    const groups = [...d, ...melds]
    let roles: (number | null)[] = d.map((g, i) => (w !== null && contains(g, w) ? i : -1)).filter((i) => i >= 0)
    if (!roles.length) roles = [null]
    for (const role of roles) {
      const [items, base] = scoreStd(groups, ctx, role, single)
      consider(items, base, groups)
    }
  }
  for (const d of knittedReadings(counts, ctx.melds.length)) {
    const ks = KNITTED_STRAIGHTS.find((k) => k.every((x) => counts[x] >= 1))!
    const kctx = { ...ctx, knitted: [...ks] }
    const groups = [...d, ...melds]
    let roles: (number | null)[] = d.map((g, i) => (w !== null && contains(g, w) && !ks.includes(w) ? i : -1)).filter((i) => i >= 0)
    if (!roles.length) roles = [null]
    for (const role of roles) {
      const [items, base] = scoreStd(groups, kctx, role, single, true)
      consider(items, base, groups)
    }
  }
  if (!ctx.melds.length) {
    const kinds = [...ctx.concealed_kinds]
    const sp = sevenPairs(counts, 0)
    if (sp) {
      const pk = sp.map((g) => g.kind).sort((a, b) => a - b)
      const shifted = new Set(pk).size === 7 && pk.every((k) => k < 27) && new Set(pk.map((k) => Math.floor(k / 9))).size === 1 && pk[6] - pk[0] === 6
      const [items, base] = scoreSpecial(kinds, ctx, shifted ? 'm_seven_shifted_pairs' : 'm_seven_pairs')
      consider(items, base, sp)
    }
    if (thirteen(counts)) {
      const [items, base] = scoreSpecial(kinds, ctx, 'm_thirteen_orphans')
      consider(items, base, [])
    }
    if (honorsKnitted(counts)) {
      const greater = [27, 28, 29, 30, 31, 32, 33].every((k) => counts[k])
      const [items, base] = scoreSpecial(kinds, ctx, greater ? 'm_greater_honors_knitted' : 'm_lesser_honors_knitted')
      consider(items, base, [])
    }
  }
  return best
}

export function mcrReference(): RefRow[] {
  return Object.entries(MCR_FANS).map(([key, [pts, en, local, zh]]) => ({
    key, en, local, zh, points: key !== 'm_flower' ? `+${pts}` : '+1 each', section: `pts${pts}`,
  }))
}

export { group }

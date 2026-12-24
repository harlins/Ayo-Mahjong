// Example hands for the points reference: click a row to see a hand that scores it. Every example is scored by
// the TypeScript engine (src/engine) when shown, and src/engine/__tests__/examples.test.ts checks that each one
// really earns its own item under its table.
//
// Notation: a hand is a list of groups, tiles by code (1M-9M characters, 1P-9P dots, 1S-9S bamboo, E S W N,
// RD GD WD, RF1-4 / BF1-4 flowers, J = a Joker). Group prefixes: * = part of the pattern (highlighted),
// ~ = exposed (claimed) set, # = concealed kong. The winning tile is the last tile of the last concealed group
// unless `win` says otherwise. Seat wind South, round wind East unless set.

import { HouseRules } from './engine/rules'
import { instantScore, itemDict, scoreWin } from './engine/scoring'
import { meld, qualifying, winContext, type Meld, type ScoreItem, type WinContext } from './engine/stypes'
import { CODE_TO_KIND } from './engine/tiles'

export interface Example {
  g: string[]
  win?: string
  fl?: string[]
  seat?: number
  prev?: number
  /** win conditions (zimo, last tile, ...) */
  f?: Partial<WinContext>
  /** short explanation (Indonesian) shown under the tiles */
  note?: string
  /** an instant win: scored by its fixed value, not as a hand */
  instant?: 'eight_flowers' | 'four_jokers'
  /** paid outside the hand score (ORAMA direct Kong points): shown, not part of the example's score */
  direct?: boolean
}

// ------------------------------------------------------------------ shared shapes
const BASE = ['2M 3M 4M', '6M 7M 8M', '5P 6P 7P', '3S 4S 5S', '9P 9P']
const ALL_CHOWS = ['*1M 2M 3M', '*4P 5P 6P', '*6S 7S 8S', '*2M 3M 4M', '*5P 5P']
const ALL_PONGS = ['*2M 2M 2M', '*~5P 5P 5P', '*~8S 8S 8S', '*N N N', '*3M 3M']
const HALF_FLUSH = ['*1S 2S 3S', '*5S 6S 7S', '*9S 9S 9S', '*RD RD RD', '*N N']
const FULL_FLUSH = ['*1P 2P 3P', '*3P 4P 5P', '*6P 7P 8P', '*8P 8P 8P', '*9P 9P']
const FF_CHOWS = ['*1P 2P 3P', '*4P 5P 6P', '*7P 8P 9P', '*2P 3P 4P', '*5P 5P']
const FF_PONGS = ['*1S 1S 1S', '*~3S 3S 3S', '*~5S 5S 5S', '*7S 7S 7S', '*9S 9S']
const SEVEN_PAIRS = ['*1M 1M', '*4M 4M', '*7P 7P', '*2S 2S', '*9S 9S', '*E E', '*RD RD']
const ALL_HONORS = ['*E E E', '*S S S', '*RD RD RD', '*GD GD GD', '*N N']
const BIG_DRAGONS = ['*RD RD RD', '*GD GD GD', '*WD WD WD', '2M 3M 4M', '7P 7P']
const SMALL_DRAGONS = ['*RD RD RD', '*GD GD GD', '*WD WD', '2M 3M 4M', '6S 7S 8S']
const BIG_WINDS = ['*E E E', '*S S S', '*W W W', '*N N N', '5M 5M']
const SMALL_WINDS = ['*E E E', '*S S S', '*W W W', '*N N', '1P 2P 3P']
const ALL_TERMINALS = ['*1M 1M 1M', '*9M 9M 9M', '*1P 1P 1P', '*9S 9S 9S', '*1S 1S']
const MIXED_TERMINALS = ['*1M 1M 1M', '*9P 9P 9P', '*E E E', '*RD RD RD', '*9S 9S']
const PURE_STRAIGHT = ['*1S 2S 3S', '*4S 5S 6S', '*7S 8S 9S', '2M 3M 4M', '6P 6P']
const ORPHANS = ['*1M 9M 1P 9P 1S 9S E S W N RD GD WD WD']
const NINE_GATES = ['*1M 1M 1M 2M 3M 4M 5M 6M 7M 8M 9M 9M 9M 5M']
const ALL_KONGS = ['*#1M 1M 1M 1M', '*~5P 5P 5P 5P', '*~E E E E', '*~9S 9S 9S 9S', '2S 2S']
const KONG_HAND = ['~6M 6M 6M 6M', '2M 3M 4M', '5P 6P 7P', '3S 4S 5S', '9P 9P']
const FLOWER_HAND = ['2M 3M 4M', '5P 6P 7P', '3S 4S 5S', '6M 6M 6M', '9P 9P']
const FOUR_CONCEALED = ['*2M 2M 2M', '*5P 5P 5P', '*8S 8S 8S', '*N N N', '3M 3M']
const pong = (code: string, rest = ['2M 3M 4M', '5P 6P 7P', '6S 7S 8S', '9M 9M']) => [`*${code} ${code} ${code}`, ...rest]

const NOTE = {
  zimo: 'Menang dengan ubin tarikan sendiri (Zi-Mo).',
  concealed: 'Semua set dari tangan sendiri, tidak ada Chi/Pong/Kong dari buangan (Kong tertutup boleh).',
  replacement: 'Menang dengan ubin pengganti setelah Kong.',
  flowerReplacement: 'Menang dengan ubin pengganti setelah membuka bunga.',
  lastTile: 'Menang dengan ubin terakhir dari dinding.',
  lastDiscard: 'Menang dengan buangan terakhir permainan.',
  robbing: 'Menang dengan ubin yang dipakai lawan untuk menambah Pong jadi Kong.',
  heavenly: 'Dealer langsung menang dengan 14 ubin pertama.',
  earthly: 'Bukan dealer, menang dari buangan pertama dealer.',
  doubleKong: 'Kong, ubin penggantinya Kong lagi, lalu menang dengan ubin pengganti kedua.',
  flowersPaid: 'Bunga dibayar, tapi tidak dihitung untuk minimum.',
  direct: 'Poin langsung di luar tangan: dibayar juga walau tidak menang (juga saat seri).',
}

// ------------------------------------------------------------------ per key
export const EXAMPLES: Record<string, Example> = {
  // Mahjong KIM (classic)
  red_flower: { g: BASE, fl: ['RF1', 'RF3'] },
  seat_flower: { g: BASE, fl: ['RF2'], note: 'Nomor bunga sama dengan nomor kursi (Timur 1, Selatan 2, Barat 3, Utara 4).' },
  four_red_flowers: { g: BASE, fl: ['RF1', 'RF2', 'RF3', 'RF4'] },
  four_black_flowers: { g: BASE, fl: ['BF1', 'BF2', 'BF3', 'BF4'] },
  no_flowers: { g: BASE, note: 'Tidak membuka bunga, dan tidak ada ubin angin atau naga di tangan.' },
  eight_flowers: { g: BASE, fl: ['RF1', 'RF2', 'RF3', 'RF4', 'BF1', 'BF2', 'BF3', 'BF4'], instant: 'eight_flowers', note: 'Delapan bunga lengkap: langsung menang dengan nilai tetap.' },
  joker: { g: ['2M 3M 4M', '6M 7M 8M', '5P J 7P', '3S 4S 5S', '9P 9P'], note: 'Joker mengganti ubin apa saja saat menang.' },
  no_joker: { g: BASE, note: 'Tidak ada Joker sama sekali di tangan.' },
  joker_pair: { g: ['2M 3M 4M', '6M 7M 8M', '5P 6P 7P', '3S 4S 5S', '*J J'], note: 'Menggantikan +1 untuk kedua Joker itu.' },
  joker_pong: { g: ['2M 3M 4M', '6M 7M 8M', '5P 6P 7P', '*J J J', '9P 9P'], note: 'Menggantikan +1 untuk ketiga Joker itu.' },
  four_jokers: { g: ['*J J J J', '1M 2M 5P 6S 9S E N RD 7P 3P'], instant: 'four_jokers', note: 'Begitu keempat Joker ada di tanganmu, kamu boleh langsung menang. Tangannya tidak perlu lengkap.' },
  four_jokers_hand: { g: ['*J J J J', '2M 3M 4M', '5P 6P 7P', '3S 4S', '9P 9P'], note: 'Tidak langsung menang, tapi melengkapi tangan dulu. Pola lain ikut dihitung.' },
  pair_28: { g: ['2M 3M 4M', '6M 7M 8M', '5P 6P 7P', '3S 4S 5S', '*8P 8P'] },
  prevalent_wind: { g: pong('E') },
  seat_wind: { g: pong('S') },
  red_dragon: { g: pong('RD') },
  green_dragon: { g: pong('GD') },
  white_dragon: { g: pong('WD') },
  exposed_kong: { g: ['*~6M 6M 6M 6M', '2M 3M 4M', '5P 6P 7P', '3S 4S 5S', '9P 9P'] },
  concealed_kong: { g: ['*#6M 6M 6M 6M', '2M 3M 4M', '5P 6P 7P', '3S 4S 5S', '9P 9P'] },
  zimo: { g: BASE, f: { zimo: true }, note: NOTE.zimo },
  concealed: { g: BASE, note: NOTE.concealed },
  replacement_win: { g: KONG_HAND, f: { zimo: true, replacement: true, replacement_kong: true, kong_chain: 1 }, note: NOTE.replacement },
  flower_replacement_win: { g: FLOWER_HAND, f: { zimo: true, replacement: true }, note: NOTE.flowerReplacement },
  last_tile: { g: BASE, f: { zimo: true, last_tile: true }, note: NOTE.lastTile },
  robbing_kong: { g: BASE, f: { robbing_kong: true }, note: NOTE.robbing },
  heavenly: { g: BASE, f: { zimo: true, heavenly: true }, seat: 0, note: NOTE.heavenly },
  earthly: { g: BASE, f: { earthly: true }, note: NOTE.earthly },
  all_chows: { g: ALL_CHOWS },
  half_flush: { g: HALF_FLUSH },
  all_pongs: { g: ALL_PONGS },
  seven_pairs: { g: SEVEN_PAIRS },
  full_flush: { g: FULL_FLUSH },
  full_flush_chows: { g: FF_CHOWS },
  full_flush_pongs: { g: FF_PONGS },
  all_honors: { g: ALL_HONORS },
  big_three_dragons: { g: BIG_DRAGONS },
  big_four_winds: { g: BIG_WINDS },
  small_three_dragons: { g: SMALL_DRAGONS },
  four_concealed_pongs: { g: FOUR_CONCEALED, note: 'Tanpa Pong dari buangan. Kalau menang dari buangan, ubin itu harus melengkapi pasangannya.' },
  small_four_winds: { g: SMALL_WINDS },
  all_terminals: { g: ALL_TERMINALS },
  thirteen_orphans: { g: ORPHANS, note: 'Satu dari tiap 1, 9, angin, dan naga, ditambah satu kembarannya.' },

  // PB ORAMA 108
  o_all_sequences: { g: ALL_CHOWS, note: 'Empat deret; pasangannya bukan naga atau angin yang bernilai.' },
  o_all_triplets: { g: ALL_PONGS },
  o_mixed_flush: { g: HALF_FLUSH },
  o_pure_sequence: { g: PURE_STRAIGHT },
  o_mixed_terminals: { g: MIXED_TERMINALS },
  o_small_dragons: { g: SMALL_DRAGONS },
  o_seven_pairs: { g: SEVEN_PAIRS },
  o_all_flush: { g: FULL_FLUSH },
  o_big_dragons: { g: BIG_DRAGONS },
  o_all_honors: { g: ALL_HONORS },
  o_all_terminals: { g: ALL_TERMINALS },
  o_small_winds: { g: SMALL_WINDS },
  o_big_winds: { g: BIG_WINDS },
  o_thirteen_orphans: { g: ORPHANS },
  o_nine_gates: { g: NINE_GATES, note: '1-1-1-2-3-4-5-6-7-8-9-9-9 dalam satu jenis, plus satu ubin lagi dari jenis itu.' },
  o_all_quads: { g: ALL_KONGS },
  o_zimo: { g: ['~2M 3M 4M', '6M 7M 8M', '5P 6P 7P', '3S 4S 5S', '9P 9P'], f: { zimo: true }, note: NOTE.zimo },
  o_closed: { g: BASE, note: NOTE.concealed },
  o_pure_wall: { g: BASE, f: { zimo: true }, note: 'Tangan tertutup dan menang dengan tarikan sendiri.' },
  o_red_dragon: { g: pong('RD') },
  o_other_dragon: { g: pong('GD') },
  o_round_wind: { g: pong('E') },
  o_seat_wind: { g: pong('S') },
  o_pair_28: { g: ['2M 3M 4M', '6M 7M 8M', '5P 6P 7P', '3S 4S 5S', '*8P 8P'] },
  o_joker: { g: ['2M 3M 4M', '6M 7M 8M', '5P J 7P', '3S 4S 5S', '9P 9P'], note: 'Joker mengganti ubin apa saja saat menang.' },
  o_no_joker: { g: BASE, note: 'Tidak ada Joker sama sekali di tangan.' },
  o_joker_pair: { g: ['2M 3M 4M', '6M 7M 8M', '5P 6P 7P', '3S 4S 5S', '*J J'] },
  o_joker_trio: { g: ['2M 3M 4M', '6M 7M 8M', '5P 6P 7P', '*J J J', '9P 9P'] },
  o_four_jokers: { g: ['*J J J J', '2M 3M 4M', '5P 6P 7P', '9P 9P'], instant: 'four_jokers', note: 'Empat Joker tertutup di tangan: langsung menang dengan nilai tetap.' },
  o_red_flower: { g: BASE, fl: ['RF1', 'RF3'] },
  o_seat_flower: { g: BASE, fl: ['BF2'], note: 'Nomor bunga sama dengan nomor kursi (Timur 1, Selatan 2, Barat 3, Utara 4).' },
  o_four_black: { g: BASE, fl: ['BF1', 'BF2', 'BF3', 'BF4'] },
  o_four_red: { g: BASE, fl: ['RF1', 'RF2', 'RF3', 'RF4'] },
  o_eight_flowers: { g: BASE, fl: ['RF1', 'RF2', 'RF3', 'RF4', 'BF1', 'BF2', 'BF3', 'BF4'], instant: 'eight_flowers', note: 'Delapan bunga lengkap: langsung menang dengan nilai tetap.' },
  o_clean: { g: BASE, note: 'Tanpa bunga dan tanpa ubin angin atau naga.' },
  o_concealed_kong: { g: ['*#6M 6M 6M 6M', '2M 3M 4M', '5P 6P 7P', '3S 4S 5S', '9P 9P'], direct: true, note: NOTE.direct },
  o_open_kong: { g: ['*~6M 6M 6M 6M', '2M 3M 4M', '5P 6P 7P', '3S 4S 5S', '9P 9P'], direct: true, note: NOTE.direct },

  // Hong Kong
  h_chicken: { g: ['1M 2M 3M', '~5P 5P 5P', '7S 8S 9S', 'N N N', '2M 2M'], note: 'Tangan lengkap tanpa pola faan apa pun: deret dan trio campur, tanpa angin kursi/ronde atau naga. Bernilai 0 faan (bunga tetap dihitung terpisah).' },
  h_common: { g: ALL_CHOWS },
  h_all_pungs: { g: ALL_PONGS },
  h_mixed_suit: { g: HALF_FLUSH },
  h_full_suit: { g: FULL_FLUSH },
  h_mixed_orphans: { g: ['*~1M 1M 1M', '*9P 9P 9P', '*~E E E', '*RD RD RD', '*9S 9S'] },
  h_seven_pairs: { g: SEVEN_PAIRS },
  h_small_dragons: { g: SMALL_DRAGONS },
  h_great_dragons: { g: BIG_DRAGONS },
  h_small_winds: { g: SMALL_WINDS },
  h_seat_wind: { g: pong('S') },
  h_prevalent_wind: { g: pong('E') },
  h_dragon: { g: pong('RD') },
  h_zimo: { g: BASE, f: { zimo: true }, note: NOTE.zimo },
  h_concealed: { g: BASE, note: NOTE.concealed },
  h_kong_win: { g: KONG_HAND, f: { zimo: true, replacement: true, replacement_kong: true, kong_chain: 1 }, note: NOTE.replacement },
  h_flower_win: { g: FLOWER_HAND, f: { zimo: true, replacement: true }, note: NOTE.flowerReplacement },
  h_double_kong: { g: ['~6M 6M 6M 6M', '~8S 8S 8S 8S', '2M 3M 4M', '5P 6P 7P', '9P 9P'], f: { zimo: true, replacement: true, replacement_kong: true, kong_chain: 2 }, note: NOTE.doubleKong },
  h_robbing_kong: { g: BASE, f: { robbing_kong: true }, note: NOTE.robbing },
  h_last_catch: { g: BASE, f: { zimo: true, last_tile: true }, note: NOTE.lastTile },
  h_no_flowers: { g: BASE, note: NOTE.flowersPaid },
  h_seat_flower: { g: BASE, fl: ['RF2'], note: 'Bunga/musim bernomor sama dengan kursi (Timur 1 … Utara 4). ' + NOTE.flowersPaid },
  h_flower_set: { g: BASE, fl: ['RF1', 'RF2', 'RF3', 'RF4'], note: NOTE.flowersPaid },
  h_all_honors: { g: ALL_HONORS },
  h_four_concealed: { g: FOUR_CONCEALED, note: 'Empat trio dari tangan sendiri (yang menang lewat buangan harus pasangannya).' },
  h_all_terminals: { g: ALL_TERMINALS },
  h_nine_gates: { g: NINE_GATES, note: '1-1-1-2-3-4-5-6-7-8-9-9-9 dalam satu jenis, plus satu ubin lagi dari jenis itu.' },
  h_great_winds: { g: BIG_WINDS },
  h_all_kongs: { g: ALL_KONGS },
  h_thirteen_orphans: { g: ORPHANS },
  h_heavenly: { g: BASE, f: { zimo: true, heavenly: true }, seat: 0, note: NOTE.heavenly },
  h_earthly: { g: BASE, f: { earthly: true }, note: NOTE.earthly },
  h_eight_flowers: { g: BASE, fl: ['RF1', 'RF2', 'RF3', 'RF4', 'BF1', 'BF2', 'BF3', 'BF4'], instant: 'eight_flowers', note: 'Delapan bunga lengkap: langsung menang (limit).' },

  // MCR (Chinese Official)
  m_big_four_winds: { g: BIG_WINDS },
  m_big_three_dragons: { g: BIG_DRAGONS },
  m_all_green: { g: ['*2S 3S 4S', '*2S 3S 4S', '*6S 6S 6S', '*GD GD GD', '*8S 8S'], note: 'Hanya 2, 3, 4, 6, 8 bambu dan naga hijau.' },
  m_nine_gates: { g: NINE_GATES, note: '1-1-1-2-3-4-5-6-7-8-9-9-9 dalam satu jenis, plus satu ubin lagi dari jenis itu.' },
  m_four_kongs: { g: ALL_KONGS },
  m_seven_shifted_pairs: { g: ['*1P 1P', '*2P 2P', '*3P 3P', '*4P 4P', '*5P 5P', '*6P 6P', '*7P 7P'] },
  m_thirteen_orphans: { g: ORPHANS },
  m_all_terminals: { g: ALL_TERMINALS },
  m_little_four_winds: { g: SMALL_WINDS },
  m_little_three_dragons: { g: SMALL_DRAGONS },
  m_all_honors: { g: ALL_HONORS },
  m_four_concealed_pungs: { g: FOUR_CONCEALED },
  m_pure_terminal_chows: { g: ['*1S 2S 3S', '*1S 2S 3S', '*7S 8S 9S', '*7S 8S 9S', '*5S 5S'] },
  m_quadruple_chow: { g: ['*2M 3M 4M', '*2M 3M 4M', '*2M 3M 4M', '*2M 3M 4M', '8P 8P'] },
  m_four_pure_shifted_pungs: { g: ['*2P 2P 2P', '*3P 3P 3P', '*~4P 4P 4P', '*~5P 5P 5P', 'E E'] },
  m_four_pure_shifted_chows: { g: ['*1M 2M 3M', '*2M 3M 4M', '*3M 4M 5M', '*4M 5M 6M', '9P 9P'] },
  m_three_kongs: { g: ['*~2M 2M 2M 2M', '*~6P 6P 6P 6P', '*#E E E E', '4S 5S 6S', '9S 9S'] },
  m_all_terminals_and_honors: { g: MIXED_TERMINALS },
  m_seven_pairs: { g: SEVEN_PAIRS },
  m_greater_honors_knitted: { g: ['*1M 4M 7M 2P 5P 8P 3S', '*E S W N RD GD WD'], note: 'Tujuh huruf berbeda plus ubin "silang" 1-4-7 / 2-5-8 / 3-6-9, tiap jenis satu baris.' },
  m_all_even_pungs: { g: ['*2M 2M 2M', '*4P 4P 4P', '*6S 6S 6S', '*~8M 8M 8M', '*4S 4S'] },
  m_full_flush: { g: FULL_FLUSH },
  m_pure_triple_chow: { g: ['*~3P 4P 5P', '*3P 4P 5P', '*3P 4P 5P', '7M 8M 9M', 'E E'] },
  m_pure_shifted_pungs: { g: ['*4S 4S 4S', '*5S 5S 5S', '*~6S 6S 6S', '1M 2M 3M', 'N N'] },
  m_upper_tiles: { g: ['*7M 8M 9M', '*7P 8P 9P', '*8S 8S 8S', '*~9M 9M 9M', '*7S 7S'] },
  m_middle_tiles: { g: ['*4M 5M 6M', '*4P 5P 6P', '*5S 5S 5S', '*~6M 6M 6M', '*4S 4S'] },
  m_lower_tiles: { g: ['*1M 2M 3M', '*1P 2P 3P', '*2S 2S 2S', '*~3M 3M 3M', '*1S 1S'] },
  m_pure_straight: { g: PURE_STRAIGHT },
  m_three_suited_terminal_chows: { g: ['*1M 2M 3M', '*7M 8M 9M', '*1P 2P 3P', '*7P 8P 9P', '*5S 5S'] },
  m_pure_shifted_chows: { g: ['*1P 2P 3P', '*2P 3P 4P', '*3P 4P 5P', '6S 7S 8S', 'N N'] },
  m_all_fives: { g: ['*3M 4M 5M', '*5P 6P 7P', '*4S 5S 6S', '*~5M 5M 5M', '*5P 5P'] },
  m_triple_pung: { g: ['*3M 3M 3M', '*3P 3P 3P', '*~3S 3S 3S', '6M 7M 8M', 'N N'] },
  m_three_concealed_pungs: { g: ['*2M 2M 2M', '*6P 6P 6P', '*9S 9S 9S', '~3M 4M 5M', 'E E'] },
  m_lesser_honors_knitted: { g: ['*1M 4M 7M 2P 5P 8P 3S 6S', '*E S W N RD GD'], note: 'Semua ubin tunggal: huruf apa saja plus ubin "silang" 1-4-7 / 2-5-8 / 3-6-9.' },
  m_knitted_straight: { g: ['*1M 4M 7M 2P 5P 8P 3S 6S 9S', '4M 5M 6M', 'E E'], note: '1-4-7, 2-5-8 dan 3-6-9 dari tiga jenis yang berbeda.' },
  m_upper_four: { g: ['*6M 7M 8M', '*7P 8P 9P', '*6S 6S 6S', '*~9M 9M 9M', '*8S 8S'] },
  m_lower_four: { g: ['*2M 3M 4M', '*1P 2P 3P', '*4S 4S 4S', '*~1M 1M 1M', '*3S 3S'] },
  m_big_three_winds: { g: ['*E E E', '*S S S', '*W W W', '1M 2M 3M', '5P 5P'] },
  m_mixed_straight: { g: ['*1M 2M 3M', '*4P 5P 6P', '*7S 8S 9S', '2M 3M 4M', '8P 8P'] },
  m_reversible_tiles: { g: ['*1P 2P 3P', '*3P 4P 5P', '*4S 5S 6S', '*~9P 9P 9P', '*WD WD'], note: 'Hanya ubin yang sama bila dibalik: 1-2-3-4-5-8-9 bulatan, 2-4-5-6-8-9 bambu, naga putih.' },
  m_mixed_triple_chow: { g: ['*2M 3M 4M', '*2P 3P 4P', '*2S 3S 4S', '7M 7M 7M', 'N N'] },
  m_mixed_shifted_pungs: { g: ['*3M 3M 3M', '*4P 4P 4P', '*~5S 5S 5S', '7M 8M 9M', 'N N'] },
  m_chicken_hand: { g: ['~2M 3M 4M', '~5P 6P 7P', '~6S 6S 6S', '3S 4S 5S', 'N N'], win: '5S', note: 'Tangan sah tanpa satu pun fan lain.' },
  m_last_tile_draw: { g: BASE, f: { zimo: true, last_tile: true }, note: NOTE.lastTile },
  m_last_tile_claim: { g: BASE, f: { last_discard: true }, note: NOTE.lastDiscard },
  m_out_with_replacement: { g: KONG_HAND, f: { zimo: true, replacement: true, replacement_kong: true, kong_chain: 1 }, note: 'Menang dengan ubin pengganti setelah Kong.' },
  m_robbing_the_kong: { g: BASE, f: { robbing_kong: true }, note: NOTE.robbing },
  m_two_concealed_kongs: { g: ['*#2M 2M 2M 2M', '*#7P 7P 7P 7P', '1S 2S 3S', '5S 6S 7S', 'N N'] },
  m_all_pungs: { g: ALL_PONGS },
  m_half_flush: { g: HALF_FLUSH },
  m_mixed_shifted_chows: { g: ['*1M 2M 3M', '*2P 3P 4P', '*3S 4S 5S', '7M 7M 7M', 'E E'] },
  m_all_types: { g: ['*2M 3M 4M', '*5P 6P 7P', '*7S 8S 9S', '*N N N', '*RD RD'], note: 'Karakter, bulatan, bambu, angin dan naga semuanya ada.' },
  m_melded_hand: { g: ['*~1M 2M 3M', '*~5P 5P 5P', '*~7S 8S 9S', '*~N N N', '*6M 6M'], note: 'Empat set dari buangan, menang dengan buangan untuk pasangannya.' },
  m_two_dragon_pungs: { g: ['*RD RD RD', '*GD GD GD', '2M 3M 4M', '6P 7P 8P', '9S 9S'] },
  m_melded_concealed_kong: { g: ['*~2M 2M 2M 2M', '*#7P 7P 7P 7P', '1S 2S 3S', '5S 6S 7S', 'N N'] },
  m_outside_hand: { g: ['*1M 2M 3M', '*7P 8P 9P', '*9S 9S 9S', '*~W W W', '*1S 1S'], note: 'Setiap set dan pasangan memuat ubin 1, 9 atau huruf.' },
  m_fully_concealed: { g: BASE, f: { zimo: true }, note: 'Tangan tertutup dan menang dengan tarikan sendiri.' },
  m_two_melded_kongs: { g: ['*~2M 2M 2M 2M', '*~7P 7P 7P 7P', '1S 2S 3S', '5S 6S 7S', 'N N'] },
  m_last_tile: { g: BASE, f: { win_visible: 3 }, note: 'Ubin kemenangan adalah yang terakhir: tiga lainnya sudah terlihat di meja.' },
  m_dragon_pung: { g: pong('RD') },
  m_prevalent_wind: { g: pong('E') },
  m_seat_wind: { g: pong('S') },
  m_concealed_hand: { g: BASE, note: 'Tangan tertutup, menang dari buangan.' },
  m_all_chows: { g: ALL_CHOWS },
  m_tile_hog: { g: ['*2M 3M 4M', '*4M 4M 4M', '6P 7P 8P', '1S 2S 3S', 'N N'], note: 'Keempat ubin yang sama dipakai tanpa dijadikan Kong.' },
  m_double_pung: { g: ['*5M 5M 5M', '*5P 5P 5P', '1S 2S 3S', '6S 7S 8S', 'N N'] },
  m_two_concealed_pungs: { g: ['*2M 2M 2M', '*6P 6P 6P', '~1S 2S 3S', '~6S 7S 8S', 'N N'] },
  m_concealed_kong: { g: ['*#2M 2M 2M 2M', '1S 2S 3S', '5P 6P 7P', '6S 7S 8S', 'N N'] },
  m_all_simples: { g: ['*2M 3M 4M', '*5P 6P 7P', '*6S 7S 8S', '*~3P 3P 3P', '*8M 8M'] },
  m_pure_double_chow: { g: ['*2M 3M 4M', '*2M 3M 4M', '6P 7P 8P', '1S 1S 1S', 'N N'] },
  m_mixed_double_chow: { g: ['*2M 3M 4M', '*2P 3P 4P', '7S 8S 9S', '5M 5M 5M', 'N N'] },
  m_short_straight: { g: ['*1P 2P 3P', '*4P 5P 6P', '7S 8S 9S', '2M 2M 2M', 'N N'] },
  m_two_terminal_chows: { g: ['*1S 2S 3S', '*7S 8S 9S', '4M 5M 6M', '6P 6P 6P', 'N N'] },
  m_pung_terminals_honors: { g: pong('9M') },
  m_melded_kong: { g: ['*~5M 5M 5M 5M', '1S 2S 3S', '5P 6P 7P', '6S 7S 8S', 'N N'] },
  m_one_voided_suit: { g: ['*1M 2M 3M', '*5M 6M 7M', '*3P 4P 5P', '*~8P 8P 8P', '*9M 9M'], note: 'Satu jenis angka (di sini bambu) tidak ada sama sekali.' },
  m_no_honors: { g: ['*1M 2M 3M', '*~5P 5P 5P', '*7S 8S 9S', '*4M 5M 6M', '*2S 2S'] },
  m_edge_wait: { g: ['*1M 2M 3M', '5P 6P 7P', '~W W W', '6S 7S 8S', '9S 9S'], win: '3M', note: 'Menunggu 3 dengan 1-2 (atau 7 dengan 8-9), satu-satunya ubin yang bisa menang.' },
  m_closed_wait: { g: ['*4P 5P 6P', '1M 2M 3M', '~W W W', '6S 7S 8S', '9S 9S'], win: '5P', note: 'Menunggu ubin tengah: 5 dengan 4 dan 6, satu-satunya ubin yang bisa menang.' },
  m_single_wait: { g: ['1M 2M 3M', '5P 6P 7P', '~W W W', '2S 3S 4S', '*9S 9S'], note: 'Menunggu pasangan dengan satu ubin, satu-satunya ubin yang bisa menang.' },
  m_self_drawn: { g: ['~2M 3M 4M', '6M 7M 8M', '5P 6P 7P', '3S 4S 5S', '9P 9P'], f: { zimo: true }, note: NOTE.zimo },
  // ---------------- Beginner
  b_complete: { g: ['1M 2M 3M', '5P 5P 5P', '6S 7S 8S', '~W W W', '9M 9M'], note: 'Tangan lengkap apa saja sudah bernilai 1 poin.' },
  b_zimo: { g: ['1M 2M 3M', '5P 5P 5P', '6S 7S 8S', '~W W W', '9M 9M'], f: { zimo: true }, note: 'Ubin terakhirnya kamu tarik sendiri, bukan dari buangan lawan.' },
  b_chows: { g: ['*1M 2M 3M', '*4P 5P 6P', '*6S 7S 8S', '*~3S 4S 5S', '9M 9M'] },
  b_dragon: { g: ['*RD RD RD', '1M 2M 3M', '6S 7S 8S', '4P 5P 6P', '9M 9M'] },
  b_pongs: { g: ['*2M 2M 2M', '*5P 5P 5P', '*~8S 8S 8S', '*W W W', '9M 9M'] },
  b_half_flush: { g: ['*1P 2P 3P', '*5P 5P 5P', '*~7P 8P 9P', '*E E E', '*4P 4P'], note: 'Satu jenis angka, ditambah angin atau naga.' },
  b_seven_pairs: { g: ['*1M 1M', '*4M 4M', '*2P 2P', '*7P 7P', '*3S 3S', '*E E', '*RD RD'], note: 'Tujuh pasang, tanpa set.' },
  b_full_flush: { g: ['*1S 2S 3S', '*4S 4S 4S', '*~5S 6S 7S', '*7S 8S 9S', '*2S 2S'], note: 'Semua ubin satu jenis.' },
  b_no_joker: { g: ['1M 2M 3M', '5P 5P 5P', '6S 7S 8S', '~W W W', '9M 9M'], note: 'Menang tanpa memegang satu Joker pun.' },
  b_joker: { g: ['*1M J 3M', '5P 5P 5P', '6S 7S 8S', '~W W W', '*9M J'], note: 'Joker menjadi 2 dan 9: dua Joker, dua poin.' },
  b_four_jokers: { g: ['*J J J J', '1M 2M 5P 6S 9S E N RD 7P 3P'], instant: 'four_jokers', note: 'Begitu keempat Joker ada di tanganmu, kamu boleh langsung menang.' },
  m_flower: { g: BASE, fl: ['RF1', 'BF3'], note: 'Tiap bunga +1, tapi tidak dihitung untuk minimum 8.' },
}

// ------------------------------------------------------------------ parsing and scoring
export interface ExTile {
  kind: number
  id: number
  joker: boolean
}

export interface ExGroup {
  tiles: ExTile[]
  hi: boolean
  exposed: boolean
  concealedKong: boolean
}

export interface ParsedExample {
  groups: ExGroup[]
  flowers: number[]
  win: number | null
  seat: number
  prev: number
}

/** The joker kind used to draw a "J" (any kind works for scoring: a Joker is just a Joker). */
const JOKER_KIND = CODE_TO_KIND['5S']

export function parseExample(ex: Example): ParsedExample {
  const used = new Map<number, number>()
  const id = (k: number) => {
    const n = used.get(k) ?? 0
    used.set(k, n + 1)
    return k >= 34 ? 136 + (k - 34) : k * 4 + (n % 4)
  }
  const groups = ex.g.map((g) => {
    const m = /^[*~#]*/.exec(g)![0]
    const tiles = g.slice(m.length).trim().split(/\s+/).map((c) => {
      if (c === 'J') return { kind: JOKER_KIND, id: -1, joker: true }
      const k = CODE_TO_KIND[c]
      if (k === undefined) throw new Error(`bad tile ${c}`)
      return { kind: k, id: id(k), joker: false }
    })
    return { tiles, hi: m.includes('*'), exposed: m.includes('~'), concealedKong: m.includes('#') }
  })
  const concealed = groups.filter((g) => !g.exposed && !g.concealedKong)
  const last = concealed.at(-1)?.tiles.filter((t) => !t.joker).at(-1)
  const win = ex.win ? CODE_TO_KIND[ex.win] : last ? last.kind : null
  return { groups, flowers: (ex.fl ?? []).map((c) => CODE_TO_KIND[c]), win, seat: ex.seat ?? 1, prev: ex.prev ?? 0 }
}

export function exampleContext(ex: Example): WinContext {
  const p = parseExample(ex)
  const kinds: number[] = []
  let jokers = 0
  const melds: Meld[] = []
  for (const g of p.groups) {
    if (g.exposed || g.concealedKong) {
      const ks = g.tiles.map((t) => t.kind)
      const type = ks.length === 4 ? 'kong' : ks[0] === ks[1] ? 'pong' : 'chow'
      melds.push(meld(type, Math.min(...ks), g.tiles.map((t) => t.id), { concealed: g.concealedKong, from_seat: g.concealedKong ? null : 0 }))
      continue
    }
    for (const t of g.tiles) {
      if (t.joker) jokers++
      else kinds.push(t.kind)
    }
  }
  return winContext(kinds, jokers, melds, p.flowers, p.seat, p.prev, { win_kind: p.win, ...ex.f })
}

export interface ExampleScore {
  items: { key: string; en: string; local: string; zh: string; points: number; count: number }[]
  total: number
  min_total: number
}

/** What the example scores under these rules (null if the hand is not a winning hand under them). */
export function scoreExample(ex: Example, rules: HouseRules): ExampleScore | null {
  const res = ex.instant ? instantScore(ex.instant, rules) : scoreWin(exampleContext(ex), rules)
  if (!res) return null
  return { items: res.items.map((i: ScoreItem) => itemDict(i)), total: res.total, min_total: qualifying(res) }
}

/** The table an item key belongs to. */
export const rulesetOf = (key: string): HouseRules['ruleset'] =>
  key.startsWith('b_') ? 'beginner' : key.startsWith('o_') ? 'orama108' : key.startsWith('h_') ? 'hk' : key.startsWith('m_') ? 'mcr' : 'kim_classic'

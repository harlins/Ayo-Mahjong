import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { DICTS } from '../i18n'
import { HouseRules } from '../engine/rules'
import { referenceTable } from '../engine/scoring'
import { hkBasePoints } from '../engine/scoring_hk'
import { CODE_TO_KIND } from '../engine/tiles'
import type { RefRow } from '../types'
import { Modal } from './Modal'
import { Tile } from './Tile'

/** A group of tiles by code ("1M 2M 3M"), with a word under it. */
interface Group {
  tiles: string
  label?: string
}
interface Page {
  title: string
  text: string[]
  groups?: Group[]
  /** rows of the table's own points reference, by key: the numbers always come from the engine */
  rows?: string[]
  /** the faan table, half and full spicy side by side */
  spicy?: boolean
  after?: string[]
}

const ID: Page[] = [
  {
    title: 'Tujuannya',
    text: ['Susun 14 ubin menjadi 4 set dan 1 pasang. Siapa yang lengkap duluan, menang ronde itu.'],
    groups: [
      { tiles: '1M 2M 3M', label: 'set' }, { tiles: '5P 5P 5P', label: 'set' }, { tiles: '6S 7S 8S', label: 'set' },
      { tiles: 'E E E', label: 'set' }, { tiles: '3P 3P', label: 'pasang' },
    ],
    after: ['Kamu memegang 13 ubin. Yang ke-14 datang dari tarikanmu sendiri atau dari buangan lawan.'],
  },
  {
    title: 'Set dan pasang',
    text: ['Hanya ada empat bentuk:'],
    groups: [
      { tiles: '4S 5S 6S', label: 'Chi: tiga angka berurutan, jenis sama' }, { tiles: '8P 8P 8P', label: 'Pong: tiga kembar' },
      { tiles: 'RD RD RD RD', label: 'Kong: empat kembar, dihitung satu set' }, { tiles: '2M 2M', label: 'Pasang: dua kembar' },
    ],
    after: ['Angin dan naga tidak bisa jadi Chi karena tidak punya urutan.'],
  },
  {
    title: 'Mengenal ubin',
    text: ['Angka kecil di pojok membantu membaca ubinnya. Tiap ubin ada 4 buah.'],
    groups: [
      { tiles: '1M 5M 9M', label: 'Karakter 1–9' }, { tiles: '1P 5P 9P', label: 'Bulat 1–9' }, { tiles: '1S 5S 9S', label: 'Bambu 1–9' },
      { tiles: 'E S W N', label: 'Angin' }, { tiles: 'RD GD WD', label: 'Naga' },
    ],
    after: [
      'Sebagian meja punya bunga atau Joker. Penjelasannya ada di tab mejanya.',
    ],
  },
  {
    title: 'Giliranmu',
    text: [
      'Satu ubin ditarik untukmu, lalu kamu buang satu dengan mengetuknya. Tidak ada batas waktu.',
      'Tahan satu ubin untuk melihat ada berapa yang sudah keluar. Tombol "Cek sisa" menampilkannya untuk semua ubin.',
      'Awal yang baik: simpan pasangan dan angka yang berdekatan, buang angin yang sendirian.',
    ],
    groups: [{ tiles: '4M 5M', label: 'simpan: menunggu 3 atau 6' }, { tiles: '7S 7S', label: 'simpan: bisa jadi Pong' }, { tiles: 'N', label: 'buang' }],
  },
  {
    title: 'Mengambil buangan',
    text: ['Kalau buangan lawan cocok, tombolnya muncul:'],
    groups: [
      { tiles: '4S 5S 6S', label: 'Chi: hanya dari pemain di kirimu' }, { tiles: '8P 8P 8P', label: 'Pong dan Kong: dari siapa saja' },
    ],
    after: [
      'Set hasil ambilan terbuka di meja dan tidak bisa diubah lagi. Sebagian pola hanya bernilai kalau tanganmu tertutup, jadi "Lewati" sering lebih baik.',
      'Kalau dua pemain mau ubin yang sama, urutannya: Menang, lalu Pong atau Kong, lalu Chi.',
    ],
  },
  {
    title: 'Menang dan poin',
    text: [
      'Tombol Menang muncul saat tanganmu lengkap. Di meja Pemula, tangan lengkap apa saja boleh menang.',
      'Meja lain meminta poin minimum. "Syarat menang" menunjukkan poinmu sekarang. Kalau tombolnya abu-abu, poinnya masih kurang.',
      'Kalau tinggal satu ubin lagi, panel poin menampilkan ubin yang kamu tunggu, sisanya, dan nilainya.',
      'Hati-hati saat membuang: kalau buanganmu membuat lawan menang, kamu yang membayar paling banyak.',
      'Klik nama pola di panel poin untuk melihat contoh tangannya.',
    ],
  },
]

const EN: Page[] = [
  {
    title: 'The goal',
    text: ['Arrange 14 tiles into 4 sets and 1 pair. The first complete hand wins the round.'],
    groups: ID[0].groups!.map((g) => ({ ...g, label: g.label === 'pasang' ? 'pair' : 'set' })),
    after: ['You hold 13 tiles. The 14th is one you draw, or one an opponent throws.'],
  },
  {
    title: 'Sets and the pair',
    text: ['There are only four shapes:'],
    groups: [
      { tiles: '4S 5S 6S', label: 'Chi: three in a row, one suit' }, { tiles: '8P 8P 8P', label: 'Pong: three alike' },
      { tiles: 'RD RD RD RD', label: 'Kong: four alike, counts as one set' }, { tiles: '2M 2M', label: 'Pair: two alike' },
    ],
    after: ['Winds and dragons have no order, so they never make a Chi.'],
  },
  {
    title: 'The tiles',
    text: ['The small number in the corner helps you read a tile. There are 4 of each.'],
    groups: [
      { tiles: '1M 5M 9M', label: 'Characters 1–9' }, { tiles: '1P 5P 9P', label: 'Dots 1–9' }, { tiles: '1S 5S 9S', label: 'Bamboo 1–9' },
      { tiles: 'E S W N', label: 'Winds' }, { tiles: 'RD GD WD', label: 'Dragons' },
    ],
    after: [
      'Some tables have flowers or Jokers. Their own tab explains them.',
    ],
  },
  {
    title: 'Your turn',
    text: [
      'A tile is drawn for you, then you throw one by tapping it. There is no time limit.',
      'Press and hold a tile to see how many are already out. "Tiles left" shows it for all of them.',
      'A good start: keep pairs and numbers close together, throw lone winds.',
    ],
    groups: [{ tiles: '4M 5M', label: 'keep: waits for a 3 or 6' }, { tiles: '7S 7S', label: 'keep: may become a Pong' }, { tiles: 'N', label: 'throw' }],
  },
  {
    title: 'Taking a discard',
    text: ['When an opponent\'s discard fits, the buttons appear:'],
    groups: [
      { tiles: '4S 5S 6S', label: 'Chi: only from the player on your left' }, { tiles: '8P 8P 8P', label: 'Pong and Kong: from anyone' },
    ],
    after: [
      'A set you take lies open and cannot change any more. Some patterns only score with a concealed hand, so Skip is often better.',
      'When two players want the same tile: Win first, then Pong or Kong, then Chi.',
    ],
  },
  {
    title: 'Winning and points',
    text: [
      'The Win button appears when your hand is complete. At the Beginner table any complete hand may win.',
      'Other tables ask for a minimum. "To win" shows your points now. A grey button means you are still short.',
      'One tile away, the points panel lists the tiles you wait for, how many are left, and what they score.',
      'Throw with care: the player whose discard completes a hand pays the most.',
      'Click a pattern in the points panel to see an example hand.',
    ],
  },
]

type Table = 'beginner' | 'hk' | 'orama108' | 'kim_classic' | 'mcr'

/** The settings each table starts with, for the points shown in its guide. */
export const GUIDE_RULES: Record<Table, Record<string, unknown>> = {
  beginner: { ruleset: 'beginner', use_jokers: true },
  hk: { ruleset: 'hk', min_points: 3, point_cap: 10 },
  orama108: { ruleset: 'orama108', use_jokers: true },
  kim_classic: { ruleset: 'kim_classic', use_jokers: true },
  mcr: { ruleset: 'mcr' },
}

const INDICATOR: Page = {
  title: 'Joker',
  text: ['Tiap ronde satu ubin petunjuk dibuka. Ubin urutan berikutnya menjadi Joker di ronde itu, ditandai huruf J.'],
  groups: [
    { tiles: '4M 5M', label: 'petunjuk 4, Joker-nya 5' }, { tiles: '9S 1S', label: 'sesudah 9 kembali ke 1' },
    { tiles: 'N E', label: 'angin: Timur, Selatan, Barat, Utara, lalu Timur lagi' }, { tiles: 'WD RD', label: 'naga: merah, hijau, putih, lalu merah lagi' },
  ],
  after: [
    'Kalau petunjuknya bunga merah, keempat bunga hitam jadi Joker, dan sebaliknya.',
    'Joker bisa jadi ubin apa saja, tapi hanya saat menang. Untuk Chi, Pong, dan Kong tidak bisa.',
  ],
}

const perWhat = (r: RefRow) =>
  r.points.replace(' each', r.key.includes('dragon') ? ' / Pong' : r.key.includes('flower') ? ' / bunga' : ' / ubin').replace('(instant)', '(langsung menang)')

/** What is different at each table (Indonesian, like the notes of the pattern examples). */
export const GUIDE_TABLES: Record<Table, Page[]> = {
  beginner: [
    {
      title: 'Meja Pemula',
      text: ['Tangan lengkap apa saja boleh menang. Tidak ada bunga, tidak ada poin minimum, dan polanya cuma sedikit.', 'Panel menunjukkan berapa ubin lagi yang kurang. Kalau bingung, tekan Saran.'],
      rows: ['b_complete', 'b_zimo', 'b_chows', 'b_dragon', 'b_pongs', 'b_half_flush', 'b_seven_pairs', 'b_full_flush'],
      after: ['Semua poin dijumlahkan. Pemenang mendapat poin × 600 koin: pembuang membayar semuanya, atau dibagi tiga lawan kalau kamu menarik ubinnya sendiri.'],
    },
    {
      title: 'Pakai Joker',
      text: ['Pilihan ini ada di Permainan baru. Empat ubin Joker ikut bermain, dan tiap Joker bisa jadi ubin apa saja saat kamu menang.'],
      groups: [{ tiles: 'JK' }, { tiles: '4S JK 6S', label: 'Joker menjadi 5' }, { tiles: '8P 8P JK', label: 'Joker menjadi 8' }],
      rows: ['b_no_joker', 'b_joker', 'b_four_jokers'],
      after: ['Joker tidak bisa dibuang, dan tidak bisa dipakai untuk Chi, Pong, atau Kong. Kalau keempatnya ada di tanganmu, kamu langsung boleh menang.'],
    },
  ],
  hk: [
    {
      title: 'Meja Hong Kong',
      text: ['Nilai tangan dihitung dalam faan. Untuk menang perlu minimal 3 faan (bisa diganti jadi 1 di Permainan baru). Tidak ada Joker.', 'Pola yang paling sering dipakai untuk mencapai 3 faan:'],
      rows: ['h_mixed_suit', 'h_all_pungs', 'h_full_suit', 'h_dragon', 'h_seat_wind', 'h_prevalent_wind', 'h_common', 'h_zimo', 'h_concealed'],
      after: ['Cara termudah: kumpulkan satu jenis angka ditambah angin dan naga (Half Flush), atau semua set berupa Pong.'],
    },
    {
      title: 'Half dan full spicy',
      text: [
        'Faan diubah jadi poin dulu sebelum dibayar. "Spicy" (辣, pedas) menentukan seberapa cepat poinnya naik:',
        'Full spicy (全辣): tiap tambahan 1 faan menggandakan poin.',
        'Half spicy (半辣): sampai 4 faan sama. Mulai 5 faan, poin baru dobel tiap 2 faan. Ini bawaan meja kita.',
      ],
      spicy: true,
      after: ['Faan ganjil ada di tengah: 5 faan = (16 + 32) ÷ 2 = 24. Pilihannya ada di Permainan baru, "Faan → poin", dan rate-nya ikut menyesuaikan.'],
    },
    {
      title: 'Bayaran dan limit',
      text: [
        'Contoh: 3 faan = 8 poin. Dengan rate 50, itu 8 × 50 = 400 koin.',
        'Menang dari buangan: pembuang membayar semuanya. Tarikan sendiri: ketiga lawan masing-masing membayar setengah, jadi kamu mendapat satu setengah kali lipat.',
        'Limit (爆棚) adalah batas atasnya: 8, 10, atau 13 faan. Dengan limit 10, tangan 12 faan tetap dibayar seperti 10 faan.',
      ],
    },
    {
      title: 'Bunga dan angin',
      text: ['Bunga otomatis disisihkan dan diganti. Bunga menambah bayaran, tapi tidak dihitung untuk 3 faan.'],
      groups: [{ tiles: 'RF1 RF2 RF3 RF4', label: 'bunga merah 1–4' }, { tiles: 'BF1 BF2 BF3 BF4', label: 'bunga hitam 1–4' }],
      rows: ['h_no_flowers', 'h_seat_flower', 'h_flower_set'],
      after: ['Nomor bungamu sama dengan nomor kursimu: Timur 1, Selatan 2, Barat 3, Utara 4. Pong angin bernilai kalau sama dengan kursimu atau angin ronde di tengah meja.'],
    },
  ],
  orama108: [
    {
      title: 'Meja ORAMA 108',
      text: ['Peraturan resmi PB ORAMA. Untuk menang perlu minimal 5 poin, dan permainannya memakai Joker dan bunga.', 'Pola yang sering muncul (dengan Joker / tanpa Joker):'],
      rows: ['o_all_sequences', 'o_all_triplets', 'o_mixed_flush', 'o_pure_sequence', 'o_seven_pairs', 'o_all_flush', 'o_zimo', 'o_closed', 'o_red_dragon'],
      after: ['Pola besar bernilai lebih tinggi kalau tanganmu sama sekali tanpa Joker.'],
    },
    { ...INDICATOR, rows: ['o_no_joker', 'o_joker', 'o_joker_pair', 'o_joker_trio', 'o_four_jokers'], after: [...INDICATOR.after!, 'Joker boleh dibuang, tapi setelah itu kamu tidak bisa menang di ronde itu.'] },
    {
      title: 'Turnamen 8 ronde',
      text: [
        'Meja ini dimulai sebagai turnamen 8 ronde dengan poin, bukan koin. Tidak ada yang poinnya berkurang.',
        'Tarikan sendiri: pemenang mendapat poin × 8. Dari buangan: pemenang mendapat poin × 6, pembuang tidak dapat apa-apa, dan dua pemain lain mendapat poin × 1.',
        'Kong memberi poin langsung untuk pembuatnya, juga kalau ronde berakhir seri.',
        'Kalau kamu melewatkan Menang yang sah, kamu tidak bisa menang sampai giliranmu berikutnya selesai.',
      ],
      rows: ['o_open_kong', 'o_concealed_kong'],
    },
  ],
  kim_classic: [
    {
      title: 'Meja KIM Klasik',
      text: ['Mahjong KIM gaya rumahan, sebelum ada ORAMA. Minimalnya 5 poin, dan bisa diganti jadi 3 atau 0. Memakai Joker (KIM) dan bunga.', 'Pola utama (dengan Joker / tanpa Joker):'],
      rows: ['all_chows', 'half_flush', 'all_pongs', 'seven_pairs', 'full_flush', 'red_dragon', 'green_dragon', 'white_dragon', 'pair_28', 'concealed', 'zimo'],
      after: ['Bedanya dengan ORAMA: nilai polanya lain, Kong dihitung sebagai poin tangan, dan aturan rumahnya bisa kamu atur sendiri.'],
    },
    {
      title: 'Pola besar',
      text: ['Jarang jadi, tapi bayarannya besar (dengan Joker / tanpa Joker):'],
      rows: ['small_three_dragons', 'four_concealed_pongs', 'big_three_dragons', 'small_four_winds', 'all_honors', 'all_terminals', 'big_four_winds', 'thirteen_orphans'],
      after: ['Klik polanya di panel poin saat bermain untuk melihat contoh tangannya.'],
    },
    { ...INDICATOR, rows: ['no_joker', 'joker', 'joker_pair', 'joker_pong', 'four_jokers', 'four_jokers_hand'], after: [...INDICATOR.after!, 'Sepasang atau trio Joker menggantikan nilai satuannya. Dengan 4 Joker kamu boleh langsung menang, atau terus bermain sampai tanganmu lengkap untuk nilai yang lebih besar.', 'Biasanya Joker tidak boleh dibuang. Ini bisa diubah di Permainan baru.'] },
    {
      title: 'Bunga dan bayaran',
      text: ['Bunga otomatis disisihkan dan diganti, dan poinnya ikut dihitung untuk minimum.'],
      groups: [{ tiles: 'RF1 RF2 RF3 RF4', label: 'bunga merah' }, { tiles: 'BF1 BF2 BF3 BF4', label: 'bunga hitam' }],
      rows: ['no_flowers', 'red_flower', 'seat_flower', 'four_red_flowers', 'four_black_flowers'],
      after: ['Pemenang mendapat 3 × poin × rate: pembuang membayar semuanya, atau dibagi tiga lawan kalau ditarik sendiri.'],
    },
  ],
  mcr: [
    {
      title: 'Meja MCR',
      text: ['Aturan pertandingan resmi Tiongkok, dengan 81 pola. Untuk menang perlu minimal 8 poin, dan bunga tidak ikut dihitung. Tidak ada Joker.', 'Ini meja paling sulit. Pola kecil saja jarang cukup, jadi pilih satu pola besar sejak awal:'],
      rows: ['m_mixed_straight', 'm_mixed_triple_chow', 'm_all_pungs', 'm_half_flush', 'm_mixed_shifted_chows', 'm_pure_straight', 'm_seven_pairs', 'm_full_flush'],
    },
    {
      title: 'Tiga pola andalan',
      text: ['Ketiganya cukup dari Chi, jadi paling mudah dibuat:'],
      groups: [
        { tiles: '1M 2M 3M 4P 5P 6P 7S 8S 9S', label: 'Mixed Straight: 1–9 dari tiga jenis' },
        { tiles: '4M 5M 6M 4P 5P 6P 4S 5S 6S', label: 'Mixed Triple Chow: Chi yang sama di tiga jenis' },
        { tiles: '2M 3M 4M 3P 4P 5P 4S 5S 6S', label: 'Mixed Shifted Chows: naik satu angka di tiap jenis (6 poin, perlu tambahan 2)' },
      ],
      after: ['Tambahan kecil yang sering didapat: semua Chi 2, tangan tertutup 2, semua angka 2 sampai 8 juga 2.'],
    },
    {
      title: 'Bayaran',
      text: [
        'Menang dari buangan: pembuang membayar 8 + poin tanganmu, dua lawan lain masing-masing 8.',
        'Tarikan sendiri: ketiga lawan masing-masing membayar 8 + poin tanganmu. Karena itu tarikan sendiri sangat menguntungkan.',
        'Tidak boleh Kong di giliran yang sama setelah Chi atau Pong.',
        'Kalau tombol Menang abu-abu, tanganmu lengkap tapi poinnya belum 8. Panel menunjukkan poin yang sudah kamu punya.',
      ],
    },
  ],
}
const TABS: (Table | 'basics')[] = ['basics', 'beginner', 'hk', 'orama108', 'kim_classic', 'mcr']

/** How to play, in a few short pages with the game's own tiles: the basics, and what is different at each table.
 * Opened from a button, never by itself. */
export function Guide({ start = 'basics', onClose }: { start?: Table | 'basics'; onClose: () => void }) {
  const lang = useStore((s) => s.lang)
  const t = DICTS[lang].guide
  const names = DICTS[lang].tableShort
  const [tab, setTab] = useState(start)
  const pages = tab !== 'basics' ? GUIDE_TABLES[tab] : lang === 'id' ? ID : EN
  const rows = useMemo(() => (tab === 'basics' ? [] : referenceTable(HouseRules.fromDict(GUIDE_RULES[tab]))), [tab])
  const [n, setN] = useState(0)
  const p = pages[n]
  return (
    <Modal className="guide-backdrop" onClose={onClose}>
      <div className="modal guide" role="dialog" aria-modal="true" aria-label={t.title} onClick={(e) => e.stopPropagation()}>
        <div className="guide-tabs" role="tablist">
          {TABS.map((x) => (
            <button
              key={x} role="tab" aria-selected={x === tab} className={x === tab ? 'on' : ''}
              ref={x === tab ? (e) => e?.scrollIntoView({ block: 'nearest', inline: 'center' }) : undefined}
              onClick={() => { setTab(x); setN(0) }}
            >
              {x === 'basics' ? t.basics : names[x]}
            </button>
          ))}
        </div>
        <div className="guide-head">
          <h2>{p.title}</h2>
          <span>{t.page(n + 1, pages.length)}</span>
        </div>
        <div className="guide-body" key={tab + n}>
          {p.text.map((x) => <p key={x}>{x}</p>)}
          {p.groups && (
            <div className="guide-groups">
              {p.groups.map((g) => (
                <div key={g.tiles + g.label} className="guide-group">
                  <div className="guide-tiles">
                    {g.tiles.split(' ').map((c, i) => <Tile key={i} kind={CODE_TO_KIND[c]} width={g.tiles.length > 20 ? 28 : 32} />)}
                  </div>
                  {g.label && <small>{g.label}</small>}
                </div>
              ))}
            </div>
          )}
          {p.spicy && (
            <table className="guide-spicy">
              <thead><tr><th>Faan</th><th>Half spicy</th><th>Full spicy</th></tr></thead>
              <tbody>
                {[3, 4, 5, 6, 7, 8, 9, 10].map((f) => (
                  <tr key={f} className={hkBasePoints(f, 'half') !== hkBasePoints(f, 'full') ? 'differs' : ''}>
                    <td>{f}</td><td>{hkBasePoints(f, 'half')}</td><td>{hkBasePoints(f, 'full')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {p.rows && (
            <div className="guide-rows">
              {p.rows.map((k) => rows.find((r) => r.key === k)).map((r) => r && (
                <div key={r.key}>
                  <span>{r.en} <small>{r.local.split(' · ')[0]}</small></span>
                  <b>{perWhat(r)}</b>
                </div>
              ))}
            </div>
          )}
          {p.after?.map((x) => <p key={x}>{x}</p>)}
        </div>
        <div className="modal-buttons">
          <button className="btn" onClick={() => (n ? setN(n - 1) : onClose())}>{n ? t.back : t.close}</button>
          <button className="btn primary" onClick={() => (n < pages.length - 1 ? setN(n + 1) : onClose())}>
            {n < pages.length - 1 ? t.next : t.done}
          </button>
        </div>
      </div>
    </Modal>
  )
}

export function GuideButton({ short }: { short?: boolean }) {
  const t = DICTS[useStore((s) => s.lang)].guide
  const [open, setOpen] = useState(false)
  // during a game: this table's own pages; a new player starts with the basics
  const table = useStore((s) => (s.rules as { ruleset?: Table } | null)?.ruleset)
  return (
    <>
      <button className={`btn ${short ? 'ghost-dark guide-short' : 'guide-btn'}`} onClick={() => setOpen(true)} aria-label={t.title} title={t.title}>
        {short ? '?' : t.title}
      </button>
      {open && <Guide start={short && !showTips() && table ? table : 'basics'} onClose={() => setOpen(false)} />}
    </>
  )
}

// ---------------------------------------------------------------- the first rounds
const KEY = 'jmi.tipRounds'
const TIP_ROUNDS = 2

/** Rounds a new player has finished (what the claim buttons do is explained during the first ones). Someone who
 * already played before this existed needs no tips. */
let done = (() => {
  const v = localStorage.getItem(KEY)
  if (v !== null) return Number(v) || 0
  const start = localStorage.getItem('jmi.lastOptions') ? TIP_ROUNDS : 0
  localStorage.setItem(KEY, String(start))
  return start
})()
export const showTips = () => done < TIP_ROUNDS
export const countTipRound = () => {
  if (done < TIP_ROUNDS) localStorage.setItem(KEY, String(++done))
}

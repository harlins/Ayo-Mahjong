import { useState } from 'react'
import { useStore } from '../store'
import { DICTS } from '../i18n'
import { CODE_TO_KIND } from '../engine/tiles'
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
      { tiles: 'E S W N', label: 'Angin' }, { tiles: 'RD GD WD', label: 'Naga' }, { tiles: 'RF1 BF1', label: 'Bunga' },
    ],
    after: [
      'Bunga tidak masuk ke set: ubin ini otomatis disisihkan dan diganti.',
      'Meja ORAMA dan KIM memakai Joker. Joker bisa menggantikan ubin apa saja, tapi hanya saat menang.',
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
      { tiles: 'E S W N', label: 'Winds' }, { tiles: 'RD GD WD', label: 'Dragons' }, { tiles: 'RF1 BF1', label: 'Flowers' },
    ],
    after: [
      'Flowers never join a set: they are laid aside and replaced for you.',
      'The ORAMA and KIM tables use Jokers. A Joker stands for any tile, but only when you win.',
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

/** How to play, in a few short pages with the game's own tiles. Opened from a button, never by itself. */
export function Guide({ onClose }: { onClose: () => void }) {
  const lang = useStore((s) => s.lang)
  const t = DICTS[lang].guide
  const pages = lang === 'id' ? ID : EN
  const [n, setN] = useState(0)
  const p = pages[n]
  return (
    <Modal className="guide-backdrop" onClose={onClose}>
      <div className="modal guide" role="dialog" aria-modal="true" aria-label={t.title} onClick={(e) => e.stopPropagation()}>
        <div className="guide-head">
          <h2>{p.title}</h2>
          <span>{t.page(n + 1, pages.length)}</span>
        </div>
        <div className="guide-body" key={n}>
          {p.text.map((x) => <p key={x}>{x}</p>)}
          {p.groups && (
            <div className="guide-groups">
              {p.groups.map((g) => (
                <div key={g.tiles + g.label} className="guide-group">
                  <div className="guide-tiles">
                    {g.tiles.split(' ').map((c, i) => <Tile key={i} kind={CODE_TO_KIND[c]} width={32} />)}
                  </div>
                  {g.label && <small>{g.label}</small>}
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
  return (
    <>
      <button className={`btn ${short ? 'ghost-dark guide-short' : 'guide-btn'}`} onClick={() => setOpen(true)} aria-label={t.title} title={t.title}>
        {short ? '?' : t.title}
      </button>
      {open && <Guide onClose={() => setOpen(false)} />}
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

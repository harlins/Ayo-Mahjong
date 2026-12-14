// Tile helpers; mirrors backend/app/engine/tiles.py

export const SUITS = ['M', 'P', 'S'] as const
export const WIND_CODES = ['E', 'S', 'W', 'N'] as const
export const WIND_ZH = ['東', '南', '西', '北']
export const WIND_EN = ['East', 'South', 'West', 'North']
export const WIND_ID = ['Timur', 'Selatan', 'Barat', 'Utara']

export function tileKind(id: number): number {
  return id < 136 ? Math.floor(id / 4) : 34 + (id - 136)
}

export function kindCode(k: number): string {
  if (k < 27) return `${(k % 9) + 1}${SUITS[Math.floor(k / 9)]}`
  if (k < 31) return WIND_CODES[k - 27]
  if (k < 34) return ['RD', 'GD', 'WD'][k - 31]
  if (k < 38) return `RF${k - 33}`
  return `BF${k - 37}`
}

export function kindName(k: number): string {
  if (k < 27) return `${(k % 9) + 1} ${['Characters', 'Dots', 'Bamboo'][Math.floor(k / 9)]}`
  if (k < 31) return `${WIND_EN[k - 27]} Wind`
  if (k < 34) return ['Red Dragon', 'Green Dragon', 'White Dragon'][k - 31]
  return `${k < 38 ? 'Red' : 'Black'} Flower ${((k - 34) % 4) + 1}`
}

export function sortTiles(ids: number[]): number[] {
  return [...ids].sort((a, b) => tileKind(a) - tileKind(b) || a - b)
}

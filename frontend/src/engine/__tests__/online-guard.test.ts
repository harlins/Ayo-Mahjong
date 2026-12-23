import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

it('10 games in a row start without the server, the next is locked until it answers', async () => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })
  let up = false
  vi.doMock('../../install', () => ({ framed: () => false }))
  vi.doMock('../../stats', () => ({ sendStats: async () => up }))
  const { LIMIT, checkBeforeGame, isLocked, retryServer } = await import('../../online-guard')
  expect(LIMIT).toBe(10)
  for (let n = 1; n <= 10; n++) expect(await checkBeforeGame()).toBe(true)
  expect(isLocked(Number(store.get('jmi.offlineGames')))).toBe(false)
  expect(await checkBeforeGame()).toBe(false)
  expect(isLocked(Number(store.get('jmi.offlineGames')))).toBe(true)
  up = true
  expect(await retryServer()).toBe(true)
  expect(await checkBeforeGame()).toBe(true)
  expect(store.get('jmi.offlineGames')).toBe('0')
})

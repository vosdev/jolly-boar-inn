import { describe, expect, it } from 'vitest'

import { BALLOON_COLOURS, BALLOON_POSES, BURST, LOOT, lootFrom, partyArt } from './party'
import { mulberry32 } from './seeded'

const FILES = import.meta.glob<string>('../assets/party/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
})

/** The size the file of `name` draws at. */
function drawn(name: string): { width: number; height: number } {
  const size = /width="(\d+)" height="(\d+)"/.exec(FILES[`../assets/party/${name}.svg`] ?? '')
  return { width: Number(size?.[1]), height: Number(size?.[2]) }
}

describe('the Party Room pieces', () => {
  const pieces = [
    ...LOOT.map(({ name, width, height }) => ({ name, width, height })),
    ...BALLOON_COLOURS.flatMap((colour) => [
      { name: `balloon-${colour}-1`, ...BALLOON_POSES[0] },
      { name: `balloon-${colour}-2`, ...BALLOON_POSES[1] },
      { name: `burst-${colour}`, ...BURST },
    ]),
  ]

  it.each(pieces)('gives $name the size its file draws at', ({ name, width, height }) => {
    expect(partyArt(name)).not.toBe('')
    expect(drawn(name)).toEqual({ width, height })
  })

  it('has no file that nothing draws', () => {
    expect(Object.keys(FILES)).toHaveLength(pieces.length)
  })
})

describe('lootFrom', () => {
  it('drops everything in time, coins most and the rares seldom', () => {
    const roll = mulberry32(7)
    const met = new Map<string, number>()
    for (let i = 0; i < 20_000; i++) {
      const { name } = lootFrom(roll)
      met.set(name, (met.get(name) ?? 0) + 1)
    }
    expect(met.size).toBe(LOOT.length)
    expect([...met].sort((a, b) => b[1] - a[1])[0]?.[0]).toBe('coins')
    const rares = [...met].filter(([name]) => /mask|cracker|godsword/.test(name))
    expect(rares).toHaveLength(5)
    expect(rares.reduce((sum, [, count]) => sum + count, 0) / 20_000).toBeLessThan(0.05)
  })
})

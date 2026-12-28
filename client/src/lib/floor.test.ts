import { describe, expect, it } from 'vitest'

import {
  BALLOON_COLOURS,
  type Drop,
  FLOORS,
  type FloorTheme,
  hasFloor,
  scatter,
  shade,
  SPRITES,
  VISITOR_ROOM,
} from './floor'
import { GROUNDS, stands } from './grounds'

const THEMES = Object.keys(FLOORS) as FloorTheme[]

const kinds = (drops: Drop[]): Set<string> =>
  new Set(drops.map((drop) => (drop.kind === 'sprite' ? drop.sprite : drop.kind)))

const BROTHERS = ['ahrim', 'dharok', 'guthan', 'karil', 'torag', 'verac']

const isBrother = (drop: Drop): boolean => drop.kind === 'sprite' && BROTHERS.includes(drop.sprite)

describe.each(THEMES)('scatter on the %s floor', (theme) => {
  const floor = FLOORS[theme]

  it('lays the same floor for the same seed and size', () => {
    expect(scatter(floor, 900, 1300, 31)).toEqual(scatter(floor, 900, 1300, 31))
  })

  it('scatters differently each visit', () => {
    expect(scatter(floor, 1280, 1280, 1)).not.toEqual(scatter(floor, 1280, 1280, 2))
  })

  it('leaves what already lies there when the page grows', () => {
    const short = scatter(floor, 1280, 1280, 77)
    const tall = scatter(floor, 1280, 2560, 77)
    expect(tall.slice(0, short.length)).toEqual(short)
    if (floor.chance > 0) expect(tall.length).toBeGreaterThan(short.length)
    else expect(tall).toEqual(short)
  })

  it('keeps everything on the floor', () => {
    for (const drop of scatter(floor, 333, 517, 9)) {
      expect(drop.x).toBeGreaterThan(0)
      expect(drop.y).toBeGreaterThan(0)
      expect(drop.x).toBeLessThan(Math.ceil(333 / floor.tile) * floor.tile)
      expect(drop.y).toBeLessThan(Math.ceil(517 / floor.tile) * floor.tile)
    }
  })

  it('drops on about its share of tiles', () => {
    const tiles = (2560 / floor.tile) * (5120 / floor.tile)
    const share = scatter(floor, 2560, 5120, 4242).length / tiles
    expect(Math.abs(share - floor.chance)).toBeLessThan(0.03)
  })

  it('lays nothing on a floor with no size', () => {
    expect(scatter(floor, 0, 0, 5)).toEqual([])
  })
})

describe('what lies on each floor', () => {
  const large = (theme: FloorTheme): Drop[] => scatter(FLOORS[theme], 2560, 5120, 99)

  it('strews the Party Room with balloons in the game colours and about one partyhat in six', () => {
    const drops = large('party_room')
    expect(kinds(drops)).toEqual(new Set(['balloon', 'hat']))
    const hats = drops.filter((drop) => drop.kind === 'hat').length
    expect(hats / drops.length).toBeGreaterThan(0.12)
    expect(hats / drops.length).toBeLessThan(0.22)
    const colours = new Set(drops.flatMap((drop) => (drop.kind === 'balloon' ? [drop.colour] : [])))
    expect([...colours].sort()).toEqual([...BALLOON_COLOURS].sort())
  })

  it('lays the Party Room exactly as before the other floors came', () => {
    const drops = scatter(FLOORS.party_room, 320, 192, 2024)
    expect(drops.map((drop) => [drop.kind, Math.round(drop.x), Math.round(drop.y)])).toEqual([
      ['balloon', 77, 37],
      ['balloon', 44, 88],
      ['hat', 282, 83],
      ['balloon', 207, 150],
    ])
    expect(drops[0]).toMatchObject({ colour: '#3ddd3a' })
    expect(drops[2]).toMatchObject({ angle: expect.closeTo(-13.9119, 4) })
  })

  it('strews the jungle with fruit, monkey nuts and the odd spider, mostly bananas and nuts', () => {
    const drops = large('jungle')
    expect(kinds(drops)).toEqual(
      new Set([
        'banana',
        'red_banana',
        'monkey_nuts',
        'pineapple',
        'coconut',
        'half_coconut',
        'jungle_spider',
      ]),
    )
    const staples = drops.filter(
      (drop) => drop.kind === 'sprite' && ['banana', 'monkey_nuts'].includes(drop.sprite),
    )
    expect(staples.length / drops.length).toBeGreaterThan(0.55)
  })

  it.each<[FloorTheme, Record<string, [number, number]>]>([
    [
      'pollnivneach',
      { magic_carpet: [1, 1], camel: [1, 2], desert_goat: [1, 1], scorpion: [1, 1] },
    ],
  ])('sends %s its few visitors, by the count, on a laptop and a wide screen', (theme, wanted) => {
    for (const width of [1512, 2560]) {
      const met: Record<string, Set<number>> = {}
      for (let seed = 0; seed < 200; seed++) {
        const drops = scatter(FLOORS[theme], width, 2000, seed)
        expect([...kinds(drops)].sort()).toEqual(Object.keys(wanted).sort())
        for (const sprite of Object.keys(wanted))
          (met[sprite] ??= new Set()).add(
            drops.filter((drop) => drop.kind === 'sprite' && drop.sprite === sprite).length,
          )
      }
      for (const [sprite, [least, most]] of Object.entries(wanted)) {
        expect(Math.min(...(met[sprite] ?? []))).toBe(least)
        expect(Math.max(...(met[sprite] ?? []))).toBe(most)
      }
    }
  })

  it.each([['pollnivneach', GROUNDS.town_roofs, 'magic_carpet']] as const)(
    'walks nobody in %s through a palm or a house, on any screen',
    (theme, ground, flier) => {
      for (const width of [390, 1024, 1512, 2560])
        for (let seed = 0; seed < 100; seed++)
          for (const drop of scatter(FLOORS[theme], width, 2000, seed)) {
            if (drop.kind !== 'sprite' || drop.sprite === flier) continue
            const { width: wide, height: tall } = SPRITES[drop.sprite]
            expect(stands(ground, drop.x, drop.y, wide, tall)).toBe(false)
          }
    },
  )

  it('strews Morytania with swamp lizards, araxytes, ghasts and the odd Blamish snail', () => {
    const drops = large('morytania')
    const snails = ['myre_snail', 'blood_snail', 'ochre_snail', 'bruise_snail', 'bark_snail']
    const creatures = drops.filter((drop) => !isBrother(drop))
    expect(kinds(creatures)).toEqual(new Set(['swamp_lizard', 'araxyte', 'ghast', ...snails]))
    const found = drops.filter((drop) => drop.kind === 'sprite' && snails.includes(drop.sprite))
    expect(found.length / drops.length).toBeLessThan(0.3)
  })

  it('sends exactly one Barrows brother to Morytania each visit, and each of the six in turn', () => {
    const met = new Set<string>()
    for (let seed = 0; seed < 200; seed++) {
      const drops = scatter(FLOORS.morytania, 1512, 2000, seed)
      const found = drops.filter(isBrother)
      expect(found).toHaveLength(1)
      for (const brother of kinds(found)) met.add(brother)
    }
    expect([...met].sort()).toEqual(BROTHERS)
  })

  it.each([390, 1512, 2560])('stands him clear, by the edge of the first screen at %i', (width) => {
    for (let seed = 0; seed < 200; seed++) {
      const [brother, ...rest] = scatter(FLOORS.morytania, width, 2000, seed)
      if (!brother || !isBrother(brother)) throw new Error('no brother')
      const inset = Math.min(brother.x, width - brother.x)
      expect(inset).toBeGreaterThanOrEqual(11)
      expect(inset).toBeLessThanOrEqual(Math.max(16, Math.ceil(width * 0.08)))
      expect(brother.y).toBeLessThanOrEqual(600)
      for (const drop of rest)
        expect(Math.hypot(drop.x - brother.x, drop.y - brother.y)).toBeGreaterThan(VISITOR_ROOM - 2)
    }
  })

  it('keeps the brothers out of every other floor', () => {
    for (const theme of THEMES.filter((name) => name !== 'morytania'))
      expect(large(theme).some(isBrother)).toBe(false)
  })

  it('sends one bunny, one guard and three to five implings to Prifddinas each visit', () => {
    const counts = new Set<number>()
    for (let seed = 0; seed < 200; seed++) {
      const drops = scatter(FLOORS.prifddinas, 1512, 2000, seed)
      const count = (sprite: string): number =>
        drops.filter((drop) => drop.kind === 'sprite' && drop.sprite === sprite).length
      expect(count('prifddinas_rabbit')).toBe(1)
      expect(count('elf_guard')).toBe(1)
      counts.add(count('crystal_impling'))
      expect(drops).toHaveLength(2 + count('crystal_impling'))
    }
    expect([...counts].sort()).toEqual([3, 4, 5])
  })

  it.each([1512, 2560])('keeps them apart, toward the edges, under the symbols at %i', (width) => {
    for (let seed = 0; seed < 200; seed++) {
      const drops = scatter(FLOORS.prifddinas, width, 2000, seed)
      for (const [at, drop] of drops.entries()) {
        expect(Math.min(drop.x, width - drop.x)).toBeLessThanOrEqual(Math.ceil(width * 0.14))
        expect(drop.y).toBeGreaterThanOrEqual(380)
        expect(drop.y).toBeLessThanOrEqual(720)
        for (const other of drops.slice(at + 1))
          expect(Math.hypot(drop.x - other.x, drop.y - other.y)).toBeGreaterThanOrEqual(
            VISITOR_ROOM,
          )
      }
    }
  })

  it('lays sprites on whole pixels, mirrored at random but never turned', () => {
    const sprites = large('morytania').flatMap((drop) => (drop.kind === 'sprite' ? [drop] : []))
    for (const drop of sprites) {
      expect(Number.isInteger(drop.x) && Number.isInteger(drop.y)).toBe(true)
      expect(drop).not.toHaveProperty('angle')
    }
    const mirrored = sprites.filter((drop) => drop.mirrored).length / sprites.length
    expect(mirrored).toBeGreaterThan(0.4)
    expect(mirrored).toBeLessThan(0.6)
  })
})

describe('SPRITES', () => {
  const files = import.meta.glob<string>('../assets/sprites/*.svg', {
    query: '?raw',
    import: 'default',
    eager: true,
  })

  it.each(Object.keys(SPRITES) as (keyof typeof SPRITES)[])(
    'gives %s the size its file draws at',
    (name) => {
      const source = files[`../assets/sprites/${name.replaceAll('_', '-')}.svg`]
      const size = /width="(\d+)" height="(\d+)"/.exec(source ?? '')
      expect(size?.slice(1).map(Number)).toEqual([SPRITES[name].width, SPRITES[name].height])
    },
  )
})

describe('hasFloor', () => {
  it('knows the themes that strew their floor', () => {
    expect(THEMES.every(hasFloor)).toBe(true)
    expect(hasFloor('jolly')).toBe(false)
    expect(hasFloor('toString')).toBe(false)
    expect(hasFloor(undefined)).toBe(false)
  })
})

describe('shade', () => {
  it('moves a colour toward another by a share', () => {
    expect(shade('#e8513f', '#ffffff', 0)).toBe('#e8513f')
    expect(shade('#e8513f', '#000000', 1)).toBe('#000000')
    expect(shade('#000000', '#ffffff', 0.5)).toBe('#808080')
  })
})

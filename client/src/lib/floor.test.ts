import { describe, expect, it } from 'vitest'

import {
  balloonAt,
  type Drop,
  FLOORS,
  type FloorTheme,
  hasFloor,
  layRugs,
  scatter,
  SPRITES,
  TILE,
  VISITOR_ROOM,
  LIGHTS_END,
  RUG,
  RUG_COLOURS,
  lurk,
} from './floor'
import { GROUNDS, stands } from './grounds'
import { LURKERS } from './lurkers'
import { BALLOON_COLOURS, BALLOON_POSES, BURST, LOOT } from './party'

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
    const visits = Array.from({ length: 10 }, (_, seed) =>
      JSON.stringify(scatter(floor, 1280, 1280, seed)),
    )
    expect(new Set(visits).size).toBeGreaterThan(1)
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

  it('strews the Party Room with balloons of every colour, and about one drop in five', () => {
    const drops = large('party_room')
    expect(kinds(drops)).toEqual(new Set(['balloon', 'loot']))
    const loot = drops.filter((drop) => drop.kind === 'loot')
    expect(loot.length / drops.length).toBeGreaterThan(0.15)
    expect(loot.length / drops.length).toBeLessThan(0.25)
    const colours = new Set(drops.flatMap((drop) => (drop.kind === 'balloon' ? [drop.colour] : [])))
    expect([...colours].sort()).toEqual([...BALLOON_COLOURS].sort())
  })

  it('strews every kind of drop in time', () => {
    const met = new Set<string>()
    for (let seed = 0; seed < 20; seed++)
      for (const drop of scatter(FLOORS.party_room, 2560, 5120, seed))
        if (drop.kind === 'loot') met.add(drop.loot.name)
    expect(met.size).toBe(LOOT.length)
  })

  it('lands everything in the Party Room on the middle of a square, and inside it', () => {
    for (const drop of large('party_room'))
      expect([drop.x % TILE, drop.y % TILE]).toEqual([TILE / 2, TILE / 2])
    for (const { width, height } of [...LOOT, ...BALLOON_POSES, BURST])
      expect(Math.max(width, height)).toBeLessThan(TILE)
  })

  it('finds the balloon under a click anywhere on its square, and nothing else', () => {
    const floor = FLOORS.party_room
    const drops = large('party_room')
    const balloon = drops.find((drop) => drop.kind === 'balloon')!
    const reach = TILE / 2 - 1
    expect(balloonAt(floor, drops, balloon.x, balloon.y)).toBe(balloon)
    expect(balloonAt(floor, drops, balloon.x - reach, balloon.y + reach)).toBe(balloon)
    expect(balloonAt(floor, drops, balloon.x - TILE, balloon.y)).not.toBe(balloon)
    const loot = drops.find((drop) => drop.kind === 'loot')!
    expect(balloonAt(floor, drops, loot.x, loot.y)).toBeUndefined()
  })

  it.each<[FloorTheme, Record<string, [number, number]>]>([
    [
      'jungle',
      { monkey: [1, 1], tropical_wagtail: [1, 1], bush_snake: [1, 1], jungle_spider: [1, 2] },
    ],
    ['pollnivneach', { camel: [2, 5] }],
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

  it.each([
    ['jungle', GROUNDS.jungle_trail, 'tropical_wagtail'],
    ['pollnivneach', GROUNDS.town_roofs, null],
  ] as const)(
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

  it('lays a rug of new colours on the roofs each visit, wherever the town repeats', () => {
    const { rugs, boxes, width } = GROUNDS.town_roofs
    const looks = new Set<string>()
    for (let seed = 0; seed < 50; seed++) {
      const laid = layRugs(FLOORS.pollnivneach, 2560, 1000, seed)
      expect(laid).toHaveLength(2 * rugs.length)
      const [first, again] = [laid.slice(0, rugs.length), laid.slice(rugs.length)]
      expect(first.map(({ x, y }) => [x, y])).toEqual(rugs)
      expect(again.map(({ x, y }) => [x - width, y])).toEqual(rugs)
      expect(new Set(first.map(({ colours }) => colours)).size).toBe(RUG_COLOURS.length)
      looks.add(first.map(({ colours }) => colours.field).join())
    }
    expect(looks.size).toBeGreaterThan(40)
    for (const [x, y] of rugs)
      expect(
        boxes.some(
          ([left, top, wide, tall]) =>
            x - RUG.width / 2 >= left &&
            x + RUG.width / 2 <= left + wide &&
            y - RUG.height / 2 >= top &&
            y + RUG.height / 2 <= top + tall,
        ),
      ).toBe(true)
  })

  it('keeps the rugs as they lie when the page grows, and out of every other floor', () => {
    const short = layRugs(FLOORS.pollnivneach, 1512, 900, 7)
    expect(layRugs(FLOORS.pollnivneach, 1512, 3000, 7).slice(0, short.length)).toEqual(short)
    for (const theme of THEMES.filter((name) => name !== 'pollnivneach'))
      expect(layRugs(FLOORS[theme], 1512, 900, 7)).toEqual([])
  })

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

  it('hangs the skeleton on one side of the Wilderness and the lever on the other', () => {
    const lefts = new Set<string>()
    for (let seed = 0; seed < 60; seed++) {
      const drops = scatter(FLOORS.wilderness, 1512, 2000, seed).filter(
        (drop) => drop.kind === 'sprite',
      )
      expect(drops.map((drop) => drop.sprite).sort()).toEqual(['hanging_skeleton', 'lever', 'web'])
      const at = (sprite: string) => drops.find((drop) => drop.sprite === sprite)!.x < 756
      expect(at('hanging_skeleton')).toBe(at('web'))
      expect(at('hanging_skeleton')).not.toBe(at('lever'))
      for (const drop of drops) expect(drop.mirrored).toBe(drop.x > 756)
      lefts.add(at('lever') ? 'lever' : 'skeleton')
    }
    expect(lefts.size).toBe(2)
  })

  it('looms each of the Wilderness monsters in turn, on the side of the lever', () => {
    const met = new Set<string>()
    for (let seed = 0; seed < 300; seed++) {
      const looming = lurk(FLOORS.wilderness, 1512, seed)
      if (!looming) throw new Error('nobody looms')
      const lever = scatter(FLOORS.wilderness, 1512, 2000, seed).find(
        (drop) => drop.kind === 'sprite' && drop.sprite === 'lever',
      )
      expect(looming.right).toBe(lever!.x > 756)
      expect(lurk(FLOORS.wilderness, 390, seed)?.right).toBe(true)
      met.add(looming.lurker.name)
    }
    expect([...met].sort()).toEqual(LURKERS.map((lurker) => lurker.name).sort())
    for (const theme of THEMES.filter((name) => name !== 'wilderness'))
      expect(lurk(FLOORS[theme], 1512, 1)).toBeNull()
  })

  it('hangs nothing in the Wilderness behind a light, and nothing at all on a phone', () => {
    expect(scatter(FLOORS.wilderness, 390, 2000, 1)).toEqual([])
    for (const width of [800, 1024, 1512, 2560])
      for (let seed = 0; seed < 100; seed++)
        for (const drop of scatter(FLOORS.wilderness, width, 2000, seed)) {
          if (drop.kind !== 'sprite') continue
          const { height } = SPRITES[drop.sprite]
          expect(drop.y - Math.floor(height / 2)).toBeGreaterThanOrEqual(LIGHTS_END)
        }
  })

  it('keeps the raven and the revenant for a wall with room for them', () => {
    const hung = (width: number) => kinds(scatter(FLOORS.wilderness, width, 2000, 3))
    for (const extra of ['raven', 'revenant_imp']) {
      expect(hung(1512)).not.toContain(extra)
      expect(hung(2560)).toContain(extra)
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

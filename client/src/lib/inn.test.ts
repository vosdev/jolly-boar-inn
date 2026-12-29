/** The inn's drinks: new each visit, on their shelves, counter and tables, and never without a beer. */

import { describe, expect, it } from 'vitest'

import barSource from '../assets/textures/inn-bar.svg?raw'
import floorSource from '../assets/textures/inn-floor.svg?raw'
import taproomSource from '../assets/textures/inn-taproom.svg?raw'
import {
  COUNTER,
  FOOT,
  INN,
  type Placed,
  setCounter,
  setTables,
  SHELVES,
  stockShelves,
  TABLES,
} from './inn'
import { BAR_DRINKS, BAR_SHEET, TABLE_DRINKS, TABLE_SHEET } from './innDrinks'

const SEEDS = Array.from({ length: 100 }, (_, seed) => seed * 7919)
const LAYOUTS = { stockShelves, setCounter, setTables }

const names = (placed: Placed[]): string[] => placed.map(({ drink }) => drink[0])
const beers = (placed: Placed[]): Placed[] => placed.filter(({ drink }) => drink[1] === 'beer')
const foot = ({ y, drink }: Placed): number => y + drink[5] - FOOT

describe.each(Object.entries(LAYOUTS))('%s', (_, lay) => {
  it('lays the same drinks for the same seed, and others on another visit', () => {
    expect(lay(1512, 5)).toEqual(lay(1512, 5))
    expect(new Set(SEEDS.map((seed) => names(lay(1512, seed)).join())).size).toBe(100)
  })

  it('leaves the first drink where it stands when the window grows', () => {
    expect(lay(2560, 5)[0]).toEqual(lay(1512, 5)[0])
  })

  it('lays only what stands on its texture, never on the floor under it', () => {
    for (const drink of lay(2560, 5)) expect(foot(drink)).toBeLessThan(INN.height)
  })
})

describe('stockShelves', () => {
  it('stands every bottle on a shelf, between two posts, clear of the next one', () => {
    for (const seed of SEEDS) {
      const placed = stockShelves(2560, seed)
      for (const [at, bottle] of placed.entries()) {
        expect(SHELVES.feet).toContain(foot(bottle))
        const into = (bottle.x - SHELVES.from + SHELVES.every) % SHELVES.every
        expect(into).toBeGreaterThanOrEqual(0)
        expect(into + bottle.drink[4]).toBeLessThanOrEqual(SHELVES.to - SHELVES.from)
        const before = placed[at - 1]
        if (before && foot(before) === foot(bottle) && before.x < bottle.x)
          expect(before.x + before.drink[4]).toBeLessThanOrEqual(bottle.x)
      }
    }
  })

  it('shows every bottle there is on a laptop, and leaves about half of the shelves bare', () => {
    const bottles = BAR_DRINKS.filter(([, kind]) => kind === 'bottle')
    let taken = 0
    for (const seed of SEEDS) {
      const placed = stockShelves(1640, seed).filter(({ x }) => x < 1640)
      expect(new Set(names(placed)).size).toBe(bottles.length)
      for (const { x, drink } of placed) if (x >= SHELVES.from) taken += drink[4]
    }
    const shelves = 3 * 3.2 * (SHELVES.to - SHELVES.from)
    const share = taken / SEEDS.length / shelves
    expect(share).toBeGreaterThan(0.44)
    expect(share).toBeLessThan(0.56)
  })
})

describe('setCounter', () => {
  it('stands no bottle on it, and always a beer left of the page, on a laptop and a phone', () => {
    for (const seed of SEEDS)
      for (const width of [390, 1512, 2560]) {
        const placed = setCounter(width, seed)
        expect(placed.some(({ drink }) => drink[1] === 'bottle')).toBe(false)
        for (const drink of placed) expect(foot(drink)).toBe(COUNTER)
        expect(Math.min(...beers(placed).map(({ x }) => x))).toBeLessThan(276)
      }
  })
})

describe('setTables', () => {
  it('stands one to four drinks on every table, one of them always a beer', () => {
    for (const seed of SEEDS) {
      const placed = setTables(1640, seed)
      let found = 0
      for (const spots of TABLES) {
        const here = placed.filter((drink) =>
          spots.some(
            ([x, y]) => foot(drink) === y && Math.abs(drink.x + drink.drink[4] / 2 - x) <= 1,
          ),
        )
        expect(here.length).toBeGreaterThanOrEqual(1)
        expect(here.length).toBeLessThanOrEqual(4)
        expect(beers(here).length).toBeGreaterThanOrEqual(1)
        found += here.length
      }
      expect(found).toBe(placed.length)
    }
  })
})

describe('the pictures', () => {
  it('repeats both rooms, and the floor under them, at the size the drinks are laid for', () => {
    for (const source of [barSource, taproomSource, floorSource])
      expect(source).toContain(`width="${INN.width}" height="${INN.height}"`)
  })

  it.each([
    ['bar', BAR_DRINKS, BAR_SHEET],
    ['tables', TABLE_DRINKS, TABLE_SHEET],
  ] as const)('keeps every drink for the %s on its sheet, with one beer', (_, drinks, sheet) => {
    expect(new Set(drinks.map(([name]) => name)).size).toBe(drinks.length)
    expect(drinks.filter(([, kind]) => kind === 'beer')).toHaveLength(1)
    for (const [, , x, y, width, height] of drinks) {
      expect(x + width).toBeLessThanOrEqual(sheet.width)
      expect(y + height).toBeLessThanOrEqual(sheet.height)
    }
  })
})

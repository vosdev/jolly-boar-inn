/**
 * The drinks in Jolly's two rooms (`components/Inn.svelte`), set out afresh each visit: bottles
 * on the bar's shelves, pints and cocktails along its counter, and a few drinks on every table
 * of the taproom. Measured from `inn-bar.svg` and `inn-taproom.svg`, which repeat across
 * the page but never down it: redraw one, and its places change with it.
 */

import { BAR_DRINKS, type Drink, TABLE_DRINKS } from './innDrinks'
import { mulberry32, shuffle } from './seeded'

/** One repeat of either room's texture; under its height lies only the floor. */
export const INN = { width: 1640, height: 1240 }

/** The bar's shelves: where bottles stand, and between which posts, a bay every `every` px. */
export const SHELVES = { feet: [438, 536, 634], every: 410, from: 326, to: 692 }

/** Where the drinks on the counter stand. */
export const COUNTER = 740

/** The spots for a drink on each of the taproom's tables, on one repeat of its texture. */
export const TABLES: readonly (readonly (readonly [number, number])[])[] = [
  [
    [224, 374],
    [143, 368],
    [165, 418],
    [218, 408],
    [132, 397],
  ],
  [
    [650, 339],
    [690, 361],
    [728, 337],
    [766, 358],
    [795, 338],
  ],
  [
    [1370, 359],
    [1410, 381],
    [1448, 357],
    [1486, 378],
    [1515, 358],
  ],
  [
    [1104, 574],
    [1023, 568],
    [1045, 618],
    [1098, 608],
    [1012, 597],
  ],
  [
    [570, 739],
    [610, 761],
    [648, 737],
    [686, 758],
    [715, 738],
  ],
  [
    [1524, 794],
    [1443, 788],
    [1465, 838],
    [1518, 828],
    [1432, 817],
  ],
  [
    [1104, 1014],
    [1023, 1008],
    [1045, 1058],
    [1098, 1048],
    [1012, 1037],
  ],
  [
    [120, 1009],
    [160, 1031],
    [198, 1007],
    [236, 1028],
    [265, 1008],
  ],
  [
    [344, 669],
    [263, 663],
    [285, 713],
    [338, 703],
    [252, 692],
  ],
]

/** The shadow under a drink's foot, at the bottom of its box. */
export const FOOT = 4

/** A drink where it stands: the left and top of its box on the page. */
export interface Placed {
  drink: Drink
  x: number
  y: number
}

/** Deals `drinks` in a random order, every one before any comes again. */
function deck(drinks: readonly Drink[], roll: () => number): () => Drink {
  let left: number[] = []
  return () => {
    if (left.length === 0) left = shuffle(drinks.length, roll)
    return drinks[left.pop()!]!
  }
}

/** How often a shelf leaves a gap before its next bottle, and how wide, in px. */
const GAP = { chance: 0.42, least: 40, more: 74 }

/** The bottles on the bar's shelves, on a page `width` px wide. */
export function stockShelves(width: number, seed: number): Placed[] {
  const placed: Placed[] = []
  const roll = mulberry32(seed)
  const next = deck(
    BAR_DRINKS.filter(([, kind]) => kind === 'bottle'),
    roll,
  )
  // A bottle that found no room waits for the next shelf, so none is passed over.
  let drink = next()
  for (let bay = SHELVES.from - SHELVES.every; bay < width; bay += SHELVES.every)
    for (const feet of SHELVES.feet) {
      let x = bay + Math.floor(roll() * 24)
      for (;;) {
        if (roll() < GAP.chance) x += GAP.least + Math.floor(roll() * GAP.more)
        const [, , , , wide, tall] = drink
        if (x + wide > bay + SHELVES.to - SHELVES.from) break
        if (x + wide > 0) {
          placed.push({ drink, x, y: feet + FOOT - tall })
          drink = next()
        }
        x += wide + Math.floor(roll() * 6)
      }
    }
  return placed
}

/** The drinks along the bar's counter, a pint of beer among the first few. */
export function setCounter(width: number, seed: number): Placed[] {
  const cups = BAR_DRINKS.filter(([, kind]) => kind !== 'bottle')
  const beer = cups.find(([, kind]) => kind === 'beer')!
  const placed: Placed[] = []
  const roll = mulberry32(~seed)
  const next = deck(cups, roll)
  const beerAt = Math.floor(roll() * 2)
  let x = 14 + Math.floor(roll() * 40)
  for (let n = 0; x < width; n++) {
    const drink = n === beerAt ? beer : next()
    placed.push({ drink, x, y: COUNTER + FOOT - drink[5] })
    x += drink[4] + (roll() < 0.4 ? 4 : 50 + Math.floor(roll() * 90))
  }
  return placed
}

/** The drinks on the taproom's tables: one to four on each, always a pint of beer among them. */
export function setTables(width: number, seed: number): Placed[] {
  const beer = TABLE_DRINKS.find(([, kind]) => kind === 'beer')!
  const placed: Placed[] = []
  for (let column = 0; column * INN.width < width; column++) {
    const roll = mulberry32((seed ^ Math.imul(column + 1, 0x9e3779b1)) >>> 0)
    const next = deck(TABLE_DRINKS, roll)
    for (const spots of TABLES) {
      const count = 1 + Math.floor(roll() * 4)
      shuffle(spots.length, roll)
        .slice(0, count)
        .map((at, n) => ({ spot: spots[at]!, drink: n === 0 ? beer : next() }))
        // The nearer drink stands in front of the farther one.
        .sort((a, b) => a.spot[1] - b.spot[1])
        .forEach(({ spot: [x, y], drink }) =>
          placed.push({
            drink,
            x: Math.round(x + column * INN.width - drink[4] / 2),
            y: y + FOOT - drink[5],
          }),
        )
    }
  }
  return placed
}

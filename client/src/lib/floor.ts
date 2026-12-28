/**
 * What lies on a theme's floor: one chance per tile, scattered fresh each visit.
 *
 * Each tile draws from its own generator, seeded by the visit's seed and its place on the
 * floor, so a page that grows only adds drops below the old ones. Re-rolling the whole
 * floor would make every drop jump whenever a panel opened.
 */

import ahrim from '../assets/sprites/ahrim.svg'
import araxyte from '../assets/sprites/araxyte.svg'
import banana from '../assets/sprites/banana.svg'
import barkSnail from '../assets/sprites/bark-snail.svg'
import bloodSnail from '../assets/sprites/blood-snail.svg'
import bruiseSnail from '../assets/sprites/bruise-snail.svg'
import camel from '../assets/sprites/camel.svg'
import coconut from '../assets/sprites/coconut.svg'
import crystalImpling from '../assets/sprites/crystal-impling.svg'
import desertGoat from '../assets/sprites/desert-goat.svg'
import dharok from '../assets/sprites/dharok.svg'
import elfGuard from '../assets/sprites/elf-guard.svg'
import ghast from '../assets/sprites/ghast.svg'
import guthan from '../assets/sprites/guthan.svg'
import halfCoconut from '../assets/sprites/half-coconut.svg'
import jungleSpider from '../assets/sprites/jungle-spider.svg'
import karil from '../assets/sprites/karil.svg'
import magicCarpet from '../assets/sprites/magic-carpet.svg'
import monkeyNuts from '../assets/sprites/monkey-nuts.svg'
import myreSnail from '../assets/sprites/myre-snail.svg'
import ochreSnail from '../assets/sprites/ochre-snail.svg'
import pineapple from '../assets/sprites/pineapple.svg'
import prifddinasRabbit from '../assets/sprites/prifddinas-rabbit.svg'
import redBanana from '../assets/sprites/red-banana.svg'
import scorpion from '../assets/sprites/scorpion.svg'
import swampLizard from '../assets/sprites/swamp-lizard.svg'
import torag from '../assets/sprites/torag.svg'
import verac from '../assets/sprites/verac.svg'
import { type Ground, GROUNDS, stands } from './grounds'
import { mulberry32 } from './seeded'

/** The side of one flagstone, matching the squares in `party-floor.svg`. */
export const TILE = 64

/** Of what lies on the Party Room's floor, about one in six is Party Pete's red partyhat. */
export const HAT_CHANCE = 1 / 6

/** The balloon colours of the drop party, sampled from the game. */
export const BALLOON_COLOURS = [
  '#e8513f',
  '#3ddd3a',
  '#86c45a',
  '#3aa6dd',
  '#353cd6',
  '#e2df3a',
  '#d464ea',
  '#efeee8',
] as const

/** The partyhat and the balloons' ties: fixed art, the same under any palette. */
export const ART = {
  hatBack: '#7f1b0e',
  hatFront: '#a52714',
  hatLight: '#c23a20',
  hatFold: '#b8301a',
  hatShadow: '#8a1e10',
  hatOutline: '#4a0d07',
  tie: '#8a6a38',
} as const

/** The game's sprites lying on the other floors, at their size in pixels (`assets/sprites/`). */
export const SPRITES = {
  banana: { url: banana, width: 25, height: 23 },
  red_banana: { url: redBanana, width: 25, height: 23 },
  monkey_nuts: { url: monkeyNuts, width: 29, height: 17 },
  pineapple: { url: pineapple, width: 24, height: 26 },
  coconut: { url: coconut, width: 20, height: 22 },
  half_coconut: { url: halfCoconut, width: 21, height: 19 },
  jungle_spider: { url: jungleSpider, width: 35, height: 23 },
  camel: { url: camel, width: 67, height: 74 },
  desert_goat: { url: desertGoat, width: 47, height: 56 },
  scorpion: { url: scorpion, width: 57, height: 39 },
  magic_carpet: { url: magicCarpet, width: 170, height: 100 },
  swamp_lizard: { url: swampLizard, width: 29, height: 32 },
  araxyte: { url: araxyte, width: 36, height: 26 },
  ghast: { url: ghast, width: 44, height: 29 },
  myre_snail: { url: myreSnail, width: 26, height: 26 },
  blood_snail: { url: bloodSnail, width: 26, height: 26 },
  ochre_snail: { url: ochreSnail, width: 26, height: 26 },
  bruise_snail: { url: bruiseSnail, width: 26, height: 26 },
  bark_snail: { url: barkSnail, width: 26, height: 26 },
  ahrim: { url: ahrim, width: 27, height: 71 },
  dharok: { url: dharok, width: 27, height: 71 },
  guthan: { url: guthan, width: 23, height: 74 },
  karil: { url: karil, width: 32, height: 56 },
  torag: { url: torag, width: 27, height: 56 },
  verac: { url: verac, width: 25, height: 60 },
  crystal_impling: { url: crystalImpling, width: 45, height: 57 },
  prifddinas_rabbit: { url: prifddinasRabbit, width: 36, height: 54 },
  elf_guard: { url: elfGuard, width: 38, height: 87 },
} as const

export type Sprite = keyof typeof SPRITES

export type Drop =
  | { kind: 'balloon'; x: number; y: number; angle: number; colour: string }
  | { kind: 'hat'; x: number; y: number; angle: number }
  | { kind: 'sprite'; x: number; y: number; sprite: Sprite; mirrored: boolean }

/** One theme's floor: how big a tile is, how often one holds something, and what. */
export interface Floor {
  tile: number
  /** The share of tiles with something on them; 0 where only visitors walk. */
  chance: number
  /** What lies at `x`, `y`, from that tile's generator. */
  drop?: (x: number, y: number, roll: () => number) => Drop
  visitors?: Visitors
}

/** Who walks a floor by the count rather than by the tile. */
export interface Visitors {
  /** The band of the page they keep to, in px from its top. */
  from: number
  to: number
  /** What they walk round. A visitor that finds no way round it stays home. */
  ground?: Ground
  groups: readonly Group[]
}

/** Between `least` and `most` visitors, each one of `who`. */
export interface Group {
  who: readonly [Sprite, ...Sprite[]]
  least: number
  most: number
  /** How far in from the left or right edge they come, as a share of the width. */
  reach: number
  /** Over whatever stands on the ground, rather than round it. */
  flies?: boolean
}

function party(x: number, y: number, roll: () => number): Drop {
  if (roll() < HAT_CHANCE) return { kind: 'hat', x, y, angle: roll() * 50 - 25 }
  const colour = BALLOON_COLOURS[Math.floor(roll() * BALLOON_COLOURS.length)] ?? '#e8513f'
  return { kind: 'balloon', x, y, angle: roll() * 360, colour }
}

/**
 * Sprites picked by weight, mirrored at random but never turned: pixel art turned off the
 * grid blurs. Whole pixels keep them sharp.
 */
function strew(weights: [[Sprite, number], ...[Sprite, number][]]): NonNullable<Floor['drop']> {
  const total = weights.reduce((sum, [, weight]) => sum + weight, 0)
  return (x, y, roll) => {
    let pick = roll() * total
    const found = weights.find(([, weight]) => (pick -= weight) < 0)
    const sprite = found?.[0] ?? weights[0][0]
    return { kind: 'sprite', x: Math.round(x), y: Math.round(y), sprite, mirrored: roll() < 0.5 }
  }
}

/** The themes that strew their floor, and what lies on each. */
export const FLOORS = {
  // Roughly one balloon to every two or three flagstones, as on the floor in game.
  party_room: { tile: TILE, chance: 0.4, drop: party },
  jungle: {
    tile: TILE,
    chance: 0.4,
    drop: strew([
      ['banana', 4],
      ['monkey_nuts', 4],
      ['red_banana', 1],
      ['pineapple', 1],
      ['coconut', 1],
      ['half_coconut', 1],
      ['jungle_spider', 1],
    ]),
  },
  // The ground is a picture of its own, so only a few visitors walk it.
  pollnivneach: {
    tile: TILE,
    chance: 0,
    visitors: {
      from: 110,
      to: 720,
      ground: GROUNDS.town_roofs,
      groups: [
        { who: ['magic_carpet'], least: 1, most: 1, reach: 0.12, flies: true },
        { who: ['camel'], least: 1, most: 2, reach: 0.16 },
        { who: ['desert_goat'], least: 1, most: 1, reach: 0.16 },
        { who: ['scorpion'], least: 1, most: 1, reach: 0.16 },
      ],
    },
  },
  // Sparse, so the tree shadows on the ground stay the picture.
  morytania: {
    tile: TILE,
    chance: 0.1,
    drop: strew([
      ['swamp_lizard', 8],
      ['araxyte', 8],
      ['ghast', 6],
      ['myre_snail', 1],
      ['blood_snail', 1],
      ['ochre_snail', 1],
      ['bruise_snail', 1],
      ['bark_snail', 1],
    ]),
    visitors: {
      from: 120,
      to: 600,
      groups: [
        {
          who: ['ahrim', 'dharok', 'guthan', 'karil', 'torag', 'verac'],
          least: 1,
          most: 1,
          reach: 0.08,
        },
      ],
    },
  },
  // The glade is busy enough with its own grass and crystal, so nothing is strewn on it. They
  // keep below the clan symbols.
  prifddinas: {
    tile: TILE,
    chance: 0,
    visitors: {
      from: 380,
      to: 720,
      groups: [
        { who: ['elf_guard'], least: 1, most: 1, reach: 0.08 },
        { who: ['prifddinas_rabbit'], least: 1, most: 1, reach: 0.08 },
        { who: ['crystal_impling'], least: 3, most: 5, reach: 0.14 },
      ],
    },
  },
} as const satisfies Record<string, Floor>

export type FloorTheme = keyof typeof FLOORS

/** True for a theme that strews its floor. */
export function hasFloor(theme: string | undefined): theme is FloorTheme {
  return theme !== undefined && Object.hasOwn(FLOORS, theme)
}

/** `colour` in shadow, for the facets turned from the light. */
export function darker(colour: string, share: number): string {
  return shade(colour, '#000000', share)
}

/** `colour` in the light. */
export function lighter(colour: string, share: number): string {
  return shade(colour, '#ffffff', share)
}

function tileSeed(seed: number, column: number, row: number): number {
  return (seed ^ Math.imul(column + 1, 0x9e3779b1) ^ Math.imul(row + 1, 0x85ebca77)) >>> 0
}

/** How close to a visitor's middle nothing else lies. */
export const VISITOR_ROOM = 64

/** Tries at a free spot before a visitor makes do, on a page too narrow for all. */
const TRIES = 200

const near = (a: { x: number; y: number }, b: { x: number; y: number }, room: number): boolean =>
  Math.hypot(a.x - b.x, a.y - b.y) < room

const size = (drop: Drop): number => (drop.kind === 'sprite' ? SPRITES[drop.sprite].width : TILE)

/**
 * This visit's visitors, toward the left and right edges of the first screen: the middle is
 * under the page's panels, and further down they might never be met.
 */
function visit({ from, to, ground, groups }: Visitors, width: number, seed: number): Drop[] {
  const roll = mulberry32(tileSeed(seed, -2, -2))
  const here: Drop[] = []
  for (const { who, least, most, reach, flies } of groups) {
    const count = least + Math.floor(roll() * (most - least + 1))
    for (let n = 0; n < count; n++) {
      const sprite = who[Math.floor(roll() * who.length)] ?? who[0]
      const mirrored = roll() < 0.5
      const spot = (): Drop => {
        const inset = Math.max(SPRITES[sprite].width / 2, width * (0.02 + roll() * (reach - 0.02)))
        const x = Math.round(roll() < 0.5 ? inset : width - inset)
        const y = Math.round(from + roll() * (to - from))
        return { kind: 'sprite', x, y, sprite, mirrored }
      }
      const { width: wide, height: tall } = SPRITES[sprite]
      const blocked = ({ x, y }: Drop): boolean =>
        ground !== undefined && !flies && stands(ground, x, y, wide, tall)
      const crowded = (drop: Drop): boolean =>
        here.some((other) =>
          near(drop, other, Math.max(VISITOR_ROOM * 1.5, (wide + size(other)) / 2)),
        )
      let drop = spot()
      for (let i = 0; i < TRIES && (blocked(drop) || crowded(drop)); i++) drop = spot()
      if (!blocked(drop)) here.push(drop)
    }
  }
  return here
}

/** Everything lying on `floor` across `width` by `height` pixels, for this visit's `seed`. */
export function scatter(floor: Floor, width: number, height: number, seed: number): Drop[] {
  const visitors = floor.visitors ? visit(floor.visitors, width, seed) : []
  const drops = visitors.filter((visitor) => visitor.y < height)
  if (!floor.drop) return drops
  const columns = Math.ceil(width / floor.tile)
  const rows = Math.ceil(height / floor.tile)
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const roll = mulberry32(tileSeed(seed, column, row))
      if (roll() >= floor.chance) continue
      // Kept off the edges so a drop rarely straddles two tiles' worth of floor.
      const x = (column + 0.2 + roll() * 0.6) * floor.tile
      const y = (row + 0.2 + roll() * 0.6) * floor.tile
      if (visitors.some((visitor) => near({ x, y }, visitor, VISITOR_ROOM))) continue
      drops.push(floor.drop(x, y, roll))
    }
  }
  return drops
}

/** `hex` moved `share` of the way to `toward`, both `#rrggbb`. */
export function shade(hex: string, toward: string, share: number): string {
  const channel = (value: string, at: number): number => parseInt(value.slice(at, at + 2), 16)
  return (
    '#' +
    [1, 3, 5]
      .map((at) => Math.round(channel(hex, at) + (channel(toward, at) - channel(hex, at)) * share))
      .map((value) => value.toString(16).padStart(2, '0'))
      .join('')
  )
}

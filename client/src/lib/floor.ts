/**
 * What lies on a theme's floor: one chance per tile, scattered fresh each visit.
 *
 * Each tile draws from its own generator, seeded by the visit's seed and its place on the
 * floor, so a page that grows only adds drops below the old ones. Re-rolling the whole
 * floor would make every drop jump whenever a panel opened.
 */

import ahrim from '../assets/sprites/ahrim.svg'
import araxyte from '../assets/sprites/araxyte.svg'
import barkSnail from '../assets/sprites/bark-snail.svg'
import bloodSnail from '../assets/sprites/blood-snail.svg'
import bruiseSnail from '../assets/sprites/bruise-snail.svg'
import bushSnake from '../assets/sprites/bush-snake.svg'
import camel from '../assets/sprites/camel.svg'
import crystalImpling from '../assets/sprites/crystal-impling.svg'
import dharok from '../assets/sprites/dharok.svg'
import elfGuard from '../assets/sprites/elf-guard.svg'
import ghast from '../assets/sprites/ghast.svg'
import guthan from '../assets/sprites/guthan.svg'
import hangingSkeleton from '../assets/sprites/hanging-skeleton.svg'
import jungleSpider from '../assets/sprites/jungle-spider.svg'
import karil from '../assets/sprites/karil.svg'
import lever from '../assets/sprites/lever.svg'
import monkey from '../assets/sprites/monkey.svg'
import myreSnail from '../assets/sprites/myre-snail.svg'
import ochreSnail from '../assets/sprites/ochre-snail.svg'
import prifddinasRabbit from '../assets/sprites/prifddinas-rabbit.svg'
import raven from '../assets/sprites/raven.svg'
import revenantImp from '../assets/sprites/revenant-imp.svg'
import swampLizard from '../assets/sprites/swamp-lizard.svg'
import torag from '../assets/sprites/torag.svg'
import tropicalWagtail from '../assets/sprites/tropical-wagtail.svg'
import verac from '../assets/sprites/verac.svg'
import web from '../assets/sprites/web.svg'
import { type Ground, GROUNDS, stands } from './grounds'
import { type Lurker, LURKERS } from './lurkers'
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

/** A rug's size in px, and the colours it may have: its border, its field and its diamonds. */
export const RUG = { width: 108, height: 62 } as const
export const RUG_COLOURS = [
  { border: '#d8a830', edge: '#7c2c1c', field: '#a43c24', diamond: '#e4c044', heart: '#d8a830' },
  { border: '#e0b04c', edge: '#205c58', field: '#307c78', diamond: '#e8d8a0', heart: '#e0b04c' },
  { border: '#e4dcc8', edge: '#40307c', field: '#5c409c', diamond: '#c8b4e0', heart: '#e8e0cc' },
  { border: '#e4dcc8', edge: '#24406c', field: '#34609c', diamond: '#a8c8e4', heart: '#e8e0cc' },
  { border: '#d8a830', edge: '#3c5020', field: '#587830', diamond: '#e8d8a0', heart: '#c88c2c' },
] as const

export type RugColours = (typeof RUG_COLOURS)[number]

/** The game's sprites lying on the other floors, at their size in pixels (`assets/sprites/`). */
export const SPRITES = {
  monkey: { url: monkey, width: 42, height: 76 },
  jungle_spider: { url: jungleSpider, width: 79, height: 49 },
  bush_snake: { url: bushSnake, width: 78, height: 49 },
  tropical_wagtail: { url: tropicalWagtail, width: 90, height: 56 },
  camel: { url: camel, width: 67, height: 74 },
  // The Wilderness, on its wall.
  hanging_skeleton: { url: hangingSkeleton, width: 83, height: 200 },
  lever: { url: lever, width: 40, height: 101 },
  web: { url: web, width: 118, height: 165 },
  raven: { url: raven, width: 55, height: 49 },
  revenant_imp: { url: revenantImp, width: 89, height: 84 },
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
  /** What hangs on the wall: two sides' worth, dealt left and right afresh each visit. */
  hung?: readonly [readonly Hung[], readonly Hung[]]
  /** Who may loom from the window's bottom corner, one a visit, on the second `hung` side. */
  lurkers?: readonly [Lurker, ...Lurker[]]
}

/**
 * One of `who` on the wall, drawn for the left edge and mirrored on the right. Its top stays
 * below `LIGHTS_END`, so nothing hangs behind a light.
 */
export interface Hung {
  who: readonly [Sprite, ...Sprite[]]
  /** Its lowest point, in px from the page's top. */
  foot: number
  /** How far in from the edge its middle hangs, as a share of the width; 0 is flush. */
  inset: number
  /** The narrowest page, in px, with wall enough for it. */
  least?: number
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
  // Both grounds are pictures of their own, so only a few visitors walk them.
  jungle: {
    tile: TILE,
    chance: 0,
    visitors: {
      from: 110,
      to: 720,
      ground: GROUNDS.jungle_trail,
      groups: [
        { who: ['monkey'], least: 1, most: 1, reach: 0.14 },
        { who: ['tropical_wagtail'], least: 1, most: 1, reach: 0.14, flies: true },
        { who: ['bush_snake'], least: 1, most: 1, reach: 0.14 },
        { who: ['jungle_spider'], least: 1, most: 2, reach: 0.14 },
      ],
    },
  },
  pollnivneach: {
    tile: TILE,
    chance: 0,
    visitors: {
      from: 110,
      to: 720,
      ground: GROUNDS.town_roofs,
      groups: [{ who: ['camel'], least: 2, most: 5, reach: 0.16 }],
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
  // The stones stay the picture: a little on the wall either side, and one of the Wilderness's
  // own looming from the corner below the lever.
  wilderness: {
    tile: TILE,
    chance: 0,
    hung: [
      [
        { who: ['hanging_skeleton'], foot: 550, inset: 0.07 },
        { who: ['web'], foot: 755, inset: 0.07 },
        { who: ['raven'], foot: 640, inset: 0.18, least: 1920 },
      ],
      [
        { who: ['lever'], foot: 455, inset: 0.07 },
        { who: ['revenant_imp'], foot: 600, inset: 0.18, least: 1920 },
      ],
    ],
    lurkers: LURKERS,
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

/**
 * The rugs on `floor`'s ground this visit, by their middles. Each repeat of the ground deals the
 * colours round afresh, so every colour shows before one comes back.
 */
export function layRugs(
  floor: Floor,
  width: number,
  height: number,
  seed: number,
): { x: number; y: number; colours: RugColours }[] {
  const ground = floor.visitors?.ground
  if (!ground?.rugs) return []
  const laid = []
  for (let row = 0; row * ground.height < height; row++) {
    for (let column = 0; column * ground.width < width; column++) {
      const roll = mulberry32(tileSeed(seed ^ 0x5ca1ab1e, column, row))
      let left: RugColours[] = []
      for (const [x, y] of ground.rugs) {
        if (left.length === 0) left = [...RUG_COLOURS]
        const [colours = RUG_COLOURS[0]] = left.splice(Math.floor(roll() * left.length), 1)
        laid.push({ x: x + column * ground.width, y: y + row * ground.height, colours })
      }
    }
  }
  return laid
}

/** Where the wall lights end (`WallLights.svelte`), in px from the page's top. */
export const LIGHTS_END = 325

/** Narrower than this there is no wall beside the page to hang anything on. */
const TWO_WALLS = 800

/** Whether the first of the two sides hangs on the right this visit. */
const swapped = (seed: number): boolean => mulberry32(tileSeed(seed, -3, -3))() < 0.5

/** What hangs on either wall this visit, as far as a page `width` wide has room for it. */
function hang(sides: NonNullable<Floor['hung']>, width: number, seed: number): Drop[] {
  if (width < TWO_WALLS) return []
  const roll = mulberry32(tileSeed(seed, -4, -4))
  return sides.flatMap((side, index) => {
    const mirrored = (index === 1) !== swapped(seed)
    return side.flatMap(({ who, foot, inset, least = 0 }): Drop[] => {
      const sprite = who[Math.floor(roll() * who.length)] ?? who[0]
      if (width < least) return []
      const { width: wide, height: tall } = SPRITES[sprite]
      const x = Math.max(Math.floor(wide / 2), Math.round(width * inset))
      const y = foot - Math.ceil(tall / 2)
      return [{ kind: 'sprite', x: mirrored ? width - x : x, y, sprite, mirrored }]
    })
  })
}

/**
 * Who looms from a bottom corner of `floor` this visit, and whether from the right. On a phone
 * that is always the right: the one light hangs in the left corner.
 */
export function lurk(
  floor: Floor,
  width: number,
  seed: number,
): { lurker: Lurker; right: boolean } | null {
  if (!floor.lurkers) return null
  const pick = Math.floor(mulberry32(tileSeed(seed, -5, -5))() * floor.lurkers.length)
  return {
    lurker: floor.lurkers[pick] ?? floor.lurkers[0],
    right: width < TWO_WALLS || !swapped(seed),
  }
}

/** Everything lying on `floor` across `width` by `height` pixels, for this visit's `seed`. */
export function scatter(floor: Floor, width: number, height: number, seed: number): Drop[] {
  const visitors = floor.visitors ? visit(floor.visitors, width, seed) : []
  const hung = floor.hung ? hang(floor.hung, width, seed) : []
  const drops = [...hung, ...visitors].filter((drop) => drop.y < height)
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

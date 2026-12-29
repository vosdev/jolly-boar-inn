/**
 * What lies on the Party Room's floor: the drop party's balloons, and what falls out of them.
 * All are the game's own models drawn as SVG, in `assets/party/`.
 */

const FILES = import.meta.glob<string>('../assets/party/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
})

/** The drawing called `name`. */
export function partyArt(name: string): string {
  return FILES[`../assets/party/${name}.svg`] ?? ''
}

/** The colours a balloon is drawn in. */
export const BALLOON_COLOURS = [
  'yellow',
  'red',
  'blue',
  'green',
  'violet',
  'white',
  'cyan',
  'jade',
] as const

export type BalloonColour = (typeof BALLOON_COLOURS)[number]

/** The two ways a balloon lies, `balloon-<colour>-1` and `-2`, and one as it bursts, in px. */
export const BALLOON_POSES = [
  { width: 48, height: 38 },
  { width: 37, height: 51 },
] as const
export const BURST = { width: 53, height: 45 } as const

export interface Loot {
  name: string
  /** Its size on the floor, in px. */
  width: number
  height: number
  /** How likely a balloon is to hold it, against the others. */
  odds: number
}

/**
 * As the game drops them: seen from straight above, one way round, at the size its tiles give.
 * Only items that lie flat: one that stands, as a partyhat does, is a ring or a blob from above.
 */
export const LOOT: readonly [Loot, ...Loot[]] = [
  { name: 'coins', width: 20, height: 20, odds: 30 },
  { name: 'lobster', width: 36, height: 27, odds: 10 },
  { name: 'shark', width: 45, height: 56, odds: 8 },
  { name: 'big-bones', width: 42, height: 46, odds: 8 },
  { name: 'pumpkin', width: 23, height: 24, odds: 6 },
  { name: 'rune-scimitar', width: 23, height: 50, odds: 6 },
  { name: 'swordfish', width: 56, height: 40, odds: 5 },
  { name: 'law-rune', width: 22, height: 22, odds: 5 },
  { name: 'rune-platebody', width: 38, height: 30, odds: 4 },
  { name: 'rune-kiteshield', width: 40, height: 51, odds: 4 },
  { name: 'rune-pickaxe', width: 34, height: 45, odds: 3 },
  { name: 'rune-2h-sword', width: 53, height: 54, odds: 3 },
  { name: 'clue-scroll', width: 28, height: 25, odds: 3 },
  { name: 'dragonstone', width: 22, height: 19, odds: 2 },
  { name: 'dragon-scimitar', width: 42, height: 51, odds: 2 },
  { name: 'dragon-longsword', width: 25, height: 56, odds: 2 },
  { name: 'dragon-battleaxe', width: 35, height: 44, odds: 2 },
  { name: 'mystic-robe-top', width: 53, height: 36, odds: 3 },
  { name: 'dragon-plateskirt', width: 30, height: 37, odds: 2 },
  { name: 'dragon-chainbody', width: 36, height: 29, odds: 1 },
  { name: 'shield-left-half', width: 40, height: 52, odds: 1 },
  { name: 'dragonfire-shield', width: 35, height: 50, odds: 1 },
  { name: 'abyssal-whip', width: 24, height: 36, odds: 1 },
  { name: 'green-halloween-mask', width: 24, height: 32, odds: 1 },
  { name: 'blue-halloween-mask', width: 24, height: 32, odds: 1 },
  { name: 'red-halloween-mask', width: 24, height: 32, odds: 1 },
  { name: 'christmas-cracker', width: 29, height: 8, odds: 1 },
  { name: 'armadyl-godsword', width: 48, height: 56, odds: 0.5 },
]

/** What a balloon holds: mostly coins, now and then a rare. */
export function lootFrom(roll: () => number): Loot {
  let pick = roll() * LOOT.reduce((sum, { odds }) => sum + odds, 0)
  return LOOT.find(({ odds }) => (pick -= odds) < 0) ?? LOOT[0]
}

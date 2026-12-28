/**
 * Where the houses, palms and cacti stand in the drawn grounds, so nobody walks through one.
 * Measured from the textures in `assets/textures/`, which repeat: redraw one, and its boxes
 * change with it.
 */

/** A box on one repeat of a texture: x, y, width and height, in px. */
export type Box = readonly [number, number, number, number]

/** One texture's repeat, and what stands on it. */
export interface Ground {
  width: number
  height: number
  boxes: readonly Box[]
  /** The middle of each rug, which `Floor.svelte` lays so that its colours can change. */
  rugs?: readonly (readonly [number, number])[]
}

export const GROUNDS = {
  town_roofs: {
    width: 1640,
    height: 1240,
    boxes: [
      [20, 250, 210, 212],
      [330, 60, 260, 188],
      [1210, 150, 230, 236],
      [760, 250, 220, 210],
      [60, 650, 170, 274],
      [390, 560, 250, 232],
      [1300, 600, 240, 256],
      [840, 700, 250, 210],
      [250, 960, 230, 200],
      [1080, 980, 240, 212],
      [1090, 440, 130, 164],
      [660, 1010, 180, 178],
      [921, 1017, 60, 154],
      [372, 346, 60, 154],
      [1556, 146, 60, 154],
      [1134, 146, 60, 154],
      [85, -148, 60, 154],
      [284, 691, 60, 154],
      [719, 348, 60, 154],
      [878, 499, 48, 46],
      [1454, 951, 48, 46],
      [1611, 649, 48, 46],
      [999, 618, 48, 46],
      [83, 163, 48, 46],
      [1460, 387, 48, 46],
      [1039, 141, 48, 46],
      [498, -17, 48, 46],
      [39, 1079, 48, 46],
      [594, 1105, 48, 46],
      [690, 605, 48, 46],
      [1552, -15, 48, 46],
      [131, 577, 48, 46],
      [674, 203, 48, 46],
    ],
    rugs: [
      [120, 322],
      [1362, 251],
      [892, 327],
      [518, 653],
      [144, 781],
      [1400, 678],
      [366, 1030],
      [1174, 1060],
    ],
  },
  jungle_trail: {
    width: 1640,
    height: 1240,
    boxes: [
      [-4, -96, 68, 174],
      [1405, 915, 68, 174],
      [789, 1034, 68, 174],
      [72, 749, 68, 174],
      [326, -116, 68, 174],
      [1561, 436, 68, 174],
      [1071, -111, 68, 174],
      [1240, 716, 68, 174],
      [561, 586, 68, 174],
      [642, 87, 68, 174],
      [1375, 45, 68, 174],
      [445, 849, 68, 174],
      [1080, 198, 68, 174],
    ],
  },
} as const satisfies Record<string, Ground>

/** True when `length` px from `start` meet `size` px from `from`, which come back `every` px. */
function meets(start: number, length: number, from: number, size: number, every: number): boolean {
  const past = (((start - from) % every) + every) % every
  return past < size || past + length > every
}

/** True when a box centred on `x`, `y` of the page touches something standing on `ground`. */
export function stands(
  ground: Ground,
  x: number,
  y: number,
  width: number,
  height: number,
): boolean {
  return ground.boxes.some(
    ([left, top, wide, tall]) =>
      meets(x - width / 2, width, left, wide, ground.width) &&
      meets(y - height / 2, height, top, tall, ground.height),
  )
}

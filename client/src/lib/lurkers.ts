/**
 * The Wilderness's famous faces, one of whom looms from a bottom corner of the window. Each is
 * cut off where the window's edge hides the cut: a person at the waist, a beast behind the
 * shoulders. All face right, for the left corner.
 */

import callisto from '../assets/sprites/callisto.webp'
import chaosElemental from '../assets/sprites/chaos-elemental.webp'
import chaosFanatic from '../assets/sprites/chaos-fanatic.webp'
import crazyArchaeologist from '../assets/sprites/crazy-archaeologist.webp'
import elderChaosDruid from '../assets/sprites/elder-chaos-druid.webp'
import greenDragon from '../assets/sprites/green-dragon.webp'
import kingBlackDragon from '../assets/sprites/king-black-dragon.webp'
import mageOfZamorak from '../assets/sprites/mage-of-zamorak.webp'
import scorpia from '../assets/sprites/scorpia.webp'
import venenatis from '../assets/sprites/venenatis.webp'
import vetion from '../assets/sprites/vetion.webp'

export interface Lurker {
  name: string
  url: string
  /** The size it is shown at on a laptop, in px; its file is about twice that. */
  width: number
  height: number
}

export const LURKERS: readonly [Lurker, ...Lurker[]] = [
  { name: 'elder-chaos-druid', url: elderChaosDruid, width: 218, height: 270 },
  { name: 'mage-of-zamorak', url: mageOfZamorak, width: 315, height: 270 },
  { name: 'chaos-fanatic', url: chaosFanatic, width: 303, height: 280 },
  { name: 'crazy-archaeologist', url: crazyArchaeologist, width: 189, height: 280 },
  { name: 'vetion', url: vetion, width: 302, height: 290 },
  { name: 'chaos-elemental', url: chaosElemental, width: 340, height: 210 },
  { name: 'green-dragon', url: greenDragon, width: 256, height: 290 },
  { name: 'king-black-dragon', url: kingBlackDragon, width: 264, height: 300 },
  { name: 'callisto', url: callisto, width: 224, height: 270 },
  { name: 'venenatis', url: venenatis, width: 294, height: 220 },
  { name: 'scorpia', url: scorpia, width: 274, height: 260 },
]

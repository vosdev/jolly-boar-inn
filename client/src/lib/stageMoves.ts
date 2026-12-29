/**
 * How the stage passes from one screen to the next (section 8 of ideas/design.md), as
 * numbers a test can check without a stage.
 *
 * The room keeps one stage for the whole visit. When a screen hands it over, the old
 * words fade off the sheet, the scroll moves to its new size and place, and only then
 * do the new words appear. If somebody else is to stand beside it, the old host leaves
 * with the words and the new one walks on once the scroll is in place, before the words.
 * A random event's entrance (section 12) waits for the words too, then plays its own.
 */

import { reducedMotion } from './interlude'

/** Who stands on a stage and what it shows: what decides how a new screen takes it over. */
export interface Cast {
  /** The NPC id of the host. */
  host: string
  /** A picture standing in the host's place: the lobby's. */
  hero: string | null
  /** A random event's NPC, standing while the event has the floor. */
  guest: string | null
  /** The host at the sheet's top: the hiscores. */
  tall: boolean
  /** The host above the sheet, speaking in a bubble. */
  speaks: boolean
  /** A map fills the stage, and a speaker's box stands at its foot instead of above the sheet. */
  map: boolean
  /** What the screen shows, so a question going from open to revealed stays put. */
  scene: string | null
  /** A random event playing its own entrance (section 12). */
  entering: boolean
  /** No host's box under the event's NPC: whoever stood before it leaves first. */
  hostElsewhere: boolean
  /** How long the new screen can wait before its words must be up, in ms. */
  within: number
}

/** The parts of a hand-over, in ms, and when the new words appear. */
export interface Handoff {
  kind: 'cut' | 'same' | 'swap' | 'enter'
  out: number
  move: number
  in: number
  arrival: number
}

export const WORDS_OUT_MS = 150
export const HOST_OUT_MS = 200
export const MOVE_MS = 250
export const HOST_IN_MS = 200
/** The new words fade up over this, from their arrival. */
export const WORDS_IN_MS = 150
/** An event's entrance: the host fades out and the scroll slides left (`StageView`). */
export const ENTER_MOVE_MS = 375
/** Off a map the whole stage changes, the map fading with the host, so it goes slower. */
export const OFF_MAP_OUT_MS = 300
export const OFF_MAP_MOVE_MS = 375
export const OFF_MAP_IN_MS = 250

/** No hand-over: the new screen is simply there. */
export const CUT: Handoff = { kind: 'cut', out: 0, move: 0, in: 0, arrival: 0 }
const SAME: Handoff = {
  kind: 'same',
  out: WORDS_OUT_MS,
  move: MOVE_MS,
  in: 0,
  arrival: WORDS_OUT_MS + MOVE_MS,
}
const SWAP: Handoff = {
  kind: 'swap',
  out: HOST_OUT_MS,
  move: MOVE_MS,
  in: HOST_IN_MS,
  arrival: HOST_OUT_MS + MOVE_MS + HOST_IN_MS,
}
const ENTER: Handoff = {
  kind: 'enter',
  out: WORDS_OUT_MS,
  move: ENTER_MOVE_MS,
  in: 0,
  arrival: WORDS_OUT_MS + ENTER_MOVE_MS,
}
const OFF_MAP: Handoff = {
  kind: 'swap',
  out: OFF_MAP_OUT_MS,
  move: OFF_MAP_MOVE_MS,
  in: OFF_MAP_IN_MS,
  arrival: OFF_MAP_OUT_MS + OFF_MAP_MOVE_MS + OFF_MAP_IN_MS,
}
/** An entrance where the box standing before the event's leaves first (`leavesFirst`). */
const ENTER_AFTER_HOST: Handoff = {
  ...ENTER,
  out: HOST_OUT_MS,
  arrival: HOST_OUT_MS + ENTER_MOVE_MS,
}

/** A cast from what a screen says about its stage; the rest is a round's plain stage. */
export function castOf(parts: Partial<Cast> & { host: string }): Cast {
  return {
    hero: null,
    guest: null,
    tall: false,
    speaks: false,
    map: false,
    scene: null,
    entering: false,
    hostElsewhere: false,
    within: Infinity,
    ...parts,
  }
}

/** Who the room sees standing there, and where. */
function standing(cast: Cast): string {
  const who = cast.hero !== null ? `hero ${cast.hero}` : (cast.guest ?? cast.host)
  return `${who} ${cast.speaks ? (cast.map ? 'on the map' : 'above') : cast.tall ? 'top' : 'foot'}`
}

/** Whether the speaker's box stands somewhere else on `to` than on `from`. */
export function boxMoves(from: Cast, to: Cast): boolean {
  return from.speaks && to.speaks && from.map !== to.map
}

/**
 * Whether the box on `from` walks off before an event's NPC comes on: it stands elsewhere,
 * on a map, or the event has no host's box under its own to fade out in its place.
 */
export function leavesFirst(from: Cast, to: Cast): boolean {
  return boxMoves(from, to) || (from.speaks && to.speaks && to.hostElsewhere)
}

/**
 * How `to` takes the stage over from `from`, which is null when nothing was on it.
 *
 * A random event playing its entrance clears the sheet before the scroll slides. A first
 * stage, the same screen moving on (a question's reveal), and an event already standing
 * are cuts. So is anything under reduced motion, and a screen that could not wait for the
 * hand-over: a question that arrived late must not hide its answers past `answerable_at`.
 * A speaker's box that changes places, onto a map or off one, leaves and comes back rather
 * than jumping across the stage, and off a map a little slower.
 */
export function handoffFor(from: Cast | null, to: Cast, motion = !reducedMotion()): Handoff {
  if (from === null || !motion) return CUT
  if (to.scene !== null && to.scene === from.scene) return CUT
  if (!to.entering && to.guest !== null) return CUT
  const handoff = to.entering
    ? leavesFirst(from, to)
      ? ENTER_AFTER_HOST
      : ENTER
    : standing(from) === standing(to)
      ? SAME
      : boxMoves(from, to) && from.map
        ? OFF_MAP
        : SWAP
  return handoff.arrival > to.within ? CUT : handoff
}

/** The fade between screens: the old one out (150 ms), then the new one in (200 ms). */
import type { TransitionConfig } from 'svelte/transition'
import { fade } from 'svelte/transition'

import { reducedMotion } from './interlude'

export const OUT_MS = 150
export const IN_MS = 200

/** Svelte still runs a 0 ms `fade` through Web Animations to hold its last frame; a cut has no CSS to hold. */
const CUT: TransitionConfig = { duration: 0 }

/** Reduced motion and jsdom, which has no Web Animations, cut instead. */
export function cuts(): boolean {
  return reducedMotion() || typeof Element.prototype.animate !== 'function'
}

/** The old screen's fade out, or a cut. */
export function routeOut(node: Element): TransitionConfig {
  return cuts() ? CUT : fade(node, { duration: OUT_MS })
}

/** The new screen's fade in after the old one is gone, or a cut. */
export function routeIn(node: Element): TransitionConfig {
  return cuts() ? CUT : fade(node, { duration: IN_MS, delay: OUT_MS })
}

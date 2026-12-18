/**
 * The Rounds tab's roster of hosts: Home's groups as rows, each with the modes this server
 * plays in the order it lists them, then the ones still being built. The order is the same
 * for every visit, so a host learns where each face stands.
 */

import { MODES, MODE_GROUPS, UPCOMING_MODES, type ModeTag, type UpcomingMode } from './modes'

/** The mode that is a whole round of random events: it has no group on Home. */
export const EVENTS_ROUND = 'random_events_only'

/**
 * Every mode coming soon, as an upcoming one: those still being built, then the built ones
 * the server switches off until they are ready. `rosterRows` drops any this server plays.
 */
export const COMING_SOON: readonly UpcomingMode[] = [
  ...UPCOMING_MODES,
  ...Object.values(MODES).flatMap((mode) =>
    mode.soon === true && mode.group !== undefined
      ? [{ id: mode.id, label: mode.label, hint: mode.hint, host: mode.host.id, group: mode.group }]
      : [],
  ),
]

/** The light-up chips, the commonest first. */
export const ROSTER_TAGS: readonly ModeTag[] = ['Trivia', 'Puzzle', 'Picture', 'Map', 'Prices']

export interface RosterFace {
  id: string
  /** Still being built: shown, never ticked. */
  soon: boolean
}

export interface RosterRow {
  id: string
  label: string
  faces: RosterFace[]
}

/**
 * The rows for `playable`, the modes this server plays in its order, and `upcoming`. A
 * played mode with no group, one this build has no file for, goes in an Other row so it
 * can still be picked.
 */
export function rosterRows(
  playable: readonly string[],
  upcoming: readonly UpcomingMode[],
): RosterRow[] {
  const played = new Set(playable)
  // A mode this server plays before this build has its copy still has its upcoming row.
  const groupOf = (id: string): string | undefined =>
    MODES[id]?.group ?? upcoming.find((mode) => mode.id === id)?.group
  const rows: RosterRow[] = MODE_GROUPS.map((group) => ({
    id: group.id,
    label: group.label,
    faces: [
      ...playable.filter((id) => groupOf(id) === group.id).map((id) => ({ id, soon: false })),
      ...upcoming
        .filter((mode) => mode.group === group.id && !played.has(mode.id))
        .map((mode) => ({ id: mode.id, soon: true })),
    ],
  }))
  const other = playable.filter((id) => id !== EVENTS_ROUND && groupOf(id) === undefined)
  if (other.length > 0) {
    rows.push({
      id: 'other',
      label: 'Other rounds',
      faces: other.map((id) => ({ id, soon: false })),
    })
  }
  if (played.has(EVENTS_ROUND)) {
    rows.push({ id: 'events', label: 'Random events', faces: [{ id: EVENTS_ROUND, soon: false }] })
  }
  return rows.filter((row) => row.faces.length > 0)
}

/** Mode `id`'s tags, none for one this build does not know. */
export function tagsOf(id: string): readonly ModeTag[] {
  return MODES[id]?.tags ?? []
}

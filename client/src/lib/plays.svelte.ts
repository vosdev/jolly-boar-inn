/**
 * How much the inn is played, from `GET /api/plays`, for the footer, its sheet and Home's
 * daily panel. Fetched again whenever a screen asks, since today's numbers move. A failed
 * fetch keeps what was there, and with nothing there the counts are simply left out.
 */

import { hasAdminToken } from './admin'
import { getPlays, type PlayCounts, type Plays } from './api'
import { formatCount } from './questionCounts.svelte'

export const plays = $state<{ counts: Plays | null }>({ counts: null })

/** Fewer than this today would make the inn look empty, so only an admin sees it. */
export const TODAY_MIN = 5

let loading: Promise<void> | null = null

/** Fetch the counts, sharing a fetch already under way. */
export function loadPlays(): Promise<void> {
  loading ??= getPlays()
    .then(
      (counts) => {
        plays.counts = counts
      },
      () => {},
    )
    .finally(() => {
      loading = null
    })
  return loading
}

/** A count of today's as this browser may show it: null below `TODAY_MIN`, but for an admin. */
export function shownToday(count: number): number | null {
  return count >= TODAY_MIN || hasAdminToken() ? count : null
}

export function allGames(counts: PlayCounts): number {
  return counts.party + counts.solo + counts.dailies
}

function several(count: number, one: string, more: string): string {
  return `${formatCount(count)} ${count === 1 ? one : more}`
}

/** The footer's lines: today's games when shown, then every total there is any of. */
export function playedLines({ today, total }: Plays): string[] {
  if (allGames(total) === 0) return []
  const games = shownToday(allGames(today))
  return [
    ...(games === null ? [] : [several(games, 'game today', 'games today')]),
    ...(total.party > 0 ? [several(total.party, 'party game', 'party games')] : []),
    ...(total.solo > 0 ? [several(total.solo, 'solo game', 'solo games')] : []),
    ...(total.dailies > 0 ? [several(total.dailies, 'daily', 'dailies')] : []),
    ...(total.questions > 0
      ? [several(total.questions, 'question played', 'questions played')]
      : []),
  ]
}

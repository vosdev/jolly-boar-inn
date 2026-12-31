/** The play count sheet: games by kind, and today only once it is worth showing. */

import { cleanup, render, screen, within } from '@testing-library/svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { PlayCounts } from '../lib/api'
import GamesPlayed from './GamesPlayed.svelte'

beforeEach(() => localStorage.clear())
afterEach(cleanup)

const TOTAL: PlayCounts = { party: 212, solo: 148, dailies: 280, questions: 12480 }

function show(today: PlayCounts): string[][] {
  render(GamesPlayed, {
    counts: { today, total: TOTAL, since: '2026-10-07', daily: 0 },
    onclose: vi.fn(),
  })
  return screen
    .getAllByRole('row')
    .map((row) => [...row.querySelectorAll('th, td')].map((cell) => cell.textContent ?? ''))
}

describe('GamesPlayed', () => {
  it('splits today and the total by kind, and adds the games up', () => {
    expect(show({ party: 3, solo: 6, dailies: 14, questions: 412 })).toEqual([
      ['Played', 'Today', 'In total'],
      ['Party games', '3', '212'],
      ['Solo games', '6', '148'],
      ['Daily challenges', '14', '280'],
      ['All games', '23', '640'],
      ['Questions played', '412', '12,480'],
    ])
    const dialog = screen.getByRole('dialog', { name: '640 games played' })
    expect(within(dialog).getByText('Counted since October 2026.')).toBeTruthy()
  })

  it('leaves today out while it is quiet', () => {
    expect(show({ party: 1, solo: 3, dailies: 0, questions: 40 })[0]).toEqual([
      'Played',
      'In total',
    ])
  })
})

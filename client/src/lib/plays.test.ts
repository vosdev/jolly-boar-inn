import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { PlayCounts, Plays } from './api'
import { playedLines, shownToday } from './plays.svelte'

beforeEach(() => localStorage.clear())
afterEach(() => vi.unstubAllGlobals())

const NONE: PlayCounts = { party: 0, solo: 0, dailies: 0, questions: 0 }

function counts(today: Partial<PlayCounts>, total: Partial<PlayCounts>): Plays {
  return {
    today: { ...NONE, ...today },
    total: { ...NONE, ...total },
    since: '2026-10-07',
    daily: 0,
  }
}

describe('shownToday', () => {
  it('hides a count under 5, except from an admin', () => {
    expect(shownToday(4)).toBeNull()
    expect(shownToday(5)).toBe(5)
    localStorage.setItem('jbi:admin', 'token')
    expect(shownToday(4)).toBe(4)
    expect(shownToday(0)).toBe(0)
  })
})

describe('playedLines', () => {
  const total = { party: 1212, solo: 1, dailies: 280, questions: 12480 }

  it("leads with every kind of game's today, then lists the totals apart", () => {
    expect(playedLines(counts({ party: 1, solo: 2, dailies: 2 }, total))).toEqual([
      '5 games today',
      '1,212 party games',
      '1 solo game',
      '280 dailies',
      '12,480 questions played',
    ])
  })

  it('leaves out a quiet today, and a kind never played', () => {
    expect(playedLines(counts({ party: 4 }, { ...total, dailies: 0 }))).toEqual([
      '1,212 party games',
      '1 solo game',
      '12,480 questions played',
    ])
  })

  it('has no lines before the first game', () => {
    localStorage.setItem('jbi:admin', 'token')
    expect(playedLines(counts({}, {}))).toEqual([])
  })
})

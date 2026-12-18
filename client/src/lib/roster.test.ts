import { describe, expect, it } from 'vitest'

import { MODE_GROUPS, UPCOMING_MODES, type UpcomingMode } from './modes'
import { EVENTS_ROUND, rosterRows } from './roster'

const soon: UpcomingMode = { id: 'later', label: 'Later', hint: '', host: 'leela', group: 'map' }

describe('rosterRows', () => {
  it("puts the played modes in Home's groups, in the order the server lists them", () => {
    const rows = rosterRows(['price_is_right', 'more_less', 'slayer_master', 'bestiary'], [])
    expect(rows.map((row) => row.label)).toEqual(['Quiz rounds', 'Prices and puzzles'])
    expect(rows.map((row) => row.faces.map((face) => face.id))).toEqual([
      ['slayer_master', 'bestiary'],
      ['price_is_right', 'more_less'],
    ])
  })

  it('adds the modes still being built at the end of their row, unpickable', () => {
    const rows = rosterRows(['mark_the_map'], [soon])
    expect(rows).toEqual([
      {
        id: 'map',
        label: 'On the map',
        faces: [
          { id: 'mark_the_map', soon: false },
          { id: 'later', soon: true },
        ],
      },
    ])
  })

  it('puts an upcoming mode this server already plays in its row, once, pickable', () => {
    const rows = rosterRows(['later'], [soon])
    expect(rows).toEqual([
      { id: 'map', label: 'On the map', faces: [{ id: 'later', soon: false }] },
    ])
  })

  it('gives a round of random events a row of its own, only when the server plays it', () => {
    expect(rosterRows(['more_less'], []).some((row) => row.id === 'events')).toBe(false)
    const rows = rosterRows([EVENTS_ROUND, 'more_less'], [])
    expect(rows.at(-1)).toEqual({
      id: 'events',
      label: 'Random events',
      faces: [{ id: EVENTS_ROUND, soon: false }],
    })
  })

  it('keeps a played mode this build has no copy for, in a row of its own', () => {
    const rows = rosterRows(['brand_new'], [])
    expect(rows).toEqual([
      { id: 'other', label: 'Other rounds', faces: [{ id: 'brand_new', soon: false }] },
    ])
  })

  it('gives every upcoming mode one of the groups', () => {
    const groups = MODE_GROUPS.map((group) => group.id)
    for (const mode of UPCOMING_MODES) expect(groups).toContain(mode.group)
  })
})

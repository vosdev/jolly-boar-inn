/**
 * Every mode is presented by a host who speaks all of its lines, picked the same on every
 * screen, and a mode this build does not know is presented by the house, in lines that
 * fit any round.
 */

import { describe, expect, it } from 'vitest'

import {
  ASK_MAX,
  GENERIC_HOST,
  HOUSE,
  MODE_FILES,
  MODE_IDS,
  MODES,
  PACES,
  SHARED_TROPHY_LINES,
  TROPHY_LINES,
  VERDICTS,
  hostOf,
  paceOf,
  pickLines,
  trophyLine,
} from './modes'
import { TIERS } from './hiscores'
import { MODE_RULES } from './modeRules'

// The longest waiting and reveal lines measured to fit two lines at the scroll's foot on a
// 350px screen, the narrowest supported; the reveal line shares its row with the points.
// The foot holds two lines, so a longer one would grow the sheet and move the answers.
const WAITING_MAX = 68
const REVEAL_MAX = 30

describe('hosts', () => {
  it('gives every mode a host, its greeting and blurb, and several of each other line', () => {
    for (const mode of Object.values(MODES)) {
      expect(mode.host.id, mode.id).toMatch(/^[a-z_]+$/)
      expect(mode.host.name, mode.id).not.toBe('')
      for (const line of [mode.greeting, mode.blurb]) expect(line.trim(), mode.id).not.toBe('')
      for (const lines of [mode.ask, mode.waiting, mode.reveal]) {
        expect(lines.length, mode.id).toBeGreaterThanOrEqual(3)
        expect(new Set(lines).size, mode.id).toBe(lines.length)
        for (const line of lines) expect(line.trim(), mode.id).not.toBe('')
      }
    }
  })

  // The TV says the ask line at the sheet's foot too, where the waiting line was.
  it('keeps every ask, waiting and reveal line to two lines at the foot of the scroll', () => {
    for (const lines of [GENERIC_HOST, ...Object.values(MODES)]) {
      for (const line of [...lines.ask, ...lines.waiting]) {
        expect(line.length, line).toBeLessThanOrEqual(WAITING_MAX)
      }
      for (const line of lines.reveal) expect(line.length, line).toBeLessThanOrEqual(REVEAL_MAX)
    }
  })

  it('gives every host at least three reveal lines for each way a player can do', () => {
    for (const lines of [GENERIC_HOST, ...Object.values(MODES)]) {
      const heard = [...lines.reveal]
      for (const verdict of VERDICTS) {
        const list = lines.verdict[verdict]
        expect(list.length, `${lines.host.id} ${verdict}`).toBeGreaterThanOrEqual(3)
        for (const line of list) {
          expect(line.trim(), lines.host.id).not.toBe('')
          // In the box, as long as a waiting line at most, so the box stays two lines tall.
          expect(line.length, line).toBeLessThanOrEqual(WAITING_MAX)
        }
        heard.push(...list)
      }
      expect(new Set(heard).size, lines.host.id).toBe(heard.length)
    }
  })

  it('gives every host at least three waiting lines for each speed and step group', () => {
    for (const lines of [GENERIC_HOST, ...Object.values(MODES)]) {
      const heard = [...lines.waiting]
      for (const pace of PACES) {
        const list = lines.pace[pace]
        expect(list.length, `${lines.host.id} ${pace}`).toBeGreaterThanOrEqual(3)
        for (const line of list) {
          expect(line.trim(), lines.host.id).not.toBe('')
          expect(line.length, line).toBeLessThanOrEqual(WAITING_MAX)
        }
        heard.push(...list)
      }
      expect(new Set(heard).size, lines.host.id).toBe(heard.length)
    }
  })

  it('keeps every ask line within what the server holds for it', () => {
    for (const lines of [GENERIC_HOST, ...Object.values(MODES)]) {
      for (const line of lines.ask) expect([...line].length, line).toBeLessThanOrEqual(ASK_MAX)
    }
  })

  it('has ScapeRune say what to do in every ask line, with no splash in the Daily', () => {
    for (const line of MODES.scaperune!.ask)
      expect(line).toMatch(/answer.*question|question.*answer/i)
  })

  it('has the hosts whose sheet lost its instruction say it in every ask line', () => {
    expect(MODES.guess_examine!.ask).toContain('What is this the examine of?')
    for (const line of MODES.guess_examine!.ask) expect(line).toMatch(/examine/)
    expect(MODES.price_is_right!.ask).toContain('What does this item go for on the Grand Exchange?')
    for (const line of MODES.price_is_right!.ask) expect(line).toMatch(/Grand Exchange/)
  })

  it('has the modes that exist presented by the hosts chosen for them', () => {
    expect(hostOf('price_is_right').host.name).toBe('Grand Exchange Clerk')
    expect(hostOf('more_less').host.name).toBe('Ali Morrisane')
    expect(hostOf('guess_examine').host.name).toBe('The Examiner')
    expect(hostOf('sort_it_out').host).toEqual({ id: 'historian_minas', name: 'Historian Minas' })
    expect(hostOf('custom').host).toEqual(HOUSE)
    expect(hostOf('random_events_only').host.id).toBe('crowned_frog')
    expect(hostOf('who_said_that').host.id).toBe('cracked_jennys_tea_cup')
    expect(hostOf('know_your_content_creator').host.id).toBe('gnome_child')
    expect(hostOf('bestiary').host).toEqual({ id: 'zoo_keeper', name: 'Zoo keeper' })
    expect(hostOf('drop_table').host).toEqual({ id: 'nieve', name: 'Nieve' })
    expect(hostOf('odd_one_out').host).toEqual({ id: 'dunce', name: 'Dunce' })
    expect(hostOf('minigame_madness').host).toEqual({ id: 'lanthus', name: 'Lanthus' })
    expect(hostOf('tales_of_gielinor').host).toEqual({ id: 'wise_old_man', name: 'Wise Old Man' })
    expect(hostOf('uris_unravelling').host).toEqual({ id: 'uri', name: 'Uri' })
    expect(hostOf('slayer_master').host).toEqual({
      id: 'konar_quo_maten',
      name: 'Konar quo Maten',
    })
  })

  it('has Lanthus greet Minigame Madness in his own lines', () => {
    const lanthus = hostOf('minigame_madness')
    expect(lanthus.greeting).toBe(
      'Castle Wars or Pest Control? Tonight, everyone’s on the quiz team!',
    )
    expect(MODES.minigame_madness?.blurb).toBe(
      'I’ve watched every minigame lobby in Gielinor fill up. Rewards, points, and strategies — let’s see what you know.',
    )
    expect(lanthus.waiting).toContain('Waiting for enough players. As always.')
    expect(lanthus.reveal).toContain('The game has ended! Who won?')
  })

  it('has a mode still being built presented by its host-to-be, in the generic lines', () => {
    expect(hostOf('prop_hunt').host).toEqual({ id: 'leela', name: 'Leela' })
    expect(hostOf('prop_hunt').reveal).toBe(GENERIC_HOST.reveal)
  })

  it('has the house present a mode with no entry, in its generic lines', () => {
    expect(hostOf('zoom_quiz')).toBe(GENERIC_HOST)
    expect(GENERIC_HOST.host).toEqual(HOUSE)
  })
})

describe('mode files', () => {
  it('has a file for every mode listed, and lists every file', () => {
    expect(MODE_IDS.length).toBeGreaterThan(0)
    expect(new Set(MODE_IDS).size).toBe(MODE_IDS.length)
    expect(Object.keys(MODE_FILES).sort()).toEqual([...MODE_IDS].sort())
  })

  it('files each mode under its id, built or still being built but not both', () => {
    for (const [name, file] of Object.entries(MODE_FILES)) {
      const entries = [file.mode, file.upcoming].filter((entry) => entry !== undefined)
      expect(
        entries.map((entry) => entry.id),
        name,
      ).toEqual([name])
    }
  })

  it('reads the built modes in the listed order, not by file name', () => {
    expect(Object.keys(MODES)).toEqual(MODE_IDS.filter((id) => MODE_FILES[id]?.mode))
    expect(Object.keys(MODES)).not.toEqual(Object.keys(MODES).sort())
  })
})

it('says in a team game that an earlier answer still pays, for every mode scored by step', () => {
  const stepped = MODE_RULES.filter((rules) => rules.steps !== null)
  expect(stepped.length).toBeGreaterThan(0)
  for (const { id } of stepped) expect(MODES[id]?.teams, id).toBeTruthy()
})

it('never says every clue was heard to a Sphinx answer that may be on the second', () => {
  for (const line of MODES.riddles_of_the_sphinx!.pace.later)
    expect(line).not.toMatch(/every clue/i)
})

it('describes The Price is Right as a slider, not four prices', () => {
  expect(MODES.price_is_right?.blurb).not.toMatch(/four/i)
  expect(MODES.price_is_right?.blurb).toMatch(/slide/i)
})

describe('pickLines', () => {
  const at = (index: number, start = 0) => ({ index, segment: { start } })

  it('picks the same lines for the same question on every screen', () => {
    for (const lines of [GENERIC_HOST, ...Object.values(MODES)]) {
      for (let index = 0; index < 12; index++) {
        expect(pickLines(lines, at(index, 3))).toEqual(pickLines({ ...lines }, at(index, 3)))
      }
    }
  })

  it('never repeats a line on consecutive questions of a round, an event between or not', () => {
    for (const lines of [GENERIC_HOST, ...Object.values(MODES)]) {
      for (const start of [0, 7, 20]) {
        for (let index = start; index < start + 20; index++) {
          const now = pickLines(lines, at(index, start))
          for (const gap of [1, 2]) {
            const next = pickLines(lines, at(index + gap, start))
            expect(next.ask, lines.host.id).not.toBe(now.ask)
            expect(next.waiting, lines.host.id).not.toBe(now.waiting)
            expect(next.reveal, lines.host.id).not.toBe(now.reveal)
          }
        }
      }
    }
  })

  it('picks a verdict’s reveal line from its own set, never repeating it on neighbours', () => {
    for (const lines of [GENERIC_HOST, ...Object.values(MODES)]) {
      for (const verdict of VERDICTS) {
        for (let index = 0; index < 12; index++) {
          const now = pickLines(lines, at(index), { verdict }).reveal
          expect(lines.verdict[verdict]).toContain(now)
          expect(pickLines(lines, at(index + 1), { verdict }).reveal, lines.host.id).not.toBe(now)
          expect(pickLines(lines, at(index + 2), { verdict }).reveal, lines.host.id).not.toBe(now)
        }
      }
      expect(lines.reveal).toContain(pickLines(lines, at(0)).reveal)
    }
  })

  it('picks a pace’s waiting line from its own group, never repeating it on neighbours', () => {
    for (const lines of [GENERIC_HOST, ...Object.values(MODES)]) {
      for (const pace of PACES) {
        for (let index = 0; index < 12; index++) {
          const now = pickLines(lines, at(index), { pace }).waiting
          expect(lines.pace[pace]).toContain(now)
          expect(pickLines(lines, at(index + 1), { pace }).waiting, lines.host.id).not.toBe(now)
          expect(pickLines(lines, at(index + 2), { pace }).waiting, lines.host.id).not.toBe(now)
        }
      }
      expect(lines.waiting).toContain(pickLines(lines, at(0)).waiting)
    }
  })

  it('says every line of a mode in a round long enough', () => {
    const lines = MODES.bestiary!
    const asked = new Set(
      Array.from({ length: lines.ask.length }, (_, i) => pickLines(lines, at(i)).ask),
    )
    expect(asked.size).toBe(lines.ask.length)
  })
})

describe('paceOf', () => {
  it('groups speed bands 1–2 as quick, 3 as middling and 4–5 as late', () => {
    const of = (band: number) => paceOf({ scoring: 'speed', band })
    expect([1, 2, 3, 4, 5].map(of)).toEqual(['quick', 'quick', 'middling', 'late', 'late'])
  })

  it('groups the first step as early and every step after it as later', () => {
    const of = (band: number) => paceOf({ scoring: 'step', band })
    expect([1, 2, 3, 8].map(of)).toEqual(['early', 'later', 'later', 'later'])
  })

  it('has no pace for a ranked question, a band-less answer or no ack yet', () => {
    expect(paceOf({ scoring: 'accuracy', band: null })).toBeNull()
    expect(paceOf({ scoring: 'speed', band: null })).toBeNull()
    expect(paceOf(null)).toBeNull()
  })
})

describe('trophyLine', () => {
  const PLACES = ['1st', '2nd', '3rd', '4th', '5th']

  it('has at least three lines for each place, alone or shared', () => {
    expect(TROPHY_LINES).toHaveLength(TIERS.length)
    for (const list of TROPHY_LINES) expect(list.length).toBeGreaterThanOrEqual(3)
    expect(SHARED_TROPHY_LINES.length).toBeGreaterThanOrEqual(3)
  })

  it('names the place and the trophy tier in every line', () => {
    TIERS.forEach((tier, i) => {
      for (const tied of [false, true]) {
        const said = new Set(
          Array.from({ length: 40 }, (_, seed) => trophyLine(i + 1, tier, tied, `${seed}`)),
        )
        expect(said.size, `${tier} ${tied}`).toBe(
          tied ? SHARED_TROPHY_LINES.length : TROPHY_LINES[i]!.length,
        )
        for (const line of said) {
          expect(line).toContain(PLACES[i])
          expect(line).toContain(tier)
          expect(line).not.toMatch(/[{}]/)
          expect(line.endsWith('…'), line).toBe(true)
        }
      }
    })
  })

  it('says the same line for the same seed', () => {
    expect(trophyLine(2, 'platinum', false, 'a')).toBe(trophyLine(2, 'platinum', false, 'a'))
  })
})

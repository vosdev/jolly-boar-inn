/** The listed questions the one being typed looks like, on the packs players will see listed. */

import { describe, expect, it } from 'vitest'

import { alike, indexOf } from './alike'
import type { PackQuestion } from './reports'

const files = import.meta.glob<{ questions: PackQuestion[] }>('../../../data/packs/*.json', {
  eager: true,
  import: 'default',
})

function prompts(mode: string): string[] {
  return Object.values(files)
    .flatMap((file) => file.questions)
    .filter((question) => question.mode === mode)
    .map(({ payload }) => [payload.prompt, payload.quote].filter(Boolean).join(' '))
}

const find = (texts: readonly string[], ...typed: string[]): string[] =>
  alike(
    indexOf(texts, (text) => text),
    typed,
  )

describe('alike', () => {
  const quotes = prompts('who_said_that')
  const uncle = quotes.find((quote) => quote.includes("monkey's uncle"))

  it.each(["You'll", 'youll', 'monkeys unc', 'youll never hold a dragn scimitar'])(
    'finds a quote from “%s”, typos and missing apostrophes aside',
    (typed) => {
      expect(uncle).toBeDefined()
      expect(find(quotes, typed)[0]).toBe(uncle)
    },
  )

  it('puts a rare word before the words every question has', () => {
    const drops = prompts('drop_table')
    const found = find(drops, 'Which boss drops a jar of sand?')
    expect(found[0]).toMatch(/jar of sand/i)
    expect(found.length).toBeLessThan(drops.length / 4)
  })

  it('finds a pack question from every third word left out', () => {
    const asked = prompts('slayer_master')
    const first = asked.filter((prompt) => {
      const typed = prompt.split(' ').filter((_, index) => index % 3 !== 1)
      return find(asked, typed.join(' '))[0] === prompt
    })
    expect(first.length / asked.length).toBeGreaterThan(0.9)
  })

  it('finds next to nothing for another round’s questions', () => {
    const bestiary = prompts('bestiary')
    const others = [...quotes, ...prompts('guess_examine'), ...prompts('forgetful_bard')]
    const noisy = others.filter((other) => find(bestiary, other).length > 0)
    expect(noisy.length / others.length).toBeLessThan(0.05)
  })

  it('looks for each text on its own, so one that matches is not drowned by the rest', () => {
    const rows = ['Zulrah A snake in the swamp', 'Vorkath A dragon who sleeps']
    expect(find(rows, 'Zulrah', 'I have never been seen in daylight')).toEqual([rows[0]])
  })

  it('finds nothing for nothing, or for a single letter', () => {
    expect(find(quotes)).toEqual([])
    expect(find(quotes, '', '  ', '!?', 'y')).toEqual([])
  })
})

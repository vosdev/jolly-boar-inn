/** What the stylesheets hold a phone to. jsdom has no layout, so the rules are read from the source. */

import { describe, expect, it } from 'vitest'

import app from './app.css?raw'
import said from './components/stage/Said.svelte?raw'

describe('on a phone', () => {
  it('sets every kind of text field in the page’s 16px, under which Safari zooms in', () => {
    const rule = /\ninput\[type='text'\],([^{]*)\{([^}]*)\}/.exec(app)
    for (const field of ["input[type='number']", "input[type='search']", 'textarea', 'select']) {
      expect(rule?.[1]).toContain(field)
    }
    expect(rule?.[2]).toContain('font: inherit;')
  })

  it('never breaks the speaker’s name inside a word to make room for the points', () => {
    expect(/\n {2}\.title \.name \{([^}]*)\}/.exec(said)?.[1]).toContain(
      'overflow-wrap: break-word;',
    )
  })

  it('keeps answers at least 44px tall where a short screen shrinks them', () => {
    const heights = [...app.matchAll(/--thumb: (\d+)px;/g)].map((m) => Number(m[1]))
    expect(heights).toHaveLength(2)
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(44)
  })

  it('draws no ring round the whole page, which Safari focuses as a sheet closes', () => {
    expect(app).toMatch(/\nmain:focus-visible \{\s*outline: none;/)
  })
})

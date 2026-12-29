/**
 * A theme repaints the verdict and semantic tokens only inside its own block, where the
 * contrast check can see them; a rule anywhere else would slip past it.
 */

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const SRC = join(import.meta.dirname, 'src')

const sources = Object.fromEntries(
  readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.css') || path.endsWith('.svelte'))
    .map((path) => [path, readFileSync(join(SRC, path), 'utf8')]),
)

/** Every `selector { body }` in a stylesheet or a component's <style>, comments dropped. */
function rules(text: string): { selector: string; body: string }[] {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selector: (match[1] ?? '').trim(),
    body: match[2] ?? '',
  }))
}

const THEMES = /THEMES = \[([^\]]*)\]/
  .exec(readFileSync(join(SRC, 'lib/theme.ts'), 'utf8'))![1]!
  .match(/[\w-]+/g)!

it('keeps each theme in one block of app.css, so a copied block is the whole theme', () => {
  const named = rules(sources['app.css'] ?? '').flatMap(
    ({ selector }) => /\[data-theme=['"]?([\w-]+)/.exec(selector)?.[1] ?? [],
  )
  expect(named.sort()).toEqual(THEMES.sort())
})

describe.each(['party_room', 'tzhaar', 'jungle', 'prifddinas', 'morytania', 'zanaris'])(
  '%s',
  (theme) => {
    const own = `[data-theme='${theme}']`
    const names = new RegExp(`(?<![\\w-])${theme}(?![\\w-])`)

    it('sets the verdict and semantic tokens nowhere but its own block', () => {
      expect(Object.keys(sources).length).toBeGreaterThan(20)
      const contract = /--(ok|bad|warn)(-ink)?\s*:|--(more|less)\s*:/
      const strays = Object.entries(sources).flatMap(([path, text]) =>
        rules(text)
          .filter(({ selector }) => names.test(selector))
          .filter(({ selector }) => selector !== own)
          .filter(({ body }) => contract.test(body))
          .map(({ selector }) => `${path}: ${selector}`),
      )
      expect(strays).toEqual([])
    })

    it('has exactly one block of its own', () => {
      const blocks = Object.values(sources).flatMap((text) =>
        rules(text).filter(({ selector }) => selector === own),
      )
      expect(blocks).toHaveLength(1)
    })
  },
)

it('swaps in the calm ground after every theme’s block, which is as specific', () => {
  const all = rules(sources['app.css'] ?? '')
  const calm = all.findIndex(({ selector }) => selector === '[data-calm]')
  expect(all[calm]?.body).toContain('--texture-bg: var(--texture-calm)')
  expect(calm).toBeGreaterThan(
    all.findLastIndex(({ selector }) => selector.includes('[data-theme')),
  )
})

describe('a sheet the theme’s accent is lost on', () => {
  const luminance = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map((at) => {
      const part = parseInt(hex.slice(at, at + 2), 16) / 255
      return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
    }) as [number, number, number]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }

  it.each([
    ['jolly', 'Chalkboard'],
    ['morytania', 'Gravestone'],
  ])('has its own in %s, dark or light enough to read: %s', (theme, sheet) => {
    const { body } = rules(sources['app.css'] ?? '').find(({ selector }) =>
      selector.includes(`[data-theme='${theme}']`),
    )!
    const colour = (token: string): string =>
      new RegExp(`${token}:\\s*(#[0-9a-f]{6});`).exec(body)![1]!
    const named = /--sheet-accent:\s*var\((--[\w-]+)\)/.exec(
      sources[`components/stage/sheets/${sheet}.svelte`] ?? '',
    )
    const [dark, light] = [colour(named?.[1] ?? '--accent'), colour('--scroll-paper')]
      .map(luminance)
      .sort((a, b) => a - b) as [number, number]
    expect((light + 0.05) / (dark + 0.05)).toBeGreaterThanOrEqual(4.5)
  })
})

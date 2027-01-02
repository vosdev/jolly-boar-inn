/** jsdom has no layout, so the stage's rules are checked in the sources' CSS. */

import { describe, expect, it } from 'vitest'

import scrollSource from './ClueScroll.svelte?raw'
import said from './Said.svelte?raw'
import source from './StageView.svelte?raw'

const SHEET_SOURCES = Object.values(
  import.meta.glob<string>('./sheets/*.svelte', { query: '?raw', import: 'default', eager: true }),
)

describe('the speaker above the sheet', () => {
  it('hides or dims only the line under the name, never the name itself', () => {
    expect(source).toMatch(/\.bubble\.off \.speech > :global\(:not\(\.name\)\) \{/)
    expect(source).toMatch(/\.bubble\.dim \.speech > :global\(:not\(\.name\)\) \{/)
    expect(source).not.toMatch(/\.bubble\.(off|dim) \{/)
  })

  it('keeps the way on at the foot of the box, however short the line above it', () => {
    const speech = source.match(/\.speech:has\(:global\(\.onward\)\) \{([^}]*)\}/)?.[1] ?? ''
    expect(speech).toContain('align-self: stretch;')
    expect(speech).toContain('flex-direction: column;')
    expect(said.match(/\n {2}\.onward \{([^}]*)\}/)?.[1]).toContain('margin: auto 0 0;')
  })
})

describe('the pin', () => {
  it('hangs over the answers, since the sheet row stacks above them', () => {
    const rule = source.match(/\n {2}\.stage-row \{([^}]*)\}/)?.[1] ?? ''
    expect(rule).toContain('position: relative')
    expect(rule).toMatch(/z-index: [1-9]/)
  })
})

describe('the map', () => {
  it('keeps the host on a stacked map while players pin', () => {
    expect(source).not.toMatch(/\.map\.pinning \.speaker/)
    expect(source).not.toMatch(/\.stage\.map \.speaker \{[^}]*display: none/)
  })
})

describe('the sheet inside the stage', () => {
  it('is styled from the stage only at its root, never inside it', () => {
    const markup = [scrollSource, ...SHEET_SOURCES]
      .map((file) => file.slice(file.indexOf('</script>'), file.indexOf('<style>')))
      .join('\n')
    const inside = new Set([
      ...[...markup.matchAll(/class="([^"]+)"/g)].flatMap((m) =>
        m[1]!.split(/\s+/).filter((name) => /^[\w-]+$/.test(name)),
      ),
      ...[...markup.matchAll(/class=\{(.+?)\}(?=[\s>])/gs)].flatMap(([, value]) => [
        ...[...value!.matchAll(/'([^']+)'/g)].flatMap((m) => m[1]!.split(/\s+/)),
        ...[...value!.matchAll(/[{,]\s*([\w-]+)(?=\s*[:,}])/g)].map((m) => m[1]!),
      ]),
    ])
    inside.delete('scroll')
    const reached = [...source.matchAll(/:global\(([^)]*)\)/g)].flatMap((m) =>
      [...m[1]!.matchAll(/\.([\w-]+)/g)].map((c) => c[1]!),
    )
    expect(inside.size).toBeGreaterThan(5)
    expect(reached.filter((name) => inside.has(name))).toEqual([])
  })
})

describe('a map stage', () => {
  it('keeps the sheet it lifts over the map under the top bar and its menus', () => {
    const rule = source.match(/\n {2}\.stage\.map \{([^}]*)\}/)?.[1] ?? ''
    expect(rule).toContain('isolation: isolate;')
  })

  it('has the speaker at the top and the sheet at the bottom, and the TV’s sheet at the top', () => {
    const rules = (selector: string) =>
      [...source.matchAll(/\n *(\.stage\.map[^{,]*) \{([^}]*)\}/g)]
        .filter(([, found, body]) => found === selector && !body!.includes('position:'))
        .map(([, , body]) => body)
    const speaker = rules('.stage.map .speaker')
    const sheet = rules('.stage.map .stage-row')
    const onTv = rules('.stage.map.tv .stage-row')
    for (const placed of [speaker, sheet, onTv]) expect(placed).toHaveLength(2)
    for (const body of speaker) expect(body).toMatch(/\n *top: /)
    for (const body of sheet) expect(body).toMatch(/\n *bottom: /)
    for (const body of onTv) expect(body).toMatch(/\n *top: /)
    expect([...speaker, onTv[0]].join()).not.toMatch(/\n *bottom: [\d.]/)
    expect(sheet.join()).not.toMatch(/\n *top: /)
  })
})

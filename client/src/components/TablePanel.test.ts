import { render, screen } from '@testing-library/svelte'
import { createRawSnippet } from 'svelte'
import { describe, expect, it } from 'vitest'

import type { TableGroups } from '../lib/tableGroups'
import TablePanel from './TablePanel.svelte'
import source from './TablePanel.svelte?raw'

const groups: TableGroups = { upper: [], lower: [], upperTeams: [], lowerTeams: [], tv: null }
const props = { groups, youId: null, labels: ['Ready', 'Not ready yet'] as const }
const button = createRawSnippet(() => ({ render: () => '<button>Start the game</button>' }))

describe('TablePanel', () => {
  it('keeps its foot out of what scrolls, so the buttons stay in sight', () => {
    render(TablePanel, { ...props, pinned: true, children: button })
    const scrolls = screen.getByText('Not ready yet').closest('.people')
    expect(scrolls).toBeTruthy()
    expect(scrolls!.contains(screen.getByRole('button', { name: 'Start the game' }))).toBe(false)
    // jsdom has no layout, so the rules are checked: the panel may shrink to its column, and
    // the people scroll for it.
    expect(source).toMatch(/:global\(\.fitted\) \.pinned \{\s*min-height: 0;/)
    expect(source).toMatch(/:global\(\.fitted\) \.people \{[^}]*overflow-y: auto;/)
    expect(source).toMatch(/:global\(\.fitted\) \.panel-foot \{\s*flex: none;/)
  })

  it('pins its foot to the bottom of the screen in a stacked room, and the page makes room', () => {
    const { unmount } = render(TablePanel, { ...props, pinned: true, children: button })
    const root = document.documentElement.style
    expect(root.getPropertyValue('--panel-foot')).toMatch(/px$/)
    expect(source).toMatch(/:global\(\.frame:not\(\.fitted\)\) \.panel-foot \{\s*position: fixed;/)
    expect(source).toMatch(
      /:global\(body:has\(\.frame:not\(\.fitted\) \.table-panel\.pinned\)\) \{\s*padding-bottom: calc\(var\(--panel-foot, 0px\)/,
    )
    unmount()
    expect(root.getPropertyValue('--panel-foot')).toBe('')
  })

  it('scrolls nothing of its own unless its foot is pinned', () => {
    const { container } = render(TablePanel, { ...props, children: button })
    expect(container.querySelector('.people')).toBeNull()
    expect(screen.getByRole('button', { name: 'Start the game' })).toBeTruthy()
  })
})

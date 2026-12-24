/** The What's new sheet: minors newest first, patches nested above them, markdown rendered. */

import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { BUILD_LABEL, RELEASES_URL } from '../lib/links'
import Changelog from './Changelog.svelte'

vi.mock('../lib/changelog', async (importOriginal) => {
  const real = await importOriginal<typeof import('../lib/changelog')>()
  return {
    ...real,
    CHANGELOG: real.parseChangelog(`# Changelog

## 1.1.0 - 26 Dec 2026

Five rooms at once.

### Highlights

- **Bold feature** — With \`code\` inline.

## 1.0.2 - 26 Dec 2026

A build fix.

## 1.0.1 - 26 Dec 2026

Our own machines.

## 1.0.0 - 25 Dec 2026

A footer.

## The initial idea - Summer of 2026

Popped into my head.
`),
  }
})

afterEach(() => {
  cleanup()
})

describe('Changelog', () => {
  it('lists minors and milestones newest first, with headings, lists and bold text', () => {
    render(Changelog, { onclose: () => {} })
    const groups = screen.getAllByRole('list')[0]!.querySelectorAll(':scope > li')
    expect(groups).toHaveLength(3)
    expect(groups[0]!.textContent).toContain('1.1')
    expect(groups[0]!.textContent).toContain('Five rooms at once.')
    expect(screen.getByRole('heading', { name: 'Highlights' })).toBeTruthy()
    expect(groups[0]!.querySelector('strong')?.textContent).toBe('Bold feature')
    expect(groups[0]!.querySelector('code')?.textContent).toBe('code')
    expect(groups[1]!.textContent).toContain('25 Dec 2026')
    expect(groups[1]!.textContent).toContain('A footer.')
    expect(groups[2]!.textContent).toContain('The initial idea')
    expect(groups[2]!.textContent).toContain('Summer of 2026')
  })

  it("nests a minor's patches above it, newest first", () => {
    render(Changelog, { onclose: () => {} })
    const minor = screen.getByText('A footer.').closest('li')!
    const patches = within(minor).getAllByRole('listitem')
    expect(patches.map((patch) => patch.textContent)).toEqual([
      expect.stringContaining('1.0.2'),
      expect.stringContaining('1.0.1'),
    ])
    expect(screen.queryByText('1.0.0')).toBeNull()
    expect(screen.getByText('1.0')).toBeTruthy()
    const newestPatch = screen.getByText('A build fix.')
    expect(
      newestPatch.compareDocumentPosition(screen.getByText('A footer.')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('names the running build', () => {
    render(Changelog, { onclose: () => {} })
    expect(screen.getByText(BUILD_LABEL)).toBeTruthy()
  })

  it('links every release on GitHub in a new tab', () => {
    render(Changelog, { onclose: () => {} })
    const link = screen.getByRole('link', { name: 'All releases on GitHub' })
    expect(link.getAttribute('href')).toBe(RELEASES_URL)
    expect(link.getAttribute('target')).toBe('_blank')
  })

  it('closes on Got it and on Escape', async () => {
    const onclose = vi.fn()
    render(Changelog, { onclose })
    await fireEvent.click(screen.getByRole('button', { name: 'Got it' }))
    await fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(onclose).toHaveBeenCalledTimes(2)
  })
})

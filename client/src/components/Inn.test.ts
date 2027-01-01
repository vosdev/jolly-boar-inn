/**
 * Jolly's two rooms: the bar with its trophies and bartender, and the taproom while a game is
 * played, only under Jolly, following `data-theme` on <html> as the menu changes it.
 */

import { render, waitFor } from '@testing-library/svelte'
import { tick } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { roomShown } from '../lib/roomFit'
import { tvFit } from '../lib/tv'
import { stubAnimations } from '../test-animate'
import Inn from './Inn.svelte'
import source from './Inn.svelte?raw'

describe('Inn', () => {
  beforeEach(() => {
    document.documentElement.dataset.theme = 'jolly'
    // jsdom lays nothing out; the drinks need a page to stand on.
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get: () => 1512,
    })
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
      configurable: true,
      get: () => 1240,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth
    delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight
    delete document.documentElement.dataset.theme
    delete document.documentElement.dataset.calm
    roomShown.set(null)
    tvFit.set(null)
  })

  const settle = async (): Promise<void> => {
    await new Promise((done) => setTimeout(done))
    await tick()
  }

  const shown = async (props: { playing?: boolean } = {}) => {
    const view = render(Inn, props)
    await settle()
    return { ...view, inn: view.container.querySelector<HTMLElement>('.inn')! }
  }

  const kinds = (inn: HTMLElement, kind: string): Element[] => [
    ...inn.querySelectorAll(`[data-kind="${kind}"]`),
  ]

  it('is the bar outside a game: bottles, a beer, one Broav, a unicorn, a bass and one bartender', async () => {
    const { inn } = await shown()
    expect(inn.dataset.inn).toBe('bar')
    expect(inn.getAttribute('aria-hidden')).toBe('true')
    expect(kinds(inn, 'bottle').length).toBeGreaterThan(20)
    expect(kinds(inn, 'beer').length).toBeGreaterThan(0)
    const hung = (side: string): string[] =>
      [...inn.querySelectorAll<HTMLImageElement>(`.side.${side} img`)].map(
        (img) => /([\w-]+)\.webp/.exec(img.src)![1]!,
      )
    expect(hung('left').sort()).toEqual(['mounted-bass', 'mounted-unicorn'])
    expect(hung('right')).toEqual(['mounted-broav', 'bartender'])
    for (const img of inn.querySelectorAll('img')) expect(img.alt).toBe('')
  })

  it.each([false, true])('is no room at all on a calm background: playing %s', async (playing) => {
    document.documentElement.dataset.calm = ''
    const { inn } = await shown({ playing })
    expect(inn).toBeNull()
  })

  it.each([
    [0, 'mounted-unicorn'],
    [0.9, 'mounted-bass'],
  ])('hangs the unicorn or the bass beside the page by chance: %d', async (chance, near) => {
    vi.spyOn(Math, 'random').mockReturnValue(chance)
    const { inn } = await shown()
    const beside = inn.querySelectorAll<HTMLImageElement>('.left .trophy:not(.far)')
    expect(beside).toHaveLength(1)
    expect(beside[0]!.src).toContain(near)
    expect(inn.querySelectorAll('.left .far')).toHaveLength(1)
  })

  it('stands the cups on the counter before the bartender, and the bottles behind him', async () => {
    const { inn } = await shown()
    const keeper = inn.querySelector('.keeper')!
    const after = Node.DOCUMENT_POSITION_FOLLOWING
    expect(keeper.compareDocumentPosition(kinds(inn, 'beer')[0]!) & after).toBeTruthy()
    expect(kinds(inn, 'bottle')[0]!.compareDocumentPosition(keeper) & after).toBeTruthy()
  })

  it('turns into the taproom while a game is played, and back into the bar after it', async () => {
    const { inn, rerender } = await shown({ playing: true })
    expect(inn.dataset.inn).toBe('taproom')
    expect(inn.querySelectorAll('.taproom')).toHaveLength(1)
    expect(source).toMatch(/\.taproom \{[^}]*background-image: var\(--texture-play\);/)
    expect(source).toMatch(
      /\.taproom::after \{[^}]*inset: 0;[^}]*background: rgb\(0 0 0 \/ 0\.33\);/,
    )
    expect(inn.querySelector('img')).toBeNull()
    expect(kinds(inn, 'beer').length).toBeGreaterThanOrEqual(9)
    await rerender({ playing: false })
    expect(inn.dataset.inn).toBe('bar')
    expect(inn.querySelector('.keeper')).not.toBeNull()
  })

  it('opens in the taproom when a game is on already, with no bar or fade before it', async () => {
    const undo = stubAnimations()
    // Its pictures are still on their way.
    vi.stubGlobal(
      'Image',
      class {
        src = ''
        decode = (): Promise<void> => new Promise(() => {})
      },
    )
    const faded = vi.spyOn(Element.prototype, 'animate')
    try {
      const { inn, rerender } = await shown({ playing: true })
      expect(inn.dataset.inn).toBe('taproom')
      expect(inn.querySelector('.bar')).toBeNull()
      expect(inn.querySelector('.cover')).not.toBeNull()
      expect(faded).not.toHaveBeenCalled()
      await rerender({ playing: false })
      expect(inn.dataset.inn).toBe('bar')
      expect(inn.querySelector('.cover')).toBeNull()
    } finally {
      vi.unstubAllGlobals()
      undo()
    }
  })

  it('fades the taproom over the bar, which stands until it is covered', async () => {
    const undo = stubAnimations()
    try {
      const { inn, rerender } = await shown()
      await rerender({ playing: true })
      await settle()
      expect(inn.querySelector('.taproom')).not.toBeNull()
      expect(inn.querySelector('.bar')).not.toBeNull()
      const after = Node.DOCUMENT_POSITION_FOLLOWING
      expect(
        inn.querySelector('.bar')!.compareDocumentPosition(inn.querySelector('.taproom')!) & after,
      ).toBeTruthy()
      await waitFor(() => expect(inn.querySelector('.bar')).toBeNull(), { timeout: 2000 })
    } finally {
      undo()
    }
  })

  it.each([false, true])(
    'draws the room once and only floor and a carpet under it, playing: %s',
    async (playing) => {
      const { inn } = await shown({ playing })
      const boards = inn.querySelector<HTMLElement>('.boards')!
      expect(boards.style.top).toBe('1240px')
      expect(boards.querySelectorAll('.carpet')).toHaveLength(1)
      expect(source).toMatch(/\.boards \{[^}]*background-image: var\(--texture-floor\);/)
      for (const drink of inn.querySelectorAll('[data-drink]'))
        expect(Number(drink.getAttribute('y'))).toBeLessThan(1240)
    },
  )

  it('is there under Jolly alone, and follows the theme', async () => {
    const { container } = await shown()
    document.documentElement.dataset.theme = 'wilderness'
    await settle()
    expect(container.querySelector('.inn')).toBeNull()
    document.documentElement.dataset.theme = 'jolly'
    await settle()
    expect(container.querySelector('.inn')).not.toBeNull()
  })

  it('hangs nothing behind a TV’s stage, but stocks its bar', async () => {
    tvFit.set({ scale: 1, width: 1300 })
    const { inn } = await shown()
    expect(inn.querySelector('.side')).toBeNull()
    expect(kinds(inn, 'bottle').length).toBeGreaterThan(20)
  })

  it('measures the wall beside a room from the room’s edge', async () => {
    roomShown.set({
      fit: { scale: 1, width: 1448, height: 844, most: 844, left: 32, compact: true },
    })
    const { inn } = await shown()
    expect(inn.classList.contains('beside-room')).toBe(true)
    expect(inn.style.getPropertyValue('--room-floor')).toBe('32px')
    const walls = inn.querySelector<HTMLElement>('.walls')!
    expect(walls.style.getPropertyValue('--beside-stage')).toBe('32px')
  })

  it('hangs the trophies in one place on every page, whatever that page’s own width', () => {
    const style = source.slice(source.indexOf('<style>')).replace(/\/\*[\s\S]*?\*\//g, '')
    expect(style).toMatch(
      /\.walls \{[^}]*--beside-stage: calc\(\(100vw - var\(--page-wide\)\) \/ 2\);/,
    )
    expect(style).not.toMatch(/\btransition:/)
  })

  it('fades the trophies out where they hung when a room opens, and never slides them', async () => {
    const undo = stubAnimations()
    try {
      const { inn } = await shown()
      const before = inn.querySelector<HTMLElement>('.walls')!
      roomShown.set({
        fit: { scale: 1, width: 1448, height: 844, most: 844, left: 32, compact: true },
      })
      await tick()
      expect(inn.querySelectorAll('.walls')).toHaveLength(2)
      expect(before.style.getPropertyValue('--beside-stage')).toBe('')
      await waitFor(() => expect(before.isConnected).toBe(false), { timeout: 2000 })
      expect(inn.querySelectorAll('.walls')).toHaveLength(1)
    } finally {
      undo()
    }
  })

  it('leaves the trophies hanging by a final screen or a Daily, whose stage is centred', async () => {
    const { inn } = await shown()
    const before = inn.querySelector<HTMLElement>('.walls')!
    const fit = { scale: 1, width: 1448, height: 844, most: 844, left: 32, compact: true }
    roomShown.set({ fit, centred: true })
    await tick()
    expect(inn.querySelector('.walls')).toBe(before)
    expect(before.style.getPropertyValue('--beside-stage')).toBe('')
  })

  it('fetches the taproom before any game is near', async () => {
    const fetched: string[] = []
    vi.stubGlobal(
      'Image',
      class {
        set src(url: string) {
          fetched.push(url)
        }
      },
    )
    vi.stubGlobal('requestIdleCallback', (run: () => void) => run())
    try {
      await shown()
      expect(fetched.some((url) => url.includes('inn-taproom'))).toBe(true)
      expect(fetched.some((url) => url.includes('table-drinks'))).toBe(true)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('never lets a trophy grow past 250px, so it stays off the shelves, or hang where it does not fit', () => {
    const style = source.slice(source.indexOf('<style>')).replace(/\/\*[\s\S]*?\*\//g, '')
    expect(style).toMatch(/--trophy: min\(250px, 100cqw - 14px\);/)
    expect(style).toMatch(/\.side img \{[^}]*display: none;/)
    expect(style).toMatch(
      /@container \(width >= 186px\) \{\s*\.side \.trophy:not\(\.far\),\s*\.side \.keeper/,
    )
    expect(style).toMatch(/@container \(width >= 620px\) \{\s*\.side \.far/)
  })
})

/**
 * A theme's floor is strewn while that theme is on, and only then, following `data-theme`
 * on <html> as the menu changes it.
 */

import { fireEvent, render } from '@testing-library/svelte'
import { tick } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import Floor from './Floor.svelte'

describe('Floor', () => {
  beforeEach(() => {
    // jsdom lays nothing out; the floor needs a size to scatter across.
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get: () => 1280,
    })
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
      configurable: true,
      get: () => 1920,
    })
  })

  afterEach(() => {
    delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth
    delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight
    delete document.documentElement.dataset.theme
    delete document.documentElement.dataset.calm
  })

  const drops = (container: HTMLElement, kind: string): number =>
    container.querySelectorAll(`[data-drop="${kind}"]`).length

  const settle = async (): Promise<void> => {
    await new Promise((done) => setTimeout(done))
    await tick()
  }

  it('draws nothing under another theme', async () => {
    document.documentElement.dataset.theme = 'jolly'
    const { container } = render(Floor)
    await tick()
    expect(container.querySelector('.floor')).toBeNull()
  })

  it.each([
    ['party_room', ['balloon', 'loot'], 80],
    ['jungle', ['monkey', 'tropical_wagtail', 'bush_snake', 'jungle_spider'], 3],
    ['pollnivneach', ['camel'], 1],
    ['morytania', ['araxyte', 'swamp_lizard', 'ghast'], 25],
    ['prifddinas', ['crystal_impling', 'prifddinas_rabbit', 'elf_guard'], 4],
  ])('strews the %s floor, hidden from screen readers', async (theme, kinds, least) => {
    document.documentElement.dataset.theme = theme
    const { container } = render(Floor)
    await tick()
    await tick()
    expect(container.querySelector('.floor')?.getAttribute('aria-hidden')).toBe('true')
    expect(container.querySelectorAll('[data-drop]').length).toBeGreaterThan(least)
    for (const kind of kinds) expect(drops(container, kind)).toBeGreaterThan(0)
  })

  it.each(['party_room', 'jungle', 'pollnivneach', 'morytania', 'prifddinas', 'wilderness'])(
    'clears the %s floor on a calm background, and strews it again after',
    async (theme) => {
      document.documentElement.dataset.theme = theme
      const { container } = render(Floor)
      await settle()
      expect(container.querySelector('.floor')).not.toBeNull()
      document.documentElement.dataset.calm = ''
      await settle()
      expect(container.querySelector('.floor')).toBeNull()
      delete document.documentElement.dataset.calm
      await settle()
      expect(container.querySelector('.floor')).not.toBeNull()
    },
  )

  it("lays the rugs on Pollnivneach's roofs under the camels, and none elsewhere", async () => {
    document.documentElement.dataset.theme = 'pollnivneach'
    const { container } = render(Floor)
    await settle()
    const rugs = [...container.querySelectorAll('[data-rug]')]
    expect(rugs.length).toBeGreaterThan(0)
    const camel = container.querySelector('[data-drop="camel"]')!
    expect(
      rugs.at(-1)!.compareDocumentPosition(camel) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    document.documentElement.dataset.theme = 'jungle'
    await settle()
    expect(container.querySelector('[data-rug]')).toBeNull()
  })

  it('draws the game sprites as images, never with styles', async () => {
    document.documentElement.dataset.theme = 'jungle'
    const { container } = render(Floor)
    await tick()
    await tick()
    const images = container.querySelectorAll('image')
    expect(images.length).toBeGreaterThan(0)
    for (const image of images) expect(image.getAttribute('href')).toBeTruthy()
    expect(container.querySelector('[style]')).toBeNull()
  })

  it('looms one monster from a corner of the Wilderness, and on a phone only in a game', async () => {
    document.documentElement.dataset.theme = 'wilderness'
    const { container, rerender } = render(Floor)
    await settle()
    const lurkers = container.querySelectorAll('[data-lurker]')
    expect(lurkers).toHaveLength(1)
    expect(lurkers[0]!.getAttribute('alt')).toBe('')
    expect(lurkers[0]!.classList.contains('corner')).toBe(false)
    await rerender({ corner: true })
    expect(lurkers[0]!.classList.contains('corner')).toBe(true)
    document.documentElement.dataset.theme = 'jungle'
    await settle()
    expect(container.querySelector('[data-lurker]')).toBeNull()
  })

  describe('popping', () => {
    afterEach(() => {
      vi.useRealTimers()
      for (const extra of document.querySelectorAll('.extra')) extra.remove()
    })

    const placeOf = (piece: Element): { clientX: number; clientY: number } => {
      const at = piece.closest('g[transform^="translate"]')!.getAttribute('transform')!
      const [clientX = 0, clientY = 0] = at.match(/[\d.]+/g)!.map(Number)
      return { clientX, clientY }
    }

    /** The Party Room, and its first balloon. */
    async function party() {
      vi.useFakeTimers()
      document.documentElement.dataset.theme = 'party_room'
      const { container } = render(Floor)
      await tick()
      await tick()
      const balloon = container.querySelector('[data-drop="balloon"]')!
      return { container, balloon, at: placeOf(balloon) }
    }

    it('bursts a clicked balloon and leaves what it held in its place', async () => {
      const { container, balloon, at } = await party()
      const balloons = drops(container, 'balloon')
      const loot = drops(container, 'loot')
      await fireEvent.click(balloon, at)
      expect(drops(container, 'burst')).toBe(1)
      expect(drops(container, 'balloon')).toBe(balloons - 1)
      await vi.advanceTimersByTimeAsync(200)
      expect(drops(container, 'burst')).toBe(0)
      expect(drops(container, 'loot')).toBe(loot + 1)
      expect(placeOf(container.querySelector('.fallen')!)).toEqual(at)
      await fireEvent.click(document.body, at)
      expect(drops(container, 'burst')).toBe(0)
      expect(drops(container, 'loot')).toBe(loot + 1)
    })

    it('lays every drop the same way round, on the floor or out of a mirrored balloon', async () => {
      const { container } = await party()
      for (const balloon of [...container.querySelectorAll('[data-drop="balloon"]')])
        await fireEvent.click(balloon, placeOf(balloon))
      await vi.advanceTimersByTimeAsync(200)
      expect(drops(container, 'balloon')).toBe(0)
      const loot = container.querySelectorAll('[data-drop="loot"]')
      expect(loot.length).toBeGreaterThan(80)
      for (const drop of loot) expect(drop.hasAttribute('transform')).toBe(false)
    })

    it('pops through see-through layout, but never through a panel or a control', async () => {
      const { container, at } = await party()
      const panel = document.createElement('section')
      panel.style.backgroundColor = 'rgb(255, 255, 255)'
      const layout = document.createElement('div')
      const button = document.createElement('button')
      layout.append(button)
      for (const extra of [panel, layout]) extra.className = 'extra'
      document.body.append(panel, layout)
      await fireEvent.click(panel, at)
      await fireEvent.click(button, at)
      expect(drops(container, 'burst')).toBe(0)
      await fireEvent.click(layout, at)
      expect(drops(container, 'burst')).toBe(1)
    })

    it('keeps the focus and the selection where a balloon is pressed, and only there', async () => {
      const { container, balloon, at } = await party()
      expect(await fireEvent.mouseDown(balloon, at)).toBe(false)
      const loot = placeOf(container.querySelector('[data-drop="loot"]')!)
      expect(await fireEvent.mouseDown(document.body, loot)).toBe(true)
    })
  })

  it('follows the theme as the player switches between floors and away', async () => {
    document.documentElement.dataset.theme = 'tzhaar'
    const { container } = render(Floor)
    document.documentElement.dataset.theme = 'party_room'
    await settle()
    expect(drops(container, 'balloon')).toBeGreaterThan(0)
    document.documentElement.dataset.theme = 'jungle'
    await settle()
    expect(drops(container, 'balloon')).toBe(0)
    expect(drops(container, 'monkey')).toBe(1)
    document.documentElement.dataset.theme = 'pollnivneach'
    await settle()
    expect(drops(container, 'monkey')).toBe(0)
    expect(drops(container, 'camel')).toBeGreaterThan(0)
    document.documentElement.dataset.theme = 'tzhaar'
    await settle()
    expect(container.querySelector('.floor')).toBeNull()
  })
})

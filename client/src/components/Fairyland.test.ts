/** Zanaris shows one of its two scenes while it is the page's theme, picked each page load. */

import { render } from '@testing-library/svelte'
import { tick } from 'svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'

import Fairyland from './Fairyland.svelte'

describe('Fairyland', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    delete document.documentElement.dataset.theme
    delete document.documentElement.dataset.calm
  })

  const scene = (container: HTMLElement): string | undefined =>
    container.querySelector<HTMLElement>('[data-scene]')?.dataset.scene

  it.each([
    [0, 'grove'],
    [0.49, 'grove'],
    [0.5, 'ring'],
    [0.99, 'ring'],
  ])('shows, at a roll of %d, the %s, hidden from screen readers', async (roll, wanted) => {
    vi.spyOn(Math, 'random').mockReturnValue(roll)
    document.documentElement.dataset.theme = 'zanaris'
    const { container } = render(Fairyland)
    await tick()
    expect(scene(container)).toBe(wanted)
    expect(container.querySelector('[data-scene]')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('shows neither scene on a calm background', async () => {
    document.documentElement.dataset.theme = 'zanaris'
    document.documentElement.dataset.calm = ''
    const { container } = render(Fairyland)
    await tick()
    expect(scene(container)).toBeUndefined()
  })

  it('keeps its scene as the player switches away and back, and shows none elsewhere', async () => {
    const settle = async (theme: string): Promise<void> => {
      document.documentElement.dataset.theme = theme
      await new Promise((done) => setTimeout(done))
      await tick()
    }
    document.documentElement.dataset.theme = 'zanaris'
    const { container } = render(Fairyland)
    await tick()
    const first = scene(container)
    await settle('jungle')
    expect(scene(container)).toBeUndefined()
    await settle('zanaris')
    expect(scene(container)).toBe(first)
  })
})

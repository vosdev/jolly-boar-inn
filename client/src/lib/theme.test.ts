/** The switches: `data-theme` on <html>, and the tab icon with it, and `data-calm`. */

import { favicons } from 'virtual:branding'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  applyStoredTheme,
  applyTheme,
  DEFAULT_THEME,
  getCalm,
  getTheme,
  setCalm,
  storedTheme,
  watchTheme,
} from './theme'

let icon: HTMLLinkElement

beforeEach(() => {
  icon = document.createElement('link')
  icon.rel = 'icon'
  icon.href = favicons.jolly!.href
  document.head.append(icon)
})

afterEach(() => icon.remove())

describe('applyTheme', () => {
  it('repaints the page and swaps the tab icon for the theme’s', () => {
    applyTheme('tzhaar')
    expect(document.documentElement.dataset.theme).toBe('tzhaar')
    expect(icon.getAttribute('href')).toBe(favicons.tzhaar!.href)
    expect(favicons.tzhaar!.href).not.toBe(favicons.jolly!.href)

    applyTheme('jolly')
    expect(icon.getAttribute('href')).toBe(favicons.jolly!.href)
  })
})

describe('getTheme', () => {
  afterEach(() => localStorage.clear())

  it.each(['gauntlet', 'corrupted_gauntlet'])(
    'gives a browser that stored the retired %s theme the default',
    (retired) => {
      localStorage.setItem('jbi:theme', retired)
      expect(storedTheme()).toBeNull()
      expect(getTheme()).toBe(DEFAULT_THEME)
    },
  )

  it('keeps a browser that picked Prifddinas in it', () => {
    localStorage.setItem('jbi:theme', 'prifddinas')
    expect(getTheme()).toBe('prifddinas')
  })
})

describe('a calm background', () => {
  const root = document.documentElement

  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    root.removeAttribute('data-calm')
  })

  it('is off until asked for, and remembered from then on', () => {
    applyStoredTheme()
    expect(root.hasAttribute('data-calm')).toBe(false)

    setCalm(true)
    expect(root.hasAttribute('data-calm')).toBe(true)
    root.removeAttribute('data-calm')
    applyStoredTheme()
    expect(root.hasAttribute('data-calm')).toBe(true)

    setCalm(false)
    applyStoredTheme()
    expect(root.hasAttribute('data-calm')).toBe(false)
  })

  it('stays as the theme changes', () => {
    setCalm(true)
    applyTheme('morytania')
    expect(root.hasAttribute('data-calm')).toBe(true)
  })

  it('still clears the page with storage throwing', () => {
    const denied = (): never => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied)
    expect(getCalm()).toBe(false)
    setCalm(true)
    expect(root.hasAttribute('data-calm')).toBe(true)
  })

  it('is told to whoever watches the theme', async () => {
    applyTheme('jungle')
    const look = vi.fn()
    const stop = watchTheme(look)
    expect(look).toHaveBeenLastCalledWith('jungle', false)
    setCalm(true)
    await vi.waitFor(() => expect(look).toHaveBeenLastCalledWith('jungle', true))
    stop()
  })
})

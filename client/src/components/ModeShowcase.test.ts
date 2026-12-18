/** Home's game modes: one host featured at a time beside every host's face, in groups. */

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as interlude from '../lib/interlude'
import { MODES, MODE_GROUPS, hostOf } from '../lib/modes'
import { npcArt } from '../lib/npcs'
import { STRANGER } from '../lib/randomEvents'
import { COMING_SOON } from '../lib/roster'
import { SAMPLES } from '../lib/samples'
import ModeShowcase, { ADVANCE_MS, ROSTER, SHOWN, SLIDES, WALK } from './ModeShowcase.svelte'

/** The modes Home features in turn: every shown one but those coming soon. */
const LIVE = SHOWN.filter((mode) => mode.soon !== true)

/** A draw of 0 starts on the first slide, so most tests can name slides by `SLIDES`. */
function startFirst(): void {
  vi.spyOn(Math, 'random').mockReturnValue(0)
}

beforeEach(() => {
  vi.useFakeTimers()
  startFirst()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const onpick = vi.fn()
const ontry = vi.fn()

function current(): HTMLElement {
  const on = document.querySelectorAll<HTMLElement>('.slide.on')
  expect(on).toHaveLength(1)
  return on[0] as HTMLElement
}

async function wait(ms: number): Promise<void> {
  await act(() => vi.advanceTimersByTime(ms))
}

function region(): HTMLElement {
  return screen.getByRole('region', { name: 'Game modes' })
}

function face(label: string | undefined): HTMLElement {
  return within(region()).getByRole('button', { name: label })
}

describe('ModeShowcase', () => {
  it('walks every shown mode once, in the roster order, then the random events', async () => {
    render(ModeShowcase, { onpick, ontry })
    const seen: string[] = []
    for (let i = 0; i < WALK.length; i++) {
      seen.push(current().dataset.mode as string)
      await wait(ADVANCE_MS)
    }
    const walked = ROSTER.flatMap((g) => g.slides.filter((s) => !s.soon).map((s) => s.id))
    expect(seen).toEqual([...walked, 'events'])
    expect([...seen].sort()).toEqual([...LIVE.map((m) => m.id), 'events'].sort())
    expect(current().dataset.mode).toBe(seen[0])
  })

  it('shows the host, name, greeting, blurb and tags of the featured mode', () => {
    render(ModeShowcase, { onpick, ontry })
    for (const mode of LIVE) {
      const slide = document.querySelector<HTMLElement>(`.slide[data-mode="${mode.id}"]`)!
      expect(slide.querySelector('img')?.getAttribute('src')).toBe(npcArt(mode.host.id).url)
      expect(slide.textContent).toContain(mode.label)
      expect(slide.textContent).toContain(`Hosted by ${mode.host.name}`)
      expect(slide.textContent).toContain(`“${mode.greeting}”`)
      expect(slide.textContent).toContain(mode.blurb)
      const tags = [...slide.querySelectorAll('.tags li')].map((t) => t.textContent)
      expect(tags).toEqual(mode.tags)
    }
  })

  it('starts each visit on a host drawn at random, then follows the roster', async () => {
    vi.mocked(Math.random).mockReturnValue(0.5)
    render(ModeShowcase, { onpick, ontry })
    const start = Math.floor(0.5 * WALK.length)
    expect(current().dataset.mode).toBe(WALK[start]?.id)
    await wait(ADVANCE_MS)
    expect(current().dataset.mode).toBe(WALK[start + 1]?.id)
  })

  it('puts every shown mode in exactly one group, each with one or two tags', () => {
    const grouped = ROSTER.flatMap((group) => group.slides.map((slide) => slide.id))
    const coming = COMING_SOON.map((mode) => mode.id)
    expect([...grouped].sort()).toEqual([...LIVE.map((mode) => mode.id), ...coming].sort())
    for (const mode of SHOWN) {
      expect(MODE_GROUPS.map((group) => group.id)).toContain(mode.group)
      expect(mode.tags?.length).toBeGreaterThanOrEqual(1)
      expect(mode.tags?.length).toBeLessThanOrEqual(2)
    }
  })

  it('draws the groups in order under their headings, then the random events', () => {
    render(ModeShowcase, { onpick, ontry })
    const headings = (level: number) =>
      within(region())
        .getAllByRole('heading', { level })
        .map((h) => h.textContent)
    expect(headings(2)).toEqual(['Game modes'])
    expect(headings(3)).toEqual([...MODE_GROUPS.map((group) => group.label), 'Random events'])
    expect(region().textContent).toContain(
      'In any round, a random event can drop in with a surprise question.',
    )
  })

  it('stands for the random events with the Mysterious Old Man', async () => {
    render(ModeShowcase, { onpick, ontry })
    await fireEvent.click(face('Random events'))
    const slide = current()
    expect(slide.dataset.mode).toBe('events')
    expect(slide.querySelector('img')?.getAttribute('src')).toBe(npcArt(STRANGER).url)
    expect(slide.textContent).toContain('Surprise visitors from across Gielinor')
    expect(slide.textContent).not.toContain('Hosted by')
    expect(slide.textContent).toContain(MODES.random_event?.greeting)
    expect([...slide.querySelectorAll('.tags li')].map((t) => t.textContent)).toEqual(['Any'])
    expect(within(slide).queryByRole('button', { name: /Try a question/ })).toBeNull()
    await fireEvent.click(within(slide).getByRole('button', { name: 'How to play Random events' }))
    expect(onpick).toHaveBeenCalledWith('events')
  })

  it('never shows a random event mode', () => {
    render(ModeShowcase, { onpick, ontry })
    const ids = [...document.querySelectorAll<HTMLElement>('.slide')].map((s) => s.dataset.mode)
    for (const never of ['random_event', 'random_events_only', 'custom']) {
      expect(ids).not.toContain(never)
    }
  })

  it('greys the modes coming soon at the end of their group, KGP Recon among them, unlabelled', () => {
    expect(COMING_SOON.map((mode) => mode.id)).toContain('kgp_recon')
    render(ModeShowcase, { onpick, ontry })
    for (const group of ROSTER) {
      const soon = group.slides.map((slide) => slide.soon)
      expect(soon).toEqual([...soon].sort((a, b) => Number(a) - Number(b)))
    }
    for (const mode of COMING_SOON) {
      const button = face(`${mode.label}, coming soon`)
      expect(button.classList.contains('soon')).toBe(true)
      expect(button.textContent).not.toContain('Soon')
    }
  })

  it('features a mode coming soon only when picked, with its hint and nothing to try', async () => {
    render(ModeShowcase, { onpick, ontry })
    await fireEvent.click(face('Diary Dash, coming soon'))
    const slide = current()
    const diary = COMING_SOON.find((mode) => mode.id === 'diary_dash')!
    expect(slide.dataset.mode).toBe('diary_dash')
    expect(slide.textContent).toContain(`Hosted by ${hostOf('diary_dash').host.name}`)
    expect(slide.textContent).toContain(diary.hint)
    expect(slide.querySelector('.greeting')).toBeNull()
    expect([...slide.querySelectorAll('.tags li')].map((t) => t.textContent)).toEqual(['Soon'])
    expect(within(slide).queryByRole('button')).toBeNull()
  })

  it('steps past the modes coming soon', async () => {
    render(ModeShowcase, { onpick, ontry })
    const seen = new Set<string>()
    for (let i = 0; i < SLIDES.length; i++) {
      seen.add(current().dataset.mode as string)
      await fireEvent.click(within(region()).getByRole('button', { name: 'Next host' }))
    }
    for (const mode of COMING_SOON) expect(seen.has(mode.id)).toBe(false)
  })

  it('draws every slide in one cell, so the tallest sets the height', () => {
    render(ModeShowcase, { onpick, ontry })
    const slides = document.querySelectorAll('.slide')
    expect(slides).toHaveLength(SLIDES.length)
    for (const slide of slides) expect(slide.parentElement?.classList).toContain('stack')
    const inert = [...document.querySelectorAll<HTMLElement>('.slide')].filter((s) => s.inert)
    expect(inert).toHaveLength(SLIDES.length - 1)
    expect(inert).not.toContain(current())
  })

  it('advances after 6 s and not before, filling the bar meanwhile', async () => {
    render(ModeShowcase, { onpick, ontry })
    const fill = document.querySelector<HTMLElement>('.fill')!
    await wait(ADVANCE_MS / 2)
    expect(fill.style.width).toBe('50%')
    await wait(ADVANCE_MS / 2 - 100)
    expect(current().dataset.mode).toBe(SLIDES[0]?.id)
    await wait(100)
    expect(current().dataset.mode).toBe(SLIDES[1]?.id)
    expect(fill.style.width).toBe('0%')
  })

  it('keeps moving while the pointer is over it', async () => {
    render(ModeShowcase, { onpick, ontry })
    await fireEvent.pointerEnter(region())
    await fireEvent.pointerMove(face(SLIDES[0]?.label))
    await wait(ADVANCE_MS)
    expect(current().dataset.mode).toBe(SLIDES[1]?.id)
  })

  it('stays put while a face has keyboard focus', async () => {
    render(ModeShowcase, { onpick, ontry })
    const first = face(SLIDES[0]?.label)
    vi.spyOn(first, 'matches').mockImplementation((selector) => selector === ':focus-visible')
    await fireEvent.focusIn(first)
    await wait(ADVANCE_MS * 3)
    expect(current().dataset.mode).toBe(SLIDES[0]?.id)
    await fireEvent.focusOut(first, { relatedTarget: document.body })
    await wait(ADVANCE_MS)
    expect(current().dataset.mode).toBe(SLIDES[1]?.id)
  })

  it('stops on the host whose face is clicked', async () => {
    render(ModeShowcase, { onpick, ontry })
    const pick = SLIDES[4]
    await fireEvent.click(face(pick?.label))
    expect(current().dataset.mode).toBe(pick?.id)
    expect(face(pick?.label).getAttribute('aria-pressed')).toBe('true')
    await wait(ADVANCE_MS * 3)
    expect(current().dataset.mode).toBe(pick?.id)
  })

  it('restarts from the bar, and stops again from it', async () => {
    render(ModeShowcase, { onpick, ontry })
    await fireEvent.click(face(SLIDES[2]?.label))
    await fireEvent.click(screen.getByRole('button', { name: 'Play the hosts in turn' }))
    await wait(ADVANCE_MS)
    expect(current().dataset.mode).toBe(SLIDES[3]?.id)
    await fireEvent.click(screen.getByRole('button', { name: 'Stop on this host' }))
    await wait(ADVANCE_MS * 2)
    expect(current().dataset.mode).toBe(SLIDES[3]?.id)
  })

  it("holds while the featured host's own button has focus, even once restarted", async () => {
    render(ModeShowcase, { onpick, ontry })
    await fireEvent.click(screen.getByRole('button', { name: 'Stop on this host' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Play the hosts in turn' }))
    const howTo = within(current()).getByRole('button', { name: /^How to play / })
    await fireEvent.focusIn(howTo)
    await wait(ADVANCE_MS * 3)
    expect(current().dataset.mode).toBe(SLIDES[0]?.id)
    await fireEvent.focusOut(howTo)
    await wait(ADVANCE_MS)
    expect(current().dataset.mode).toBe(SLIDES[1]?.id)
  })

  it('steps back and on from the bar, wrapping round, and keeps playing', async () => {
    render(ModeShowcase, { onpick, ontry })
    await fireEvent.click(screen.getByRole('button', { name: 'Previous host' }))
    expect(current().dataset.mode).toBe(SLIDES.at(-1)?.id)
    await fireEvent.click(screen.getByRole('button', { name: 'Next host' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Next host' }))
    expect(current().dataset.mode).toBe(SLIDES[1]?.id)
    await wait(ADVANCE_MS)
    expect(current().dataset.mode).toBe(SLIDES[2]?.id)
  })

  it('steps while stopped and stays stopped', async () => {
    render(ModeShowcase, { onpick, ontry })
    await fireEvent.click(screen.getByRole('button', { name: 'Stop on this host' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Next host' }))
    expect(current().dataset.mode).toBe(SLIDES[1]?.id)
    await wait(ADVANCE_MS * 3)
    expect(current().dataset.mode).toBe(SLIDES[1]?.id)
  })

  it('starts stopped with reduced motion, and plays once asked', async () => {
    vi.spyOn(interlude, 'reducedMotion').mockReturnValue(true)
    render(ModeShowcase, { onpick, ontry })
    await wait(ADVANCE_MS * 3)
    expect(current().dataset.mode).toBe(SLIDES[0]?.id)
    await fireEvent.click(screen.getByRole('button', { name: 'Play the hosts in turn' }))
    await wait(ADVANCE_MS)
    expect(current().dataset.mode).toBe(SLIDES[1]?.id)
  })

  it("offers a mode's Try a question when it has a sample, and its How to play", async () => {
    render(ModeShowcase, { onpick, ontry })
    const mode = SHOWN.find((m) => m.id in SAMPLES)!
    await fireEvent.click(face(mode.label))
    await fireEvent.click(
      within(current()).getByRole('button', { name: `Try a question from ${mode.label}` }),
    )
    expect(ontry).toHaveBeenCalledWith(mode.id)
    await fireEvent.click(
      within(current()).getByRole('button', { name: `How to play ${mode.label}` }),
    )
    expect(onpick).toHaveBeenCalledWith(mode.id)
  })

  it('is a region, not a live one', () => {
    render(ModeShowcase, { onpick, ontry })
    expect(region().querySelector('[aria-live]')).toBeNull()
    expect(region().hasAttribute('aria-live')).toBe(false)
  })
})

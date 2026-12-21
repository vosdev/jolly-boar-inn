/** "Already in the game": a mode's pack questions, searchable, with one line when there are none. */

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as api from '../../lib/api'
import { ApiFailure } from '../../lib/api'
import ExistingQuestions from './ExistingQuestions.svelte'

vi.mock('../../lib/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/api')>()
  return { ...real, getReportChoices: vi.fn(), getEveryChoice: vi.fn() }
})

function panel(): HTMLElement {
  return screen.getByRole('group', { name: 'Already in the game' })
}

function rows(): string[] {
  return [...panel().querySelectorAll('li')].map((li) =>
    (li.textContent ?? '').replace(/\s+/g, ' ').trim(),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(cleanup)

describe('ExistingQuestions', () => {
  it('shows a round on screenshots by its photos, since every one asks the same', async () => {
    const label = 'Where was this photo taken?'
    vi.mocked(api.getReportChoices).mockResolvedValue({
      by: 'question',
      choices: [
        { id: 'a', label, picture: 'a1b2c3d4e5f60718.webp' },
        { id: 'b', label, picture: '0f1e2d3c4b5a6978.webp' },
      ],
    })
    render(ExistingQuestions, { mode: 'kgp_recon', open: true })
    const photos = await screen.findAllByRole('img', { name: /^Photo \d$/ })
    expect(photos.map((img) => img.getAttribute('src'))).toEqual([
      '/pictures/a1b2c3d4e5f60718.webp',
      '/pictures/0f1e2d3c4b5a6978.webp',
    ])
    expect(screen.queryByLabelText('Search the questions already in the game')).toBeNull()
  })

  it('lists the mode’s questions and narrows them by word prefix, case and accents aside', async () => {
    vi.mocked(api.getReportChoices).mockResolvedValue({
      by: 'question',
      choices: [
        { id: 'a', label: 'Which boss drops the Abyssal whip?' },
        { id: 'b', label: 'Who sells the Pickaxe in Falador?' },
        { id: 'c', label: 'What does Ahrim’s robetop protect?' },
      ],
    })
    render(ExistingQuestions, { mode: 'bestiary', open: true })
    await waitFor(() => expect(rows()).toHaveLength(3))
    expect(api.getReportChoices).toHaveBeenCalledWith('bestiary')

    const search = screen.getByLabelText('Search the questions already in the game')
    await fireEvent.input(search, { target: { value: 'ABYS wh' } })
    expect(rows()).toEqual(['Which boss drops the Abyssal whip?'])
    await fireEvent.input(search, { target: { value: 'ahrim' } })
    expect(rows()).toEqual(['What does Ahrim’s robetop protect?'])
    await fireEvent.input(search, { target: { value: 'whi' } })
    expect(rows()).toEqual(['Which boss drops the Abyssal whip?'])
    await fireEvent.input(search, { target: { value: 'hip' } })
    expect(within(panel()).getByText('None of them match.')).toBeTruthy()
  })

  it('names each random event’s NPC, in roster order, the picked one’s first', async () => {
    vi.mocked(api.getReportChoices).mockResolvedValue({
      by: 'question',
      choices: [
        { id: 'r', label: 'Which tome?', random_event: 'reldo' },
        { id: 'b', label: 'Which skill?', random_event: 'bob' },
        { id: 's', label: 'Which sandwich?', random_event: 'sandwich_lady' },
      ],
    })
    const view = render(ExistingQuestions, { mode: 'random_event', open: true })
    await waitFor(() => expect(rows()).toHaveLength(3))
    expect(rows()).toEqual([
      'Sandwich Lady Which sandwich?',
      'Evil Bob Which skill?',
      'Reldo Which tome?',
    ])
    expect(panel().querySelectorAll('li img')).toHaveLength(3)

    await view.rerender({ mode: 'random_event', npc: 'reldo', open: true })
    expect(rows()[0]).toBe('Reldo Which tome?')

    await fireEvent.input(screen.getByLabelText('Search the questions already in the game'), {
      target: { value: 'evil' },
    })
    expect(rows()).toEqual(['Evil Bob Which skill?'])
  })

  describe('while a question is written', () => {
    const written = ['Which boss drops the whip']

    beforeEach(() => {
      vi.mocked(api.getReportChoices).mockResolvedValue({
        by: 'question',
        choices: [
          { id: 'a', label: 'Who sells the Pickaxe in Falador?' },
          { id: 'b', label: 'Which boss drops a Jar of sand?' },
          { id: 'c', label: 'Which boss drops the Abyssal whip?' },
        ],
      })
    })

    it('lists the ones like it, closest first, and says so', async () => {
      const view = render(ExistingQuestions, { mode: 'bestiary', open: true })
      await waitFor(() => expect(rows()).toHaveLength(3))
      await view.rerender({ written })
      expect(rows()[0]).toBe('Which boss drops the Abyssal whip?')
      expect(rows()).not.toContain('Who sells the Pickaxe in Falador?')
      expect(within(panel()).getByText('Like yours, closest first.')).toBeTruthy()
    })

    it('lists them all again once none is like it', async () => {
      const view = render(ExistingQuestions, { mode: 'bestiary', open: true, written })
      await waitFor(() => expect(rows().length).toBeLessThan(3))
      await view.rerender({ written: ['Zzyzx'] })
      expect(rows()).toHaveLength(3)
      expect(within(panel()).queryByText('Like yours, closest first.')).toBeNull()
    })

    it('leaves the list to the search once something is typed there', async () => {
      render(ExistingQuestions, { mode: 'bestiary', open: true, written })
      const search = await screen.findByLabelText('Search the questions already in the game')
      await fireEvent.input(search, { target: { value: 'pickaxe' } })
      expect(rows()).toEqual(['Who sells the Pickaxe in Falador?'])
    })
  })

  it('names what a verse is about, and finds it by that name', async () => {
    vi.mocked(api.getReportChoices).mockResolvedValue({
      by: 'question',
      choices: [
        { id: 'a', label: 'A cloak of flame.', about: 'Fire cape' },
        { id: 'b', label: 'It cracks like thunder.', about: 'Abyssal whip' },
      ],
    })
    const view = render(ExistingQuestions, { mode: 'forgetful_bard', open: true })
    await waitFor(() => expect(rows()[0]).toBe('Fire cape A cloak of flame.'))
    await view.rerender({ written: ['abysal whip', ''] })
    expect(rows()).toEqual(['Abyssal whip It cracks like thunder.'])
    await fireEvent.input(screen.getByLabelText('Search the questions already in the game'), {
      target: { value: 'fire' },
    })
    expect(rows()).toEqual(['Fire cape A cloak of flame.'])
  })

  it('names each minimap’s place, and shows the ones like the place written', async () => {
    const box = { min_x: 1, max_x: 2, min_y: 1, max_y: 2 }
    vi.mocked(api.getReportChoices).mockResolvedValue({
      by: 'question',
      choices: [
        {
          id: 'a',
          label: 'Where is this?',
          picture: 'a.webp',
          places: [{ name: 'Falador', ...box }],
        },
        {
          id: 'b',
          label: 'Where is this?',
          picture: 'b.webp',
          places: [{ name: 'Yanille', ...box }],
        },
      ],
    })
    const view = render(ExistingQuestions, { mode: 'minimap_guesser', open: true })
    await waitFor(() => expect(rows()).toEqual(['Falador', 'Yanille']))
    await view.rerender({ written: ['yanile'] })
    expect(rows()).toEqual(['Yanille'])
  })

  it('looks through every round for a question with none, and lists nothing until then', async () => {
    vi.mocked(api.getEveryChoice).mockResolvedValue([
      { id: 'a', label: 'Which boss drops the Abyssal whip?', mode: 'drop_table' },
      { id: 'b', label: 'Which tome?', mode: 'random_event', random_event: 'reldo' },
      { id: 'c', label: 'I crack like thunder.', mode: 'forgetful_bard', about: 'Abyssal whip' },
    ])
    const view = render(ExistingQuestions, { mode: null, open: true })
    expect(await screen.findByText(/show here as you type/)).toBeTruthy()
    expect(rows()).toEqual([])
    await view.rerender({ written: ['abyssal whip'] })
    expect(rows().sort()).toEqual([
      'Drop Table Which boss drops the Abyssal whip?',
      'The Forgetful Bard · Abyssal whip I crack like thunder.',
    ])
    await view.rerender({ written: ['Zzyzx'] })
    expect(rows()).toEqual([])
    expect(screen.getByText('None like yours yet, in any round.')).toBeTruthy()
    await fireEvent.input(screen.getByLabelText('Search the questions already in the game'), {
      target: { value: 'tome' },
    })
    expect(rows()).toEqual(['Random events · Reldo Which tome?'])
  })

  it('says in one line that a mode not built here has none, rather than an error', async () => {
    vi.mocked(api.getReportChoices).mockRejectedValue(
      new ApiFailure(422, 'bad_mode', "'prop_hunt' is not a mode with pack questions here"),
    )
    render(ExistingQuestions, { mode: 'prop_hunt', open: true })
    await within(panel()).findByText('The game has no questions here yet.')
    expect(document.querySelector('.banner')).toBeNull()
    expect(screen.queryByText(/prop_hunt/)).toBeNull()
    expect(screen.queryByRole('searchbox')).toBeNull()
  })

  it('says the same of a mode whose list is empty', async () => {
    vi.mocked(api.getReportChoices).mockResolvedValue({ by: 'question', choices: [] })
    render(ExistingQuestions, { mode: 'drop_table' })
    await within(panel()).findByText('The game has no questions here yet.')
    expect((panel() as HTMLDetailsElement).open).toBe(false)
  })
})

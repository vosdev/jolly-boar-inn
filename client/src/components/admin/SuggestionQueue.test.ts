/** The operator's queue: what a player typed drawn as text, review, and export then import. */

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as admin from '../../lib/admin'
import * as api from '../../lib/api'
import { npcArt } from '../../lib/npcs'
import * as crop from '../../lib/photoCrop'
import {
  roundsFor,
  type QuestionContent,
  type QueuedSuggestion,
  type SuggestedType,
} from '../../lib/suggestions'
import SuggestionQueue from './SuggestionQueue.svelte'

vi.mock('../../lib/admin', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/admin')>()
  return {
    ...real,
    getQueue: vi.fn(),
    setSuggestionStatus: vi.fn(),
    editSuggestion: vi.fn(),
    exportSuggestions: vi.fn(),
    markImported: vi.fn(),
    getSuggestionPicture: vi.fn(),
    getWholeScreenshot: vi.fn(),
  }
})

vi.mock('../../lib/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/api')>()
  return { ...real, tryQuestion: vi.fn() }
})

// jsdom loads no picture and has no canvas, so measuring and cutting one give fixed results.
vi.mock('../../lib/photoCrop', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/photoCrop')>()
  return { ...real, screenshotAt: vi.fn(), cut: vi.fn() }
})

const WIKI = 'https://oldschool.runescape.wiki/w/Barrows_Brothers'

function row(over: Partial<QueuedSuggestion> = {}): QueuedSuggestion {
  return {
    id: 'one',
    kind: 'question',
    content: {
      type: 'multiple_choice',
      mode: 'bestiary',
      wiki: WIKI,
      payload: {
        prompt: '<b>Which</b> is not a Barrows brother?',
        options: ['<i>Dharok</i>', 'Hazelmere'],
        answer_index: 0,
        explanation: '<script>alert(1)</script>',
      },
    },
    credit: 'AFKFisher',
    credit_shown: true,
    status: 'pending',
    created_at: '2026-10-04T10:00:00Z',
    exported_at: null,
    playable: false,
    ...over,
  }
}

const COUNTS = { pending: 1, approved: 0, rejected: 0, imported: 0 }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(admin.getQueue).mockResolvedValue({ suggestions: [row()], counts: COUNTS })
  vi.mocked(admin.setSuggestionStatus).mockResolvedValue(row({ status: 'approved' }))
  vi.mocked(admin.exportSuggestions).mockResolvedValue({ questions: [], items: [] })
  vi.mocked(admin.markImported).mockResolvedValue(1)
})

afterEach(cleanup)

describe('SuggestionQueue', () => {
  describe('a picture pin', () => {
    const payload = {
      prompt: 'Which of these is a player in disguise?',
      screenshot: 'screenshot:suggested-0123456789abcdef',
      width: 800,
      height: 450,
      target: { min_x: 0.4, max_x: 0.5, min_y: 0.4, max_y: 0.6 },
      reach: 0.1,
    }
    const pin = row({
      content: { type: 'picture_pin', mode: 'prop_hunt', difficulty: 'easy', payload },
    })

    beforeEach(() => {
      vi.mocked(admin.getQueue).mockResolvedValue({ suggestions: [pin], counts: COUNTS })
      vi.mocked(admin.editSuggestion).mockResolvedValue(pin)
      vi.mocked(admin.getSuggestionPicture).mockResolvedValue('blob:stored')
    })

    it('draws its own picture and names the target', async () => {
      const { container } = render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
      await fireEvent.click((await screen.findByText(/player in disguise/)).closest('button')!)
      expect(admin.getSuggestionPicture).toHaveBeenCalledWith('t', 'one')
      await waitFor(() => expect(container.querySelector('img[src="blob:stored"]')).toBeTruthy())
      expect(
        screen.getByText('40%–50% across, 40%–60% down, near misses to 10%', {
          selector: 'strong',
        }),
      ).toBeTruthy()
    })

    it('edits the target on the stored picture, which it never sends', async () => {
      render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
      await fireEvent.click((await screen.findByText(/player in disguise/)).closest('button')!)
      await waitFor(() => expect(admin.getSuggestionPicture).toHaveBeenCalled())
      await fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
      expect(screen.queryByLabelText('Screenshot', { selector: 'input' })).toBeNull()
      expect(screen.getByRole('img', { name: 'Your screenshot' }).getAttribute('src')).toBe(
        'blob:stored',
      )
      await fireEvent.click(screen.getByRole('radio', { name: 'Exact hits only' }))
      await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      const [, , body] = vi.mocked(admin.editSuggestion).mock.calls[0]!
      expect((body.content as QuestionContent).payload).toEqual({ ...payload, reach: 0 })
      expect('picture' in body).toBe(false)
    })
  })

  describe('a recon photo', () => {
    const payload = {
      prompt: 'Where was this photo taken?',
      targets: [{ name: 'Varrock square', min_x: 3200, max_x: 3230, min_y: 3420, max_y: 3440 }],
      screenshot: 'screenshot:suggested-0123456789abcdef',
      width: 800,
      height: 450,
      explanation: 'The fountain gives it away.',
    }
    const photo = row({
      content: { type: 'map_pin', mode: 'kgp_recon', difficulty: 'easy', payload },
    })

    beforeEach(() => {
      vi.mocked(admin.getQueue).mockResolvedValue({ suggestions: [photo], counts: COUNTS })
      vi.mocked(admin.editSuggestion).mockResolvedValue(photo)
      vi.mocked(admin.getSuggestionPicture).mockResolvedValue('blob:stored')
      vi.mocked(admin.getWholeScreenshot).mockResolvedValue('blob:whole')
      vi.mocked(crop.screenshotAt).mockResolvedValue({
        url: 'blob:whole',
        width: 1600,
        height: 1000,
      })
      vi.mocked(crop.cut).mockResolvedValue({ url: 'blob:cut', width: 1280, height: 720 })
    })

    it('edits the place on the stored picture, asks no ticks and never sends the picture', async () => {
      render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
      await fireEvent.click((await screen.findByText(/Varrock square/)).closest('button')!)
      await waitFor(() => expect(admin.getSuggestionPicture).toHaveBeenCalledWith('t', 'one'))
      await fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
      await screen.findByRole('button', { name: 'Save' })
      expect(screen.queryByLabelText('Screenshot', { selector: 'input' })).toBeNull()
      expect(screen.queryByText(/::renderself/)).toBeNull()
      expect(screen.getByRole('img', { name: 'Your screenshot' }).getAttribute('src')).toBe(
        'blob:stored',
      )
      await fireEvent.input(screen.getByLabelText('Location name (shown at the reveal)'), {
        target: { value: 'Varrock fountain' },
      })
      await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      const [, , body] = vi.mocked(admin.editSuggestion).mock.calls[0]!
      expect((body.content as QuestionContent).payload).toEqual({
        ...payload,
        targets: [{ ...payload.targets[0], name: 'Varrock fountain' }],
      })
      expect('picture' in body).toBe(false)
      expect('crop' in body).toBe(false)
    })

    it('crops the whole screenshot again, from where the suggester left it', async () => {
      const cropped = { ...photo, crop: { x: 0.1, y: 0.06, width: 0.8 } }
      vi.mocked(admin.getQueue).mockResolvedValue({ suggestions: [cropped], counts: COUNTS })
      const { container } = render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
      await fireEvent.click((await screen.findByText(/Varrock square/)).closest('button')!)
      await waitFor(() => expect(container.querySelector('img[src="blob:stored"]')).toBeTruthy())
      await fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
      await fireEvent.click(await screen.findByRole('button', { name: 'Adjust crop' }))
      const size = screen.getByLabelText('Crop size')
      expect(admin.getWholeScreenshot).toHaveBeenCalledWith('t', 'one')
      const box = container.querySelector<HTMLElement>('.cropper .window')!
      expect([box.style.left, box.style.top, box.style.width]).toEqual(['10%', '6%', '80%'])

      await fireEvent.input(size, { target: { value: '1' } })
      await fireEvent.change(size)
      await waitFor(() => expect(container.querySelector('img[src="blob:cut"]')).toBeTruthy())
      vi.mocked(admin.getSuggestionPicture).mockResolvedValue('blob:recut')
      await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      const [, , body] = vi.mocked(admin.editSuggestion).mock.calls[0]!
      expect(body.crop).toEqual({ x: 0, y: 0, width: 1 })
      expect('picture' in body).toBe(false)
      // The queue draws the new cut, not the one it had.
      await waitFor(() => expect(container.querySelector('img[src="blob:recut"]')).toBeTruthy())
    })

    it('moves only to a round drawn on a picture', () => {
      expect(roundsFor('map_pin', true).map((choice) => choice.id)).toEqual(['kgp_recon'])
    })
  })

  describe('a place on the map', () => {
    const payload = {
      prompt: 'Where is Falador?',
      targets: [{ name: 'Falador', min_x: 2940, max_x: 3060, min_y: 3310, max_y: 3400 }],
      reach: 150,
    }
    const place = row({
      content: {
        type: 'map_pin',
        mode: 'mark_the_map',
        wiki: 'https://oldschool.runescape.wiki/w/Falador',
        difficulty: 'easy',
        payload,
      },
    })

    beforeEach(() => {
      vi.mocked(admin.getQueue).mockResolvedValue({ suggestions: [place], counts: COUNTS })
      vi.mocked(admin.editSuggestion).mockResolvedValue(place)
    })

    it('gives the reviewer its name, box and reach', async () => {
      render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
      await fireEvent.click((await screen.findByText(/Where is Falador/)).closest('button')!)
      expect(
        screen.getByText('Falador (x 2940–3060, y 3310–3400, reach 150)', { selector: 'strong' }),
      ).toBeTruthy()
    })

    it('edits it in the same form, box and reach as stored, and may reword what it asks', async () => {
      render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
      await fireEvent.click((await screen.findByText(/Where is Falador/)).closest('button')!)
      await fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
      expect((screen.getByLabelText(/^Location name/) as HTMLInputElement).value).toBe('Falador')
      await fireEvent.input(screen.getByLabelText('Question prompt'), {
        target: { value: 'Where is the White Knights’ city?' },
      })
      await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      const [, id, body] = vi.mocked(admin.editSuggestion).mock.calls[0]!
      expect(id).toBe('one')
      expect((body.content as QuestionContent).payload).toEqual({
        ...payload,
        prompt: 'Where is the White Knights’ city?',
      })
    })
  })

  it('draws markup a player typed as text', async () => {
    const { container } = render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
    const summary = await screen.findByText('<b>Which</b> is not a Barrows brother?')
    await fireEvent.click(summary.closest('button')!)
    expect(screen.getByText('<i>Dharok</i>', { selector: 'strong' })).toBeTruthy()
    expect(screen.getByText('<script>alert(1)</script>')).toBeTruthy()
    expect(container.querySelector('.detail b, .detail i, .detail script')).toBeNull()
    expect(screen.getByText('Waits for its round')).toBeTruthy()
  })

  it('links the page to check it against, and approves it', async () => {
    render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
    await fireEvent.click((await screen.findByText(/is not a Barrows brother/)).closest('button')!)
    const link = screen.getByRole('link', { name: new RegExp(WIKI) })
    expect(link.getAttribute('href')).toBe(WIKI)
    expect(link.getAttribute('target')).toBe('_blank')
    await fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    expect(admin.setSuggestionStatus).toHaveBeenCalledWith('t', 'one', 'approved')
  })

  it('answers a suggestion and shows its reveal with the points', async () => {
    const view = { prompt: 'Which?', options: ['Hazelmere', 'Dharok'] }
    vi.mocked(api.tryQuestion).mockImplementation(async (_content, value = null) => ({
      view,
      reveal: { ...view, answer_index: 1 },
      result:
        value === null
          ? null
          : {
              value,
              correct: true,
              credit: 1,
              points: 1000,
              item_points: 0,
              item: null,
              by_book: false,
            },
      item_points: 0,
      item: null,
      by_book: false,
    }))
    render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
    await fireEvent.click((await screen.findByText(/is not a Barrows brother/)).closest('button')!)
    const reveal = screen.getByRole('radio', { name: 'Reveal' }) as HTMLInputElement
    // The server's view arrives after the preview's pause, and only it takes an answer.
    await waitFor(() => expect(reveal.matches(':disabled')).toBe(false), { timeout: 2000 })
    await fireEvent.click(screen.getByRole('button', { name: /Dharok/ }))
    expect(api.tryQuestion).toHaveBeenLastCalledWith(row().content, 1)
    expect(await screen.findByText('+1,000')).toBeTruthy()
    expect(reveal.checked).toBe(true)
  })

  describe('a Sort It Out ordering', () => {
    const ordering = row({
      content: {
        type: 'ordering',
        mode: 'sort_it_out',
        difficulty: 'medium',
        wiki: 'https://oldschool.runescape.wiki/w/Crafting',
        payload: {
          prompt: 'Sort the <b>gems</b> by level.',
          ends: ['Lowest', 'Highest'],
          entries: [
            { text: 'Sapphire', rank: 1, detail: 'Level 20' },
            { text: 'Opal', rank: 1 },
            { text: 'Emerald', rank: 2 },
          ],
          answer: [0, 1, 2],
          picks: 2,
        },
      },
      playable: true,
    })

    it('previews the entries shuffled, and gives the reviewer the right order', async () => {
      vi.mocked(admin.getQueue).mockResolvedValue({ suggestions: [ordering], counts: COUNTS })
      render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
      await fireEvent.click(
        (await screen.findByText(/Sort the <b>gems<\/b> by level/)).closest('button')!,
      )
      const preview = screen.getByLabelText('As players will see it')
      expect(preview.textContent).toContain('Sort the <b>gems</b> by level.')
      expect(preview.textContent).toContain('Opal')
      expect(preview.textContent).not.toContain('Level 20')
      expect(
        screen.getByText(/Sapphire \(Level 20\) = Opal → Emerald/, { selector: 'strong' }),
      ).toBeTruthy()
    })

    it('previews an order for a round this build no longer has, waiting for it', async () => {
      const content = {
        ...(ordering.content as object),
        mode: 'release_order',
      } as typeof ordering.content
      vi.mocked(admin.getQueue).mockResolvedValue({
        suggestions: [{ ...ordering, content, playable: false }],
        counts: COUNTS,
      })
      render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
      await fireEvent.click((await screen.findByText(/Sort the/)).closest('button')!)
      expect(screen.getByText('Waits for its round')).toBeTruthy()
      expect(screen.getByLabelText('As players will see it').textContent).toContain('Opal')
    })

    it('edits it in the same form, ties and picks as stored, and saves the ranks', async () => {
      vi.mocked(admin.getQueue).mockResolvedValue({ suggestions: [ordering], counts: COUNTS })
      vi.mocked(admin.editSuggestion).mockResolvedValue(ordering)
      render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
      await fireEvent.click((await screen.findByText(/Sort the/)).closest('button')!)
      await fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
      expect((screen.getByLabelText('Entry 1') as HTMLInputElement).value).toBe('Sapphire')
      const ties = screen.getAllByLabelText('Tied with the one above') as HTMLInputElement[]
      expect(ties.map((box) => box.checked)).toEqual([true, false])
      expect((screen.getByLabelText('Players order') as HTMLSelectElement).value).toBe('2')

      await fireEvent.click(ties[0]!)
      await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      const [, id, body] = vi.mocked(admin.editSuggestion).mock.calls[0]!
      expect(id).toBe('one')
      const payload = (body.content as unknown as { payload: { entries: { rank: number }[] } })
        .payload
      expect(payload.entries.map((entry) => entry.rank)).toEqual([1, 2, 3])
    })
  })

  it('previews an NPC’s order on their card and edits it in the same form', async () => {
    const event = row({
      content: {
        type: 'ordering',
        mode: 'random_event',
        random_event: 'fairy_queen',
        wiki: 'https://oldschool.runescape.wiki/w/Fairy_ring',
        payload: {
          intro: 'Turn the dials, mortal.',
          prompt: 'Which letters dial Zanaris, in order?',
          ends: ['First', 'Last'],
          entries: [
            { text: 'A', rank: 1 },
            { text: 'I', rank: 2 },
            { text: 'Q', rank: 3 },
          ],
          answer: [0, 1, 2],
        },
      },
      playable: true,
    })
    vi.mocked(admin.getQueue).mockResolvedValue({ suggestions: [event], counts: COUNTS })
    vi.mocked(admin.editSuggestion).mockResolvedValue(event)
    render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
    await fireEvent.click((await screen.findByText(/Which letters dial/)).closest('button')!)
    const preview = screen.getByLabelText('As players will see it')
    expect(within(preview).getByText('Fairy Queen', { selector: '.name' })).toBeTruthy()

    await fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.getByRole('radio', { name: 'Fairy Queen' })).toHaveProperty('checked', true)
    expect((screen.getByLabelText(/^Intro/) as HTMLTextAreaElement).value).toBe(
      'Turn the dials, mortal.',
    )
    await fireEvent.input(screen.getByLabelText(/^Intro/), { target: { value: 'Dial, mortal.' } })
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    const [, id, body] = vi.mocked(admin.editSuggestion).mock.calls[0]!
    expect(id).toBe('one')
    expect(body.content).toMatchObject({
      type: 'ordering',
      random_event: 'fairy_queen',
      payload: { intro: 'Dial, mortal.', answer: [0, 1, 2] },
    })
  })

  it('cannot approve an NPC’s question until it has an intro', async () => {
    const { content } = row()
    const question = content as QuestionContent
    const asked = (payload: Record<string, unknown>) =>
      row({
        content: {
          ...question,
          mode: 'random_event',
          random_event: 'bob',
          payload: { ...question.payload, prompt: 'Who purrs?', ...payload },
        },
      })
    const open = async () =>
      fireEvent.click((await screen.findByText('Who purrs?')).closest('button')!)

    vi.mocked(admin.getQueue).mockResolvedValue({
      suggestions: [asked({ intro: undefined })],
      counts: COUNTS,
    })
    const { unmount } = render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
    await open()
    expect(screen.getByRole('button', { name: 'Approve' })).toHaveProperty('disabled', true)
    expect(screen.getByText(/write its intro before approving it/)).toBeTruthy()
    unmount()

    vi.mocked(admin.getQueue).mockResolvedValue({
      suggestions: [asked({ intro: 'Meow.' })],
      counts: COUNTS,
    })
    render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
    await open()
    expect(screen.getByRole('button', { name: 'Approve' })).toHaveProperty('disabled', false)
    expect(screen.queryByText(/write its intro before approving it/)).toBeNull()
  })

  describe('a question with no round', () => {
    const { mode: _mode, ...content } = row().content as QuestionContent
    const unplaced = row({
      content: {
        ...content,
        difficulty: 'medium',
        payload: { ...content.payload, prompt: 'Unplaced?' },
      },
    })

    function rounds(): string[] {
      const select = screen.getByLabelText<HTMLSelectElement>('Round')
      return [...select.options].map((option) => option.textContent ?? '')
    }

    function labelsFor(type: SuggestedType): string[] {
      return roundsFor(type).map((choice) => choice.label)
    }

    it('reads "No round yet", from the house, and cannot be approved', async () => {
      vi.mocked(admin.getQueue).mockResolvedValue({ suggestions: [unplaced], counts: COUNTS })
      render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
      const summary = (await screen.findByText('Unplaced?')).closest('button')!
      expect(within(summary).getByText('No round yet')).toBeTruthy()
      expect(within(summary).queryByText('Waits for its round')).toBeNull()
      expect(summary.querySelector('img')?.getAttribute('src')).toBe(npcArt('house').url)
      await fireEvent.click(summary)
      expect(screen.getByRole('button', { name: 'Approve' })).toHaveProperty('disabled', true)
      expect(screen.getByText(/pick its round before approving it/)).toBeTruthy()
    })

    it('offers the rounds that take its type, and an NPC is then required', async () => {
      vi.mocked(admin.getQueue).mockResolvedValue({ suggestions: [unplaced], counts: COUNTS })
      vi.mocked(admin.editSuggestion).mockResolvedValue(unplaced)
      render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
      await fireEvent.click((await screen.findByText('Unplaced?')).closest('button')!)
      await fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
      expect(rounds()).toEqual(['No round yet', ...labelsFor('multiple_choice')])
      expect(rounds().slice(0, 2)).toEqual(['No round yet', 'A random event question'])
      expect(screen.queryByText('Who asks it')).toBeNull()
      await fireEvent.change(screen.getByLabelText('Round'), { target: { value: 'random_event' } })
      expect(screen.getByText('Who asks it')).toBeTruthy()
      await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      expect(screen.getByText('Pick who asks it.')).toBeTruthy()
      expect(admin.editSuggestion).not.toHaveBeenCalled()

      await fireEvent.change(screen.getByRole('combobox', { name: "What's it about?" }), {
        target: { value: 'bob' },
      })
      await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      const [, , body] = vi.mocked(admin.editSuggestion).mock.calls[0]!
      expect(body.content).toMatchObject({ mode: 'random_event', random_event: 'bob' })
    })

    it('saves with no mode while it stays without a round', async () => {
      vi.mocked(admin.getQueue).mockResolvedValue({ suggestions: [unplaced], counts: COUNTS })
      vi.mocked(admin.editSuggestion).mockResolvedValue(unplaced)
      render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
      await fireEvent.click((await screen.findByText('Unplaced?')).closest('button')!)
      await fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
      await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      const [, , body] = vi.mocked(admin.editSuggestion).mock.calls[0]!
      expect(body.content).not.toHaveProperty('mode')
    })

    it('moves a placed question only among the rounds that take its type', async () => {
      const ordering = row({
        content: {
          type: 'ordering',
          mode: 'sort_it_out',
          difficulty: 'medium',
          wiki: WIKI,
          payload: {
            prompt: 'Sort these.',
            ends: ['Lowest', 'Highest'],
            entries: [
              { text: 'A', rank: 1 },
              { text: 'B', rank: 2 },
              { text: 'C', rank: 3 },
            ],
            answer: [0, 1, 2],
          },
        },
      })
      vi.mocked(admin.getQueue).mockResolvedValue({ suggestions: [ordering], counts: COUNTS })
      vi.mocked(admin.editSuggestion).mockResolvedValue(ordering)
      render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
      await fireEvent.click((await screen.findByText('Sort these.')).closest('button')!)
      await fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
      expect(screen.getByLabelText<HTMLSelectElement>('Round').value).toBe('sort_it_out')
      expect(rounds()).toEqual(labelsFor('ordering'))
      await fireEvent.change(screen.getByLabelText('Round'), { target: { value: 'bestiary' } })
      await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      const [, , body] = vi.mocked(admin.editSuggestion).mock.calls[0]!
      expect(body.content).toMatchObject({ type: 'ordering', mode: 'bestiary' })
    })
  })

  it('names the item a Drop Table question asks to show', async () => {
    const pictured = row({
      content: {
        type: 'closest_number',
        mode: 'drop_table',
        wiki: 'https://oldschool.runescape.wiki/w/Dragon_warhammer',
        picture_item: 'Dragon warhammer',
        payload: { prompt: 'Once in how many kills?', answer: 3000 },
      },
    })
    vi.mocked(admin.getQueue).mockResolvedValue({ suggestions: [pictured], counts: COUNTS })
    render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
    await fireEvent.click((await screen.findByText('Once in how many kills?')).closest('button')!)
    const term = screen.getByText('Item to show')
    expect(term.nextElementSibling?.textContent).toBe('Dragon warhammer')
  })

  it('shows the difficulty, changes it, and drops it for an NPC’s question', async () => {
    const hard = row({ content: { ...row().content, difficulty: 'hard' } })
    vi.mocked(admin.getQueue).mockResolvedValue({ suggestions: [hard], counts: COUNTS })
    vi.mocked(admin.editSuggestion).mockResolvedValue(hard)
    render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
    await fireEvent.click((await screen.findByText(/is not a Barrows brother/)).closest('button')!)
    expect(screen.getByText('Difficulty').nextElementSibling?.textContent).toBe('Hard')
    await fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    const tier = within(screen.getByRole('group', { name: 'How hard is it?' }))
    expect(tier.getByRole<HTMLInputElement>('radio', { name: 'Hard' }).checked).toBe(true)
    await fireEvent.click(tier.getByRole('radio', { name: 'Easy' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    const [, , body] = vi.mocked(admin.editSuggestion).mock.calls[0]!
    expect(body.content).toMatchObject({ difficulty: 'easy' })

    await fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    await fireEvent.change(screen.getByLabelText('Round'), { target: { value: 'random_event' } })
    expect(screen.queryByRole('group', { name: 'How hard is it?' })).toBeNull()
  })

  it('says a question sent without a difficulty imports as medium', async () => {
    render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
    await fireEvent.click((await screen.findByText(/is not a Barrows brother/)).closest('button')!)
    expect(screen.getByText('Difficulty').nextElementSibling?.textContent).toBe(
      'Not set, imports as Medium',
    )
  })

  it('shows a Who’s That NPC? by its NPC, not its fixed prompt', async () => {
    const npc = row({
      content: {
        type: 'pick_from_list',
        mode: 'whos_that_npc',
        wiki: 'https://oldschool.runescape.wiki/w/Araxxor',
        payload: { prompt: "Who's that NPC?", subject: { name: 'Araxxor' } },
      },
    })
    vi.mocked(admin.getQueue).mockResolvedValue({ suggestions: [npc], counts: COUNTS })
    render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
    await fireEvent.click(
      (await screen.findByText('Araxxor', { selector: '.text' })).closest('button')!,
    )
    expect(screen.getByText('Araxxor', { selector: 'strong' })).toBeTruthy()
    const preview = screen.getByLabelText('As players will see it')
    expect(preview.querySelector('.picture img')).toBeNull()
    expect(preview.querySelector('.picture .placeholder')?.textContent).toBe(
      'The picture will be added once imported.',
    )
  })

  it('links a question’s non-wiki source beside, or instead of, its wiki page', async () => {
    const clip = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    const only = row({
      id: 'clip',
      content: {
        type: 'multiple_choice',
        mode: 'who_said_that',
        source_url: clip,
        payload: {
          prompt: 'Who said this?',
          quote: '<b>Hi</b>',
          options: ['A', 'B'],
          answer_index: 0,
        },
      },
    })
    vi.mocked(admin.getQueue).mockResolvedValue({ suggestions: [only, row()], counts: COUNTS })
    render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
    await fireEvent.click(
      (await screen.findByText('Who said this? “<b>Hi</b>”')).closest('button')!,
    )
    expect(
      screen.getByRole('link', { name: (name) => name.includes(clip) }).getAttribute('href'),
    ).toBe(clip)
    expect(screen.queryByRole('link', { name: /oldschool/ })).toBeNull()
    expect(
      screen.getByLabelText('As players will see it').querySelector('blockquote')?.textContent,
    ).toBe('<b>Hi</b>')
  })

  it('lists a source that repeats the wiki page twice, Fact-check and Also', async () => {
    const content = { ...(row().content as QuestionContent), wiki: WIKI, source_url: WIKI }
    vi.mocked(admin.getQueue).mockResolvedValue({
      suggestions: [row({ content })],
      counts: COUNTS,
    })
    const { container } = render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
    await fireEvent.click((await screen.findByText(/is not a Barrows brother/)).closest('button')!)
    const checks = [...container.querySelectorAll('.check')].map((check) => check.textContent)
    expect(checks).toEqual([`Fact-check ${WIKI} ↗`, `Also ${WIKI} ↗`])
  })

  it('draws a link that is not https as text, never as a link', async () => {
    const bad = 'javascript:alert(1)'
    const content = { ...(row().content as QuestionContent), wiki: undefined, source_url: bad }
    vi.mocked(admin.getQueue).mockResolvedValue({
      suggestions: [row({ content })],
      counts: COUNTS,
    })
    const { container } = render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
    await fireEvent.click((await screen.findByText(/is not a Barrows brother/)).closest('button')!)
    expect(screen.getByText(bad)).toBeTruthy()
    expect(container.querySelector(`a[href="${bad}"]`)).toBeNull()
  })

  it('exports the approved ones, then marks what was exported as imported', async () => {
    const createObjectURL = vi.fn(() => 'blob:x')
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const approved = { ...COUNTS, pending: 0, approved: 1 }
    vi.mocked(admin.getQueue).mockResolvedValue({
      suggestions: [row({ status: 'approved', playable: true })],
      counts: approved,
    })
    render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
    await fireEvent.click(await screen.findByRole('tab', { name: /Approved/ }))

    vi.mocked(admin.getQueue).mockResolvedValue({
      suggestions: [
        row({ status: 'approved', playable: true, exported_at: '2026-10-04T11:00:00Z' }),
      ],
      counts: approved,
    })
    await fireEvent.click(await screen.findByRole('button', { name: 'Export 1 approved' }))
    expect(admin.exportSuggestions).toHaveBeenCalledWith('t', 'approved')
    expect(click).toHaveBeenCalled()

    const mark = await screen.findByRole('button', { name: 'Mark 1 as imported' })
    await fireEvent.click(mark)
    expect(admin.markImported).toHaveBeenCalledWith('t')
    click.mockRestore()
  })

  it('hands a refused token back to the page', async () => {
    const onrefused = vi.fn()
    vi.mocked(admin.getQueue).mockRejectedValue(
      new (await import('../../lib/api')).ApiFailure(401, 'unauthorized', 'no'),
    )
    render(SuggestionQueue, { token: 't', onrefused })
    await vi.waitFor(() => expect(onrefused).toHaveBeenCalled())
    expect(within(document.body).queryByRole('list')).toBeNull()
  })

  it('lists the pack questions and other suggestions it looks like, answers included', async () => {
    const matches = [
      {
        score: 100,
        suggestion: null,
        question: {
          type: 'multiple_choice',
          mode: 'bestiary',
          payload: {
            prompt: 'Which boss?',
            options: ['Kalphite Queen', 'Zulrah'],
            answer_index: 0,
          },
        },
      },
      {
        score: 71,
        suggestion: 'two',
        question: {
          type: 'free_text',
          payload: { prompt: 'Who guards the lair?', accepted: ['KQ'] },
        },
      },
    ] satisfies QueuedSuggestion['matches']
    vi.mocked(admin.getQueue).mockResolvedValue({
      suggestions: [row({ matches })],
      counts: COUNTS,
    })
    render(SuggestionQueue, { token: 't', onrefused: vi.fn() })
    const summary = await screen.findByText('<b>Which</b> is not a Barrows brother?')
    await fireEvent.click(summary.closest('button')!)
    const listed = [...document.querySelectorAll('.matches li')].map((li) =>
      (li.textContent ?? '').replace(/\s+/g, ' ').trim(),
    )
    expect(listed).toEqual([
      '100% In Bestiary Which boss? Kalphite Queen',
      '71% Suggested for no round yet Who guards the lair? KQ',
    ])
  })
})

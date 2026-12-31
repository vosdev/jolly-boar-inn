/** A place for Lost in Gielinor on `/suggest`: Hans's description, never the name, and why. */

import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as api from '../../lib/api'
import { savePastGame } from '../../lib/history'
import { descriptionProblem, type QuestionContent } from '../../lib/suggestions'
import { pickDifficulty, renderSuggest, sendIt } from '../../test-suggest'

vi.mock('../../lib/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/api')>()
  return {
    ...real,
    getSuggestionAllowance: vi.fn(),
    sendSuggestion: vi.fn(),
    getReportChoices: vi.fn(),
    findSimilar: vi.fn(),
    tryQuestion: vi.fn(),
  }
})

vi.mock('../../lib/map', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/map')>()
  return { ...real, tilesLoad: vi.fn(() => Promise.resolve(true)) }
})

const FIELD = 'textarea, input:not([type=radio])'
const SEES = /^Hans's description/

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  savePastGame({ code: 'ABYSSAL', finishedAt: '2026-10-01T20:05:00Z', standings: [], youId: null })
  vi.mocked(api.getSuggestionAllowance).mockResolvedValue({ left: 10, retry_at: null })
  vi.mocked(api.findSimilar).mockResolvedValue([])
  vi.mocked(api.getReportChoices).mockResolvedValue({ by: 'question', choices: [] })
  vi.mocked(api.tryQuestion).mockRejectedValue(new api.ApiFailure(0, 'unreachable', 'offline'))
  vi.mocked(api.sendSuggestion).mockResolvedValue({ id: 'x' })
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

async function open(): Promise<void> {
  renderSuggest()
  await fireEvent.click(await screen.findByRole('button', { name: /Lost in Gielinor/ }))
}

async function type(label: string | RegExp, text: string): Promise<void> {
  await fireEvent.input(screen.getByLabelText(label, { selector: FIELD }), {
    target: { value: text },
  })
}

async function tapMap(): Promise<void> {
  const map = await waitFor(() => {
    const field = screen.getByText('Map location').closest('.field')!
    const found = field.querySelector<HTMLElement>('.leaflet-container')
    if (found === null) throw new Error('no map yet')
    return found
  })
  await fireEvent.keyDown(map, { key: 'Enter' })
}

async function trySend(): Promise<void> {
  await type('Your name', 'AFKFisher')
  await pickDifficulty('Easy')
  await sendIt()
}

describe('descriptionProblem', () => {
  it('refuses a word of the name, its plural or possessive, in any case', () => {
    expect(descriptionProblem('I am in FALADOR.', 'Falador')).toBe(
      'Can’t include “falador” from the location’s name.',
    )
    expect(descriptionProblem("Falador's walls.", 'Falador')).not.toBeNull()
    expect(descriptionProblem('So many castles.', 'Falador Castle')).toBe(
      'Can’t include “castle” from the location’s name.',
    )
  })

  it('lets the small words of a name pass, and needs some words', () => {
    expect(descriptionProblem('At the edge of a lake.', 'Isle of the Souls')).toBeNull()
    expect(descriptionProblem('  ', 'Falador')).toBe('Please enter a description.')
  })
})

describe('PlaceForm, described', () => {
  it('sends the description as the question, with no explanation', async () => {
    await open()
    await type(/^Location name/, 'Falador')
    await type(SEES, 'Big white walls and knights in white armour.')
    expect(screen.queryByLabelText(/^What gives it away/)).toBeNull()
    await tapMap()
    await trySend()
    await waitFor(() => expect(api.sendSuggestion).toHaveBeenCalled())
    const sent = vi.mocked(api.sendSuggestion).mock.calls[0]![0].content as QuestionContent
    expect(sent.mode).toBe('lost_in_gielinor')
    expect(sent.payload).toMatchObject({
      prompt: 'Big white walls and knights in white armour.',
      targets: [{ name: 'Falador' }],
    })
    expect(sent.payload).not.toHaveProperty('explanation')
  })

  it('shows the places already in the game only once asked, beside the new box', async () => {
    vi.mocked(api.getReportChoices).mockResolvedValue({
      by: 'question',
      choices: [
        {
          id: 'a',
          label: 'Big white walls.',
          places: [{ name: 'Falador', min_x: 2935, max_x: 3066, min_y: 3309, max_y: 3395 }],
        },
      ],
    })
    await open()
    await type(/^Location name/, 'Catherby')
    await tapMap()
    const field = screen.getByText('Map location').closest('.field')!
    const box = await screen.findByLabelText('Show places already in the game')
    const names = (): string[] =>
      [...field.querySelectorAll('.map-name')].map((tag) => `${tag.className}:${tag.textContent}`)
    await waitFor(() => expect(names()).toEqual(['map-name:Catherby']))
    await fireEvent.click(box)
    await waitFor(() => expect(names()).toEqual(['map-name:Catherby', 'map-name faint:Falador']))
  })

  it('opens the picker full screen, where a tap puts the box down as on the small map', async () => {
    await open()
    await type(/^Location name/, 'Catherby')
    await fireEvent.click(await screen.findByRole('button', { name: 'Full screen map' }))
    const dialog = screen.getByRole('dialog', { name: 'Pick location on map' })
    expect((dialog as HTMLDialogElement).open).toBe(true)
    const big = await waitFor(() => {
      const found = dialog.querySelector<HTMLElement>('.leaflet-container')
      if (found === null) throw new Error('no map yet')
      return found
    })
    expect(dialog.textContent).toContain('Click or tap the map to mark the location.')
    await fireEvent.keyDown(big, { key: 'Enter' })
    await waitFor(() => expect(dialog.querySelector('.map-name')?.textContent).toBe('Catherby'))
    await fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect((dialog as HTMLDialogElement).open).toBe(false)
    expect(dialog.querySelector('.leaflet-container')).toBeNull()
    const field = screen.getByText('Map location').closest('.field')!
    await waitFor(() => expect(field.querySelector('.map-name')?.textContent).toBe('Catherby'))
  })

  it('greys out the places when the round has none yet', async () => {
    await open()
    await waitFor(() => expect(api.getReportChoices).toHaveBeenCalled())
    const none = await screen.findByLabelText('Show places already in the game (none yet)')
    expect((none as HTMLInputElement).disabled).toBe(true)
  })

  it('refuses a description naming the place', async () => {
    await open()
    await type(/^Location name/, 'Falador')
    await type(SEES, 'The castle in Falador.')
    await tapMap()
    await trySend()
    expect(
      await screen.findByText('Can’t include “falador” from the location’s name.'),
    ).toBeTruthy()
    expect(api.sendSuggestion).not.toHaveBeenCalled()
  })
})

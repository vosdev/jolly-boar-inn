/** Trying a question being written: the server's view, an answer graded, and its reveal. */

import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as api from '../../lib/api'
import { questionPreview, type QuestionContent, type Trial } from '../../lib/suggestions'
import TryPreview from './TryPreview.svelte'

vi.mock('../../lib/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/api')>()
  return { ...real, tryQuestion: vi.fn() }
})

const CONTENT: QuestionContent = {
  type: 'multiple_choice',
  mode: 'bestiary',
  payload: {
    prompt: 'Which boss drops the Tanzanite fang?',
    options: ['Zulrah', 'Vorkath', 'Jad'],
    answer_index: 0,
  },
}
// The server's shuffle, which an answer is a position in.
const VIEW = {
  prompt: 'Which boss drops the Tanzanite fang?',
  options: ['Jad', 'Zulrah', 'Vorkath'],
}
const TRIAL: Trial = { view: VIEW, reveal: { ...VIEW, answer_index: 1 }, result: null }

function show(content: QuestionContent = CONTENT, answerable = true) {
  return render(TryPreview, { content, question: questionPreview(content), answerable })
}

const options = () =>
  screen
    .getAllByRole('button')
    .map((button) => button.textContent?.trim())
    .filter((text) => text !== '')

const revealSide = () => screen.getByRole('radio', { name: 'Reveal' }) as HTMLInputElement

async function settle(): Promise<void> {
  await vi.advanceTimersByTimeAsync(1000)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(api.tryQuestion).mockImplementation(async (_content, value = null) =>
    value === null
      ? TRIAL
      : {
          ...TRIAL,
          result: {
            value,
            correct: value === 1,
            credit: 0,
            points: value === 1 ? 1000 : 0,
            item_points: 0,
            item: null,
            by_book: false,
          },
        },
  )
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('TryPreview', () => {
  it('cannot show the reveal until the server has the question', async () => {
    show()
    expect(revealSide().matches(':disabled')).toBe(true)
    await settle()
    expect(revealSide().matches(':disabled')).toBe(false)
  })

  it('greys out only the reveal of an unfinished question', () => {
    render(TryPreview, { content: undefined, question: questionPreview(CONTENT) })
    const preview = screen.getByRole('radio', { name: 'Preview' }) as HTMLInputElement
    expect(preview.checked).toBe(true)
    expect(preview.matches(':disabled')).toBe(false)
    expect(revealSide().matches(':disabled')).toBe(true)
  })

  it('says on the greyed-out reveal what it waits for', async () => {
    const why = () => revealSide().closest('label')!.title
    const { rerender } = render(TryPreview, {
      content: undefined,
      question: questionPreview(CONTENT),
    })
    expect(why()).toBe('Finish the question to see the reveal.')
    vi.mocked(api.tryQuestion).mockRejectedValueOnce(
      new api.ApiFailure(429, 'rate_limited', 'slow'),
    )
    await rerender({ content: CONTENT })
    expect(why()).toBe('Loading the reveal…')
    await settle()
    expect(why()).toBe('Preview rate-limited — try again in a moment.')
    await rerender({
      content: { ...CONTENT, payload: { ...CONTENT.payload, prompt: 'Which boss?' } },
    })
    expect(why()).toBe('Loading the reveal…')
    await settle()
    expect(revealSide().matches(':disabled')).toBe(false)
    expect(why()).toBe('')
  })

  it('shows the options in the server’s order once it has them', async () => {
    show()
    await settle()
    expect(options().filter((text) => ['Jad', 'Zulrah', 'Vorkath'].includes(text ?? ''))).toEqual([
      'Jad',
      'Zulrah',
      'Vorkath',
    ])
  })

  it('grades an answer and reveals it with its points', async () => {
    show()
    await settle()
    await fireEvent.click(screen.getByRole('button', { name: /Zulrah/ }))
    await settle()
    expect(api.tryQuestion).toHaveBeenLastCalledWith(CONTENT, 1)
    expect(revealSide().checked).toBe(true)
    expect(screen.getByText('+1,000')).toBeTruthy()
  })

  it('reveals no answer as a bare +0, since the preview box is too narrow for the words', async () => {
    show()
    await settle()
    await fireEvent.click(revealSide())
    expect(document.querySelector('.bubble .slot .earned')?.textContent?.trim()).toBe('+0')
  })

  it('drops the answer and goes back to the question when the question changes', async () => {
    const { rerender } = show()
    await settle()
    await fireEvent.click(screen.getByRole('button', { name: /Zulrah/ }))
    await settle()
    const changed = { ...CONTENT, payload: { ...CONTENT.payload, prompt: 'Which boss?' } }
    await rerender({ content: changed, question: questionPreview(changed), answerable: true })
    expect(revealSide().checked).toBe(false)
    expect(revealSide().matches(':disabled')).toBe(true)
    expect(screen.queryByText('+1,000')).toBeNull()
  })

  it('takes no answer to a question nobody can answer yet', async () => {
    show(CONTENT, false)
    await settle()
    await fireEvent.click(screen.getByRole('button', { name: /Zulrah/ }))
    await settle()
    expect(api.tryQuestion).toHaveBeenCalledTimes(1)
    expect(revealSide().checked).toBe(false)
  })

  it('keeps a map and its minimap standing when the server’s view arrives', async () => {
    const pinned: QuestionContent = {
      type: 'map_pin',
      mode: 'minimap_guesser',
      payload: {
        prompt: 'Where is this?',
        targets: [
          { name: 'Draynor', min_x: 3074, max_x: 3112, min_y: 3231, max_y: 3269, round: true },
        ],
        minimap: { x: 3093, y: 3250, angle: 30 },
      },
    }
    const view = { prompt: 'Where is this?', north: 30, pins: 1 }
    vi.mocked(api.tryQuestion).mockResolvedValue({
      view,
      reveal: { ...view, targets: pinned.payload.targets, reach: 100 },
      result: null,
    })
    const { container } = show(pinned)
    const map = container.querySelector('.pin-map')
    const minimap = container.querySelector('canvas.drawn')
    expect(map).not.toBeNull()
    expect(minimap).not.toBeNull()

    await settle()
    expect(revealSide().matches(':disabled')).toBe(false)
    expect(container.querySelector('.pin-map')).toBe(map)
    expect(container.querySelector('canvas.drawn')).toBe(minimap)
  })

  it('shows every clue of a riddle, and keeps them standing when the server’s view arrives', async () => {
    const clues = ['First.', 'Second.', 'Third.', 'Fourth.', 'Fifth.']
    const riddle: QuestionContent = {
      type: 'pick_from_list',
      mode: 'riddles_of_the_sphinx',
      payload: { prompt: 'Who or what am I?', subject: { name: 'Mystic cards' }, clues },
    }
    const view = { prompt: 'Who or what am I?', clues }
    vi.mocked(api.tryQuestion).mockResolvedValue({
      view,
      reveal: { ...view, subject: { name: 'Mystic cards' } },
      result: null,
    })
    const { container } = show(riddle, false)
    const rungs = () => [...container.querySelectorAll('.ladder .clue')]
    const before = rungs()
    expect(before.map((rung) => rung.textContent)).toEqual(clues)

    await settle()
    expect(revealSide().matches(':disabled')).toBe(false)
    const after = rungs()
    expect(after).toHaveLength(clues.length)
    after.forEach((rung, n) => expect(rung).toBe(before[n]))
  })

  it('previews a Who’s That NPC? shadow with a placeholder and disabled combobox, and reveals the name', async () => {
    const npc: QuestionContent = {
      type: 'pick_from_list',
      mode: 'whos_that_npc',
      payload: { prompt: "Who's that NPC?", subject: { name: 'Araxxor' } },
    }
    const view = { prompt: "Who's that NPC?" }
    vi.mocked(api.tryQuestion).mockResolvedValue({
      view,
      reveal: { ...view, subject: { name: 'Araxxor' } },
      result: null,
    })
    const { container } = show(npc, false)
    await settle()
    expect(screen.queryByText('Loading the list…')).toBeNull()
    expect(screen.getByRole<HTMLInputElement>('combobox').disabled).toBe(true)
    expect(screen.getByText('This answer will be added to the list once imported.')).toBeTruthy()
    expect(container.querySelector('.picture .placeholder')?.textContent).toBe(
      'The picture will be added once imported.',
    )
    expect(container.querySelector('.caption')).toBeNull()

    await fireEvent.click(revealSide())
    expect(container.querySelector('.caption')?.textContent).toBe('Araxxor')
    expect(screen.getByText('Araxxor', { selector: '.answer strong' })).toBeTruthy()
  })
})

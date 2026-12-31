/** A recon photo on `/suggest`: the screenshot is cut to 16:9, the player picking the part. */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as api from '../../lib/api'
import { savePastGame } from '../../lib/history'
import * as crop from '../../lib/photoCrop'
import * as picture from '../../lib/suggestPicture'
import { CHOICES } from '../../lib/suggestions'
import { openTab, renderSuggest, sendIt } from '../../test-suggest'
import formSource from './PhotoForm.svelte?raw'
import SuggestionEditor from './SuggestionEditor.svelte'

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

// jsdom draws no picture and has no canvas, so reading and cutting one give fixed results.
vi.mock('../../lib/suggestPicture', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/suggestPicture')>()
  return { ...real, readPicture: vi.fn() }
})
vi.mock('../../lib/photoCrop', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/photoCrop')>()
  return { ...real, cut: vi.fn() }
})

const FIELD = 'textarea, input:not([type=radio])'

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  savePastGame({ code: 'ABYSSAL', finishedAt: '2026-10-01T20:05:00Z', standings: [], youId: null })
  vi.mocked(api.getSuggestionAllowance).mockResolvedValue({ left: 10, retry_at: null })
  vi.mocked(api.findSimilar).mockResolvedValue([])
  vi.mocked(api.getReportChoices).mockResolvedValue({ by: 'question', choices: [] })
  vi.mocked(api.tryQuestion).mockRejectedValue(new api.ApiFailure(0, 'unreachable', 'offline'))
  vi.mocked(picture.readPicture).mockResolvedValue({
    url: 'blob:whole',
    encoded: 'd2hvbGU=',
    width: 1000,
    height: 1000,
  })
  vi.mocked(crop.cut).mockResolvedValue({
    url: 'blob:cut',
    width: 992,
    height: 558,
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

async function upload(): Promise<void> {
  const file = new File(['x'], 'shot.png', { type: 'image/png' })
  await fireEvent.change(screen.getByLabelText('Screenshot', { selector: FIELD }), {
    target: { files: [file] },
  })
}

async function attach(withFile = true): Promise<void> {
  renderSuggest()
  await fireEvent.click(await screen.findByRole('button', { name: /KGP Recon/ }))
  if (withFile) await upload()
}

describe('PhotoForm', () => {
  it('offers the photos’ places on the picker, greyed out until there are some', async () => {
    renderSuggest()
    await fireEvent.click(await screen.findByRole('button', { name: /KGP Recon/ }))
    await openTab('Details')
    expect(screen.getByRole('button', { name: 'Full screen map' })).toBeTruthy()
    const none = await screen.findByLabelText('Show places already in the game (none yet)')
    expect((none as HTMLInputElement).disabled).toBe(true)
    cleanup()
    vi.mocked(api.getReportChoices).mockResolvedValue({
      by: 'question',
      choices: [
        {
          id: 'a',
          label: 'Where was this photo taken?',
          picture: 'a1b2c3d4e5f60718.webp',
          places: [{ name: 'Varrock', min_x: 3200, max_x: 3210, min_y: 3400, max_y: 3410 }],
        },
      ],
    })
    renderSuggest()
    await fireEvent.click(await screen.findByRole('button', { name: /KGP Recon/ }))
    const some = await screen.findByLabelText('Show places already in the game')
    expect((some as HTMLInputElement).disabled).toBe(false)
  })

  it('says where the screenshot will show until one is added, never that it is missing', async () => {
    renderSuggest()
    await fireEvent.click(await screen.findByRole('button', { name: /KGP Recon/ }))
    await fireEvent.click(screen.getByRole('radio', { name: 'Preview' }))
    expect(
      (await screen.findAllByText('Your screenshot will appear here.')).length,
    ).toBeGreaterThan(0)
    expect(screen.queryByText(/unavailable on this server/)).toBeNull()
  })

  it('asks for both ticks under the upload', async () => {
    renderSuggest()
    await fireEvent.click(await screen.findByRole('button', { name: /KGP Recon/ }))
    const ticks = screen.getByRole('group', { name: 'Before you send it' })
    const upload = screen.getByLabelText('Screenshot', { selector: FIELD })
    expect(ticks.compareDocumentPosition(upload) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
    expect(ticks.querySelectorAll('input[type=checkbox]')).toHaveLength(2)
  })

  it('cuts the screenshot to its largest 16:9 middle, and shows the cut', async () => {
    await attach()
    await waitFor(() => expect(crop.cut).toHaveBeenCalled())
    expect(crop.cut).toHaveBeenCalledWith('blob:whole', { x: 4, y: 221, width: 992, height: 558 })
    expect(screen.getByRole('img', { name: 'Your screenshot, whole' }).getAttribute('src')).toBe(
      'blob:whole',
    )
    await waitFor(() =>
      expect(document.querySelector('.preview .shot')?.getAttribute('src')).toBe('blob:cut'),
    )
  })

  it('cuts again, smaller, when the player keeps less', async () => {
    await attach()
    await waitFor(() => expect(crop.cut).toHaveBeenCalledTimes(1))
    const keep = screen.getByLabelText('Crop size')
    await fireEvent.input(keep, { target: { value: '0.5' } })
    await fireEvent.change(keep)
    await waitFor(() => expect(crop.cut).toHaveBeenCalledTimes(2))
    const [, smaller] = vi.mocked(crop.cut).mock.calls[1]!
    expect(smaller.width / 16).toBe(smaller.height / 9)
    expect(smaller.width).toBeLessThan(992)
  })

  it('says how big the screenshot is, and asks for a wider one under 1300 pixels', async () => {
    await attach()
    expect((await screen.findAllByText('1000 × 1000')).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/1300px wide or larger/).length).toBeGreaterThan(0)
    cleanup()
    vi.mocked(picture.readPicture).mockResolvedValue({
      url: 'blob:wide',
      encoded: 'd2lkZQ==',
      width: 1637,
      height: 981,
    })
    await attach()
    expect((await screen.findAllByText('1637 × 981')).length).toBeGreaterThan(0)
    expect(screen.queryByText(/look sharper/)).toBeNull()
  })

  it('opens the crop in a dialog on a new screenshot, and again on request', async () => {
    await attach()
    const dialog = (await screen.findByRole('heading', { name: 'Crop your screenshot' })).closest(
      'dialog',
    )!
    await waitFor(() => expect(dialog.open).toBe(true))
    await fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(dialog.open).toBe(false)
    await fireEvent.click(screen.getByRole('button', { name: 'Adjust crop' }))
    expect(dialog.open).toBe(true)
  })

  it('has a handle on every corner, which resizes from the one opposite', async () => {
    await attach()
    const cropper = (await screen.findByRole('img', { name: 'Your screenshot, whole' })).closest(
      '.cropper',
    ) as HTMLElement
    cropper.setPointerCapture = vi.fn()
    vi.spyOn(cropper, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1000, 1000))
    const corners = [...cropper.querySelectorAll<HTMLElement>('.corner')]
    expect(corners.map((corner) => corner.dataset.corner)).toEqual(['nw', 'ne', 'sw', 'se'])
    const box = cropper.querySelector<HTMLElement>('.window')!
    const before = parseFloat(box.style.left)
    await fireEvent.pointerDown(corners[3]!, { clientX: 996, clientY: 779 })
    await fireEvent.pointerMove(cropper, { clientX: 600, clientY: 556 })
    await fireEvent.pointerUp(cropper)
    expect(parseFloat(box.style.width)).toBeLessThan(65)
    expect(Math.abs(parseFloat(box.style.left) - before)).toBeLessThan(0.2)
  })

  it('draws the label that hides the orbs inside the box it crops with', async () => {
    await attach()
    await screen.findByRole('img', { name: 'Your screenshot, whole' })
    expect(document.querySelector('.cropper .window .dossier')).toBeTruthy()
  })

  it('sends the screenshot whole, with the part to keep', async () => {
    const save = vi.fn()
    const content = {
      type: 'map_pin' as const,
      mode: 'kgp_recon',
      difficulty: 'easy' as const,
      payload: {
        prompt: 'Where was this photo taken?',
        targets: [{ name: 'Varrock', min_x: 3200, max_x: 3230, min_y: 3420, max_y: 3440 }],
      },
    }
    render(SuggestionEditor, {
      choice: CHOICES.find((choice) => choice.id === 'kgp_recon')!,
      initial: { kind: 'question', content, credit: 'AFKFisher', credit_shown: true },
      onsave: save,
      oncancel: vi.fn(),
    })
    const file = new File(['x'], 'shot.png', { type: 'image/png' })
    await fireEvent.change(screen.getByLabelText('Screenshot', { selector: FIELD }), {
      target: { files: [file] },
    })
    await waitFor(() => expect(crop.cut).toHaveBeenCalled())
    await waitFor(() => expect(document.querySelector('img[src="blob:cut"]')).toBeTruthy())
    await fireEvent.click(screen.getByRole('button', { name: 'Send to Reldo' }))
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        picture: 'd2hvbGU=',
        crop: { x: 0.004, y: 0.221, width: 0.992 },
      }),
    )
  })

  it('says how to take the screenshot until there is one, and still offers to', async () => {
    await attach(false)
    const guide = () => screen.queryByRole('region', { name: 'How to take the screenshot' })
    expect(guide()!.querySelectorAll('li')).toHaveLength(9)
    await upload()
    await waitFor(() => expect(guide()).toBeNull())
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Preview' }).checked).toBe(true)
    await fireEvent.click(screen.getByRole('radio', { name: 'Screenshot guide' }))
    expect(guide()).toBeTruthy()
  })

  it('opens the guide’s example full size', async () => {
    await attach(false)
    await fireEvent.click(screen.getByRole('button', { name: 'Show the example full size' }))
    const dialog = screen.getByRole<HTMLDialogElement>('dialog', { name: 'Example screenshot' })
    expect(dialog.open).toBe(true)
  })

  it('says on hover what the reveal waits for', async () => {
    await attach(false)
    const reveal = screen.getByRole('radio', { name: 'Reveal' }).closest('label')!
    expect(reveal.title).toBe(
      'Add a screenshot, a location name, and a place on the map to see the reveal.',
    )
    await upload()
    await waitFor(() =>
      expect(reveal.title).toBe('Add a location name and a place on the map to see the reveal.'),
    )
  })

  it('asks where it was under Details, which the screenshot’s tab does not wait for', async () => {
    await attach()
    for (const tick of screen.getAllByRole('checkbox', { name: /^I / })) await fireEvent.click(tick)
    const steps = screen.getByRole('list', { name: 'Steps' })
    await waitFor(() => expect(steps.textContent).toMatch(/✓\s*Screenshot/))
    expect(steps.textContent).toMatch(/2\s*Details/)
    expect(screen.queryByRole('textbox', { name: /Location name/ })).toBeNull()
    await openTab('Details')
    expect(screen.getByRole('textbox', { name: /Location name/ })).toBeTruthy()
  })

  it('can be tried and revealed before the ticks, which only hold back sending', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
    await attach()
    await fireEvent.input(screen.getByLabelText('Location name (shown at the reveal)'), {
      target: { value: 'Varrock' },
    })
    const map = await waitFor(() => {
      const field = screen.getByText('Map location').closest('.field')!
      const found = field.querySelector<HTMLElement>('.leaflet-container')
      if (found === null) throw new Error('no map yet')
      return found
    })
    await fireEvent.keyDown(map, { key: 'Enter' })
    await waitFor(() => expect(api.tryQuestion).toHaveBeenCalled(), { timeout: 2000 })
    await sendIt()
    expect(screen.getByText('Please confirm both checkboxes before submitting.')).toBeTruthy()
    expect(api.sendSuggestion).not.toHaveBeenCalled()
  })

  it('fills its frame with the photo, whose border would letterbox a contained one', () => {
    const rule = formSource.match(/\n {2}\.picture img \{([^}]*)\}/)?.[1] ?? ''
    expect(rule).toContain('object-fit: fill;')
  })

  it('says why a second file is refused, and keeps the first', async () => {
    await attach()
    vi.mocked(picture.readPicture).mockResolvedValue('Image must be 5 MB or smaller.')
    const file = new File(['x'], 'better.png', { type: 'image/png' })
    await fireEvent.change(screen.getByLabelText('Screenshot', { selector: FIELD }), {
      target: { files: [file] },
    })
    expect(await screen.findByText('Image must be 5 MB or smaller.')).toBeTruthy()
  })

  it('refuses a screenshot too narrow for a 16:9 photo', async () => {
    vi.mocked(picture.readPicture).mockResolvedValue({
      url: 'blob:tall',
      encoded: 'dGFsbA==',
      width: 300,
      height: 1000,
    })
    await attach()
    expect(await screen.findByText('This image is too small for a 16:9 crop.')).toBeTruthy()
    expect(crop.cut).not.toHaveBeenCalled()
  })
})

/** Adding a screenshot: chosen, dropped or pasted, and what a refused one leaves behind. */

import { cleanup, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/svelte'
import { createRawSnippet } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as picture from '../../lib/suggestPicture'
import ScreenshotUpload from './ScreenshotUpload.svelte'

// jsdom draws no picture, so reading one gives a fixed result.
vi.mock('../../lib/suggestPicture', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/suggestPicture')>()
  return { ...real, readPicture: vi.fn() }
})

const READ = { url: 'blob:shot', encoded: 'eA==', width: 1600, height: 900 }
const FILE = new File(['x'], 'shot.png', { type: 'image/png' })
const TEXT = { types: ['text/plain'], files: [] }
const FILES = { types: ['Files'], files: [FILE] }

let onread: ReturnType<typeof vi.fn<(read: picture.ReadPicture) => void>>

beforeEach(() => {
  onread = vi.fn()
  vi.mocked(picture.readPicture).mockResolvedValue(READ)
})

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

function show(props: { refuse?: (read: picture.ReadPicture) => string | null } = {}) {
  const { container } = render(ScreenshotUpload, {
    id: 'form',
    missing: null,
    onread,
    children: createRawSnippet(() => ({ render: () => '<p>Up to 5 MB.</p>' })),
    ...props,
  })
  return container.querySelector<HTMLElement>('.zone')!
}

/** Sends `type` to `target` with `data`, and says whether the browser's own answer was stopped. */
async function send(
  type: 'paste' | 'drop' | 'dragOver',
  target: Element,
  data: object,
): Promise<boolean> {
  const key = type === 'paste' ? 'clipboardData' : 'dataTransfer'
  const event = createEvent[type](target, { [key]: data })
  await fireEvent(target, event)
  return event.defaultPrevented
}

describe('ScreenshotUpload', () => {
  it('takes a picture pasted anywhere on the page, and names it', async () => {
    show()
    expect(await send('paste', document.body, FILES)).toBe(true)
    await waitFor(() => expect(onread).toHaveBeenCalledWith(READ))
    expect(screen.getByText('✓ shot.png')).toBeTruthy()
  })

  it('leaves pasted text alone, and a field its text when a picture comes with it', async () => {
    show()
    const field = document.body.appendChild(document.createElement('input'))
    expect(await send('paste', document.body, TEXT)).toBe(false)
    expect(await send('paste', field, { types: ['text/plain', 'Files'], files: [FILE] })).toBe(
      false,
    )
    expect(picture.readPicture).not.toHaveBeenCalled()
    await send('paste', field, FILES)
    await waitFor(() => expect(onread).toHaveBeenCalledTimes(1))
  })

  it('takes no paste while its tab is hidden or a dialog is open', async () => {
    const zone = show()
    zone.parentElement!.hidden = true
    await send('paste', document.body, FILES)
    zone.parentElement!.hidden = false
    const dialog = document.body.appendChild(document.createElement('dialog'))
    dialog.setAttribute('open', '')
    await send('paste', document.body, FILES)
    expect(picture.readPicture).not.toHaveBeenCalled()
  })

  it('takes a picture dropped on it, lit up while one hangs over it', async () => {
    const zone = show()
    await send('dragOver', zone, FILES)
    expect(zone.classList.contains('over')).toBe(true)
    expect(await send('drop', zone, FILES)).toBe(true)
    expect(zone.classList.contains('over')).toBe(false)
    await waitFor(() => expect(onread).toHaveBeenCalledWith(READ))
  })

  it('stops a file dropped beside it from replacing the page, and does not take it', async () => {
    show()
    expect(await send('dragOver', document.body, FILES)).toBe(true)
    expect(await send('drop', document.body, FILES)).toBe(true)
    expect(await send('drop', document.body, TEXT)).toBe(false)
    expect(picture.readPicture).not.toHaveBeenCalled()
  })

  it('says why a picture is refused and lets go of it, until one will do', async () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    show({ refuse: (read) => (read.width > 2000 ? 'Too wide.' : null) })
    vi.mocked(picture.readPicture).mockResolvedValueOnce({ ...READ, width: 3000 })
    await send('paste', document.body, FILES)
    expect(await screen.findByText('Too wide.')).toBeTruthy()
    expect(revoke).toHaveBeenCalledWith('blob:shot')
    expect(onread).not.toHaveBeenCalled()
    await send('paste', document.body, FILES)
    await waitFor(() => expect(onread).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Too wide.')).toBeNull()
  })
})

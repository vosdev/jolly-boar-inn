import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { EDIT_SETTLES_MS, TonightEdits } from './tonightEdits.svelte'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('says nothing about an upload that a later one has overtaken', async () => {
  const answers: { ok: () => void; fail: () => void }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise((resolve, reject) => {
          answers.push({
            ok: () => resolve(new Response(null, { status: 204 })),
            fail: () => reject(new TypeError('Failed to fetch')),
          })
        }),
    ),
  )
  const edits = new TonightEdits(() => {})
  for (let upload = 0; upload < 2; upload++) {
    edits.upload('ABYSSAL', 'session', [])
    await vi.advanceTimersByTimeAsync(EDIT_SETTLES_MS)
  }
  expect(answers).toHaveLength(2)

  answers[1]!.ok()
  await vi.advanceTimersByTimeAsync(0)
  answers[0]!.fail()
  await vi.advanceTimersByTimeAsync(0)
  expect(edits.unsaved).toBeNull()
})

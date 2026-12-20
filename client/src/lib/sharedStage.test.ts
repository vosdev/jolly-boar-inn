/**
 * The shared stage's hand-over, on a stage drawn by hand: jsdom lays nothing out, so what is
 * checked is what the hand-over marks, not what a browser would paint.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SharedStage, type Parts } from './sharedStage.svelte'
import { WORDS_IN_MS } from './stageMoves'

function stageRoot(): HTMLElement {
  const root = document.createElement('div')
  root.className = 'stage'
  root.innerHTML =
    '<div class="stage-row"><div class="scroll"><div class="content"></div></div></div><div class="under"></div>'
  document.body.append(root)
  return root
}

function parts(): Parts {
  return { paper: document.createElement('p'), under: document.createElement('div'), said: null }
}

describe('a hand-over', () => {
  let root: HTMLElement

  beforeEach(() => {
    vi.useFakeTimers()
    HTMLElement.prototype.animate = vi.fn(
      () => ({ cancel: () => {} }) as unknown as Animation,
    ) as unknown as typeof HTMLElement.prototype.animate
    root = stageRoot()
  })

  afterEach(() => {
    root.remove()
    vi.useRealTimers()
    delete (HTMLElement.prototype as Partial<HTMLElement>).animate
  })

  it('keeps a card on the stage unseen with the new words, and fades it in with them', async () => {
    const stage = new SharedStage()
    stage.attach(root)
    stage.enter(stage.begin({ host: 'sphinx', scene: 'q1' }), parts())
    expect(root.hasAttribute('data-arriving')).toBe(false)

    stage.enter(stage.begin({ host: 'sphinx', scene: 'q2' }), parts())
    expect(root.hasAttribute('data-arriving')).toBe(true)
    const card = document.createElement('figure')
    card.setAttribute('data-stage-card', '')
    root.append(card)

    await vi.runAllTimersAsync()
    expect(root.hasAttribute('data-arriving')).toBe(false)
    expect(card.animate).toHaveBeenCalledWith([{ opacity: 0 }, { opacity: 1 }], {
      duration: WORDS_IN_MS,
      easing: 'ease-out',
    })
    const faded = vi.mocked(HTMLElement.prototype.animate).mock.contexts
    expect(faded).toContain(card)
  })
})

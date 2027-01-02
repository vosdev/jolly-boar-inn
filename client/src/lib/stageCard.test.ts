import { afterEach, describe, expect, it, vi } from 'vitest'

import { toStage } from './stageCard'

describe('a picture’s card on a map stage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.replaceChildren()
  })

  it('knows how far the sheet reaches up from the stage’s foot, to stand over it', () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(700)
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(600)
    document.body.innerHTML =
      '<div class="stage map"><div class="stage-row"><figure></figure></div></div>'
    const card = document.querySelector('figure')!
    const off = toStage(card, () => {})
    expect(card.parentElement?.className).toBe('stage map')
    expect(card.style.getPropertyValue('--above')).toBe('100px')
    off()
  })

  it('knows where the sheet ends, for the TV’s at the top', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(20)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(130)
    document.body.innerHTML =
      '<div class="stage map tv"><div class="stage-row"><figure></figure></div></div>'
    const card = document.querySelector('figure')!
    toStage(card, () => {})
    expect(card.style.getPropertyValue('--below')).toBe('150px')
  })
})

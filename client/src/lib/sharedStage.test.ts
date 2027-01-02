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

  it('holds the scroll until it is done, though a new look rewrites its classes', async () => {
    const stage = new SharedStage()
    stage.attach(root)
    stage.enter(stage.begin({ host: 'sphinx', scene: 'q1' }), parts())
    const scroll = root.querySelector('.scroll')!

    stage.enter(stage.begin({ host: 'sphinx', scene: 'q2' }), parts())
    // What Svelte does to an element whose `class` holds an object that changed.
    scroll.className = 'scroll fill'
    expect(scroll.hasAttribute('data-morphing')).toBe(true)

    await vi.runAllTimersAsync()
    expect(scroll.hasAttribute('data-morphing')).toBe(false)
  })

  it('starts the move where the scroll was, on a map whose sheet stands on its foot', async () => {
    const stage = new SharedStage()
    stage.attach(root)
    stage.enter(stage.begin({ host: 'sphinx', scene: 'q1' }), parts())
    const scroll = root.querySelector<HTMLElement>('.scroll')!
    // 100px tall and 20px down, then 60px tall with its foot at 500px.
    let onMap = false
    vi.spyOn(scroll, 'getBoundingClientRect').mockImplementation(() => {
      const height = parseFloat(scroll.style.height) || (onMap ? 60 : 100)
      return new DOMRect(0, onMap ? 500 - height : 20, 400, height)
    })

    stage.enter(stage.begin({ host: 'sphinx', scene: 'q2', map: 'open' }), parts())
    onMap = true
    await vi.runAllTimersAsync()
    const moves = vi.mocked(HTMLElement.prototype.animate).mock
    const [from] = moves.calls[moves.contexts.indexOf(scroll)]![0] as Keyframe[]
    // At its old height the scroll's top would rest at 400px, and it was at 20px.
    expect(from).toMatchObject({ height: '100px', transform: 'translate(0px, -380px)' })
  })
})

describe('an event that no host stands under', () => {
  it('walks the last host off before the NPC comes on', async () => {
    vi.useFakeTimers()
    HTMLElement.prototype.animate = vi.fn(
      () => ({ cancel: () => {} }) as unknown as Animation,
    ) as unknown as typeof HTMLElement.prototype.animate
    const root = stageRoot()
    try {
      const stage = new SharedStage()
      stage.attach(root)
      stage.enter(stage.begin({ host: 'nieve', bubble: 'on', scene: 'q5' }), parts())
      const event = stage.begin({
        host: 'boar',
        guest: 'fairy_queen',
        bubble: 'on',
        entering: true,
        hostElsewhere: true,
        scene: 'q6',
      })
      stage.enter(event, parts())
      expect(stage.presence).toBe('leaving')
      expect(stage.shown?.look.host).toBe('nieve')

      await vi.runAllTimersAsync()
      expect(stage.presence).toBe('here')
      expect(stage.shown).toBe(event)
    } finally {
      root.remove()
      vi.useRealTimers()
      delete (HTMLElement.prototype as Partial<HTMLElement>).animate
    }
  })
})

describe('a sheet drawn anew under the words', () => {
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

  /** Another theme's sheet: the old `.content` goes, whatever is on it, and an empty one comes. */
  function redraw(): HTMLElement {
    const content = document.createElement('div')
    content.className = 'content'
    root.querySelector('.content')!.replaceWith(content)
    return content
  }

  it('gets the words of the screen that has the stage', () => {
    const stage = new SharedStage()
    stage.attach(root)
    const words = parts()
    stage.enter(stage.begin({ host: 'sphinx', scene: 'q1' }), words)

    const content = redraw()
    stage.rewrite(content)
    expect(content.contains(words.paper)).toBe(true)
    expect(content.style.opacity).toBe('')
  })

  it('keeps arriving words unseen until the hand-over shows them', async () => {
    const stage = new SharedStage()
    stage.attach(root)
    stage.enter(stage.begin({ host: 'sphinx', scene: 'q1' }), parts())
    const words = parts()
    stage.enter(stage.begin({ host: 'sphinx', scene: 'q2' }), words)

    const content = redraw()
    stage.rewrite(content)
    expect(content.contains(words.paper)).toBe(true)
    expect(content.style.opacity).toBe('0')

    await vi.runAllTimersAsync()
    expect(content.style.opacity).toBe('')
  })
})

describe('words moved to another place on the page', () => {
  let root: HTMLElement
  let finished: Element[]

  /** A browser starts a node's CSS animations over when the node is moved. */
  function animationsOf(this: Element): Animation[] {
    return [...this.querySelectorAll('[data-plays]')].map(
      (node) =>
        ({
          effect: {
            getComputedTiming: () => ({
              endTime: node.getAttribute('data-plays') === 'forever' ? Infinity : 700,
            }),
          },
          finish: () => finished.push(node),
        }) as unknown as Animation,
    )
  }

  beforeEach(() => {
    vi.useFakeTimers()
    finished = []
    HTMLElement.prototype.animate = vi.fn(
      () => ({ cancel: () => {} }) as unknown as Animation,
    ) as unknown as typeof HTMLElement.prototype.animate
    HTMLElement.prototype.getAnimations = animationsOf
    root = stageRoot()
  })

  afterEach(() => {
    root.remove()
    vi.useRealTimers()
    delete (HTMLElement.prototype as Partial<HTMLElement>).animate
    delete (HTMLElement.prototype as Partial<HTMLElement>).getAnimations
  })

  function playing(how: string): { words: Parts; node: Element } {
    const words = parts()
    const node = document.createElement('img')
    node.setAttribute('data-plays', how)
    words.paper.append(node)
    return { words, node }
  }

  it('do not play their reveal again as they fade off', () => {
    const stage = new SharedStage()
    stage.attach(root)
    const { words, node } = playing('once')
    stage.enter(stage.begin({ host: 'postie_pete', scene: 'q1' }), words)
    stage.enter(stage.begin({ host: 'sphinx', scene: 'q2' }), parts())
    expect(root.querySelector('.stage-ghost')!.contains(node)).toBe(true)
    expect(finished).toEqual([node])
  })

  it('do not play their reveal again on another theme’s sheet', () => {
    const stage = new SharedStage()
    stage.attach(root)
    const { words, node } = playing('once')
    stage.enter(stage.begin({ host: 'postie_pete', scene: 'q1' }), words)
    const content = document.createElement('div')
    content.className = 'content'
    root.querySelector('.content')!.replaceWith(content)
    stage.rewrite(content)
    expect(finished).toEqual([node])
  })

  it('leave an animation without an end alone, which cannot be finished', () => {
    const stage = new SharedStage()
    stage.attach(root)
    stage.enter(stage.begin({ host: 'postie_pete', scene: 'q1' }), playing('forever').words)
    stage.enter(stage.begin({ host: 'sphinx', scene: 'q2' }), parts())
    expect(finished).toEqual([])
  })
})

/** The room grows to its content before anything in it scrolls. jsdom lays nothing out, so the rules are checked. */

import { render } from '@testing-library/svelte'
import { createRawSnippet } from 'svelte'
import { describe, expect, it } from 'vitest'

import { roomFit } from '../lib/roomFit'
import RoomFrame from './RoomFrame.svelte'
import source from './RoomFrame.svelte?raw'

const children = createRawSnippet(() => ({ render: () => '<p>A question</p>' }))

function frame(height: number): HTMLElement {
  const fit = roomFit({ width: 1812, height }, 56)
  const { container } = render(RoomFrame, { fit, children })
  return container.querySelector<HTMLElement>('.frame')!
}

describe('RoomFrame', () => {
  it('grows from its own height to the window’s before it scrolls', () => {
    const { style } = frame(1179)
    expect(style.getPropertyValue('--room-height')).toBe('920px')
    expect(style.getPropertyValue('--room-most')).toBe('1123px')
    const play = /\.fitted \.play \{([^}]*)\}/.exec(source)?.[1]
    expect(play).toMatch(/min-height: var\(--room-height\);/)
    expect(play).toMatch(/max-height: var\(--room-most\);/)
    expect(play).not.toMatch(/^\s*height:/m)
  })

  it('keeps what fills the stage, such as the map, at the room’s own height', () => {
    expect(frame(1179).style.getPropertyValue('--stage-height')).toBe('862px')
    expect(frame(1440).style.getPropertyValue('--stage-height')).toBe('862px')
  })

  it('gives the last panel no margin to scroll to', () => {
    expect(source).toMatch(/\.under > \.panel:last-child\)[^{]*\{\s*margin-bottom: 0;/)
  })
})

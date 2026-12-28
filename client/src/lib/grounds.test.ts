import { describe, expect, it } from 'vitest'

import { type Ground, GROUNDS, stands } from './grounds'

const ground: Ground = { width: 100, height: 80, boxes: [[10, 20, 30, 10]] }

describe('stands', () => {
  it('finds what a box touches, and lets it by a pixel past', () => {
    expect(stands(ground, 25, 25, 4, 4)).toBe(true)
    expect(stands(ground, 42, 25, 4, 4)).toBe(false)
    expect(stands(ground, 41, 25, 4, 4)).toBe(true)
    expect(stands(ground, 25, 32, 4, 4)).toBe(false)
  })

  it('finds it again wherever the texture repeats, and across its seam', () => {
    expect(stands(ground, 325, 185, 4, 4)).toBe(true)
    expect(stands(ground, 342, 185, 4, 4)).toBe(false)
    expect(stands(ground, 98, 25, 30, 4)).toBe(true)
  })
})

describe('GROUNDS', () => {
  const files = import.meta.glob<string>('../assets/textures/*.svg', {
    query: '?raw',
    import: 'default',
    eager: true,
  })

  it.each(Object.keys(GROUNDS) as (keyof typeof GROUNDS)[])(
    'measures %s at the size its texture repeats',
    (name) => {
      const source = files[`../assets/textures/${name.replaceAll('_', '-')}.svg`]
      const size = /width="(\d+)" height="(\d+)"/.exec(source ?? '')
      expect(size?.slice(1).map(Number)).toEqual([GROUNDS[name].width, GROUNDS[name].height])
    },
  )
})

import { describe, expect, it } from 'vitest'

import { inOrder } from './inOrder'

describe('entries in the right order', () => {
  it.each([
    [
      [1, 2, 3, 4, 5, 6],
      [0, 1, 2, 3, 4, 5],
    ],
    [
      [2, 3, 4, 5, 6, 1],
      [0, 1, 2, 3, 4],
    ],
    [
      [6, 1, 2, 3, 4, 5],
      [1, 2, 3, 4, 5],
    ],
    [
      [3, 4, 5, 6, 1, 2],
      [0, 1, 2, 3],
    ],
    [
      [1, 3, 2, 2, 4],
      [0, 2, 3, 4],
    ],
  ])('%j has those at %j', (ranks, places) => {
    expect(inOrder(ranks)).toEqual(places)
  })

  it('takes the entry in its exact place where as many are in order either way', () => {
    expect(inOrder([1, 4, 3, 2, 5])).toEqual([0, 2, 4])
    expect(inOrder([3, 2, 1, 4, 5])).toEqual([1, 3, 4])
  })

  it('is none when no two are in order, or nothing was sent', () => {
    expect(inOrder([4, 3, 2, 1])).toEqual([])
    expect(inOrder([3, 2, 1, 1])).toEqual([])
    expect(inOrder([])).toEqual([])
  })
})

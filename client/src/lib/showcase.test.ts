import { describe, expect, it } from 'vitest'

import { MIXED, MIXED_FROM, answerChips } from './showcase'

describe('answerChips', () => {
  it('has nothing to say before the server has answered', () => {
    expect(answerChips(null)).toEqual([])
  })

  it('names each way of answering once, in a fixed order', () => {
    expect(answerChips(['multiple_choice', 'pick_from_list'])).toEqual([
      'Find it in a list',
      'Pick one',
    ])
    expect(answerChips(['map_pin'])).toEqual(['Pin it on the map'])
  })

  it('gives two types answered the same way one chip', () => {
    expect(
      answerChips(['multiple_choice', 'closest_number', 'number_slider', 'pick_all_that_apply']),
    ).toEqual(['Pick one', 'Pick all that fit', 'Guess a number'])
  })

  it(`says "${MIXED}" from ${MIXED_FROM} types on`, () => {
    const types = ['multiple_choice', 'free_text', 'closest_number', 'ordering', 'matching']
    expect(answerChips(types.slice(0, MIXED_FROM - 1))).not.toContain(MIXED)
    expect(answerChips(types)).toEqual([MIXED])
  })

  it('leaves out a type it has no words for', () => {
    expect(answerChips(['some_new_type', 'ordering'])).toEqual(['Put them in order'])
  })
})

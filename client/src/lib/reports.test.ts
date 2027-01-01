/** How the report queue names a question: the way players found it in the form. */

import { describe, expect, it } from 'vitest'

import { packAnswer, questionLine } from './reports'

describe('questionLine', () => {
  it('names a Who’s That NPC? question by its NPC, as the form lists it', () => {
    const question = {
      id: 'q_1',
      type: 'pick_from_list',
      mode: 'whos_that_npc',
      payload: {
        prompt: 'Who’s that NPC?',
        vocab: 'npcs',
        answer_id: 7241,
        subject: { name: 'Abyssal demon' },
      },
    }
    expect(questionLine(question)).toBe('Abyssal demon')
  })

  it('names a render by the NPC it pictures, its right option', () => {
    const question = {
      id: 'q_2',
      type: 'multiple_choice',
      mode: 'whos_that_npc',
      payload: {
        prompt: 'Who’s that NPC?',
        options: ['Dark kebbit', 'Spotted kebbit'],
        answer_index: 1,
        image: 'npc:5531',
      },
    }
    expect(questionLine(question)).toBe('Spotted kebbit')
  })

  it.each([
    ['riddles_of_the_sphinx', 'Who or what am I?'],
    ['pixel_hunt', 'Which item is this?'],
    ['random_event', 'What is this item?'],
  ])('names a %s list pick by its answer, as they all ask the same', (mode, prompt) => {
    const payload = { prompt, answer_id: 6, subject: { name: 'Bob (cat)' } }
    expect(questionLine({ id: 'q_3', type: 'pick_from_list', mode, payload })).toBe('Bob (cat)')
  })

  it('names a minimap by its place', () => {
    const payload = { prompt: 'Where is this?', targets: [{ name: 'Lumbridge Castle' }] }
    const question = { id: 'q_4', type: 'map_pin', mode: 'minimap_guesser', payload }
    expect(questionLine(question)).toBe('Lumbridge Castle')
  })

  it('keeps a verse, which tells its question apart', () => {
    const payload = { prompt: 'A cloak of flame.', answer_id: 6570, subject: { name: 'Fire cape' } }
    const question = { id: 'q_5', type: 'pick_from_list', mode: 'forgetful_bard', payload }
    expect(questionLine(question)).toBe('A cloak of flame.')
  })
})

describe('packAnswer', () => {
  it('gives a slider’s answer with its ends and scale, for the admin to check', () => {
    const question = {
      id: 'q_1',
      type: 'number_slider',
      mode: 'bestiary',
      payload: {
        prompt: 'Hitpoints?',
        answer: 2000,
        unit: 'hp',
        min: 100,
        max: 10000,
        scale: 'log',
      },
    }
    expect(packAnswer(question)).toBe('2000 hp (100 to 10000, log)')
  })
})

/** What stands around the answers besides their text: the "or" and an ordered answer's numbers. */

import { render, screen } from '@testing-library/svelte'
import { describe, expect, it } from 'vitest'

import type { OpenQuestion } from '../../lib/protocol'
import Question from './Question.svelte'

function question(type: string, mode: string, view: Record<string, unknown>): OpenQuestion {
  return {
    question_id: 'q1',
    index: 0,
    total: 5,
    type,
    mode,
    segment: { mode, index: 0, total: 1, start: 0, count: 5 },
    view,
    random_event: null,
    opened_at: new Date().toISOString(),
    answerable_at: new Date().toISOString(),
    ends_at: new Date(Date.now() + 20_000).toISOString(),
    you_can_answer: true,
    picture: null,
    answered: 0,
    of: 0,
    waiting: [],
    item_used: false,
    removed: [],
  }
}

describe('More or Less', () => {
  const VIEW = {
    metric: 'ge_price',
    direction: 'more',
    options: [{ subject: { name: 'Abyssal whip' } }, { subject: { name: 'Dragon bones' } }],
    as_of: '2026-09-01',
  }

  it('puts "or" between the two items, unread', () => {
    render(Question, {
      question: question('more_less', 'more_less', VIEW),
      yourValue: null,
      onAnswer: () => {},
    })
    const or = document.querySelector('.choices .or')!
    expect(or.getAttribute('aria-hidden')).toBe('true')
    const [first, second] = screen.getAllByRole('button')
    expect(first!.compareDocumentPosition(or) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(or.compareDocumentPosition(second!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('ScapeRune', () => {
  const VIEW = {
    prompt: 'Rush\nBurst\nBlitz\nBarrage',
    options: ['First question?', 'Second question?', 'Third question?', 'Fourth question?'],
  }

  it('numbers an ordered answer, one entry a line, and leaves a single answer plain', () => {
    render(Question, {
      question: question('multiple_choice', 'scaperune', VIEW),
      yourValue: null,
      onAnswer: () => {},
    })
    const entries = [...document.querySelectorAll('ol.board li')].map((li) => li.textContent)
    expect(entries).toEqual(['Rush', 'Burst', 'Blitz', 'Barrage'])
    render(Question, {
      question: question('multiple_choice', 'scaperune', { ...VIEW, prompt: 'Zaff' }),
      yourValue: null,
      onAnswer: () => {},
    })
    expect(document.querySelector('p.board')?.textContent).toBe('Zaff')
  })
})

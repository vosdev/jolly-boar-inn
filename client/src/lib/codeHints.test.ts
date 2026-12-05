import { describe, expect, it } from 'vitest'

import WORDS from '../../../data/room-words.json'
import {
  HINT_EMPTY_MS,
  HINT_MAX_LETTERS,
  HINT_MS,
  HINT_TYPE_MS,
  HINT_UNTYPE_MS,
  HINT_WORDS,
  hintHold,
  nextHint,
  nextHintFrame,
  wholeHint,
} from './codeHints'

describe('HINT_WORDS', () => {
  it('are room words, every one short enough to fit the field', () => {
    expect(HINT_WORDS.length).toBeGreaterThan(100)
    for (const word of HINT_WORDS) {
      expect(WORDS).toContain(word)
      expect(word.length).toBeLessThanOrEqual(HINT_MAX_LETTERS)
    }
    expect(HINT_WORDS).not.toContain('ThermonuclearSmokeDevil')
  })
})

describe('nextHint', () => {
  it('never shows the same word twice running', () => {
    const first = HINT_WORDS[0]!
    expect(nextHint(first, () => 0)).not.toBe(first)
  })

  it('picks across the whole list', () => {
    expect(nextHint(null, () => 0)).toBe(HINT_WORDS[0])
    expect(nextHint(null, () => 0.9999)).toBe(HINT_WORDS.at(-1))
  })
})

describe('nextHintFrame', () => {
  it('takes the word back a letter at a time, then types another in', () => {
    const shown: string[] = []
    let frame = wholeHint('Rune')
    for (let i = 0; i < 6; i++) {
      frame = nextHintFrame(frame, () => 0)
      shown.push(frame.word.slice(0, frame.shown))
    }
    const next = frame.word
    expect(next).not.toBe('Rune')
    expect(shown).toEqual(['Run', 'Ru', 'R', '', next.slice(0, 1), next.slice(0, 2)])
  })

  it('holds a whole word long, the empty field a beat, and each letter briefly', () => {
    const whole = wholeHint('Rune')
    expect(hintHold(whole)).toBe(HINT_MS)
    expect(hintHold({ word: 'Rune', shown: 2, untyping: true })).toBe(HINT_UNTYPE_MS)
    expect(hintHold({ word: 'Rune', shown: 0, untyping: true })).toBe(HINT_EMPTY_MS)
    expect(hintHold({ word: 'Rune', shown: 2, untyping: false })).toBe(HINT_TYPE_MS)
  })
})

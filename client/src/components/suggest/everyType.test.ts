/**
 * Every shape of question a round plays can be written on its card: each pack question opened
 * in the editor of its round and saved comes back as it was, less what a suggestion never has.
 */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as api from '../../lib/api'
import { suggestRulesOf } from '../../lib/modeRules'
import type { PackQuestion } from '../../lib/reports'
import {
  CHOICES,
  type QuestionContent,
  type SuggestedType,
  type SuggestionBody,
} from '../../lib/suggestions'
import SuggestionEditor from './SuggestionEditor.svelte'

vi.mock('../../lib/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/api')>()
  return { ...real, getVocab: vi.fn(), findSimilar: vi.fn(), tryQuestion: vi.fn() }
})

const WIKI = 'https://oldschool.runescape.wiki/w/Barrows'

const files = import.meta.glob<{ questions: PackQuestion[] }>(
  ['../../../../data/packs/**/*.json', '!**/sample.json', '!**/certer.json'],
  { eager: true, import: 'default' },
)
const packed = Object.entries(files).flatMap(([path, file]) => {
  const npc = /random_events\/(\w+)\.json$/.exec(path)?.[1]
  return file.questions.map((question) =>
    npc === undefined ? question : { ...question, random_event: npc },
  )
})

/** A pack question as a player would have sent it, before the import script filled it in. */
function suggested(question: PackQuestion): QuestionContent {
  const { type, mode, random_event, wiki, source_url, difficulty } = question
  const { image: _image, vocab: _vocab, answer_id: _id, view: _view, ...kept } = question.payload
  const payload = { ...kept }
  const named = suggestRulesOf(mode)?.named != null && type === 'pick_from_list'
  if (named) payload.subject = { name: (payload.subject as { name: string }).name }
  if (type === 'matching') {
    const fields = payload.fields as { icon?: string }[]
    payload.fields = fields.map((field, index) =>
      field.icon === undefined ? field : { ...field, icon: `Item ${index + 1}` },
    )
  }
  return {
    type: type as SuggestedType,
    mode,
    payload,
    ...(wiki === undefined && source_url !== undefined ? {} : { wiki: wiki ?? WIKI }),
    ...(source_url === undefined ? {} : { source_url }),
    ...(difficulty === undefined ? {} : { difficulty }),
    ...(random_event === undefined ? {} : { random_event }),
  }
}

/** The names of a payload's fields, those of its entries included: two alike use one form alike. */
function fieldsOf(payload: Record<string, unknown>): string {
  const inside = Object.entries(payload).flatMap(([key, value]) => {
    const entries = Array.isArray(value) ? value.filter((entry) => typeof entry === 'object') : []
    return [key, ...entries.flatMap((entry) => Object.keys(entry).map((of) => `${key}.${of}`))]
  })
  return [...new Set(inside)].sort().join(' ')
}

// One question per round, type and set of fields: hundreds more of the same prove nothing.
const shapes = new Map<string, Map<string, PackQuestion>>()
for (const question of packed) {
  if (suggestRulesOf(question.mode) === undefined) continue
  const key = `${question.mode} ${question.type}`
  const found = shapes.get(key) ?? new Map<string, PackQuestion>()
  shapes.set(key, found.set(fieldsOf(question.payload), question))
}

beforeEach(() => {
  vi.mocked(api.getVocab).mockResolvedValue({ vocab: 'items', version: 'v', entries: [] })
  vi.mocked(api.findSimilar).mockResolvedValue([])
  vi.mocked(api.tryQuestion).mockRejectedValue(new api.ApiFailure(0, 'unreachable', 'offline'))
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('every question shape in the packs', () => {
  it.each([...shapes])('%s is written on its card and sent back whole', async (_key, questions) => {
    for (const question of questions.values()) {
      const content = suggested(question)
      const choice = CHOICES.find((option) => option.id === question.mode)!
      expect(choice.types).toContain(question.type)
      const onsave = vi.fn<(body: SuggestionBody) => void>()
      const initial = {
        kind: 'question' as const,
        content,
        credit: 'AFKFisher',
        credit_shown: true,
      }
      render(SuggestionEditor, { choice, initial, saveLabel: 'Send', onsave, oncancel: () => {} })
      await fireEvent.click(screen.getByRole('button', { name: 'Send' }))
      await waitFor(() => expect(onsave, JSON.stringify(content)).toHaveBeenCalled())
      expect(onsave.mock.calls[0]![0]).toEqual(initial)
      cleanup()
    }
  })
})

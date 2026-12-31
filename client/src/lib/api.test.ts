/**
 * What each call puts on the wire. The screens' tests mock this module, so a wrong path,
 * method or field name shows here or nowhere before the server refuses it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as api from './api'

const SESSION = 'a'.repeat(32)
const SETTINGS = { modes: [{ mode: 'more_less', questions: 3 }] } as unknown as api.NewRoomSettings
const CONTENT = { type: 'free_text', payload: { prompt: 'p', accepted: ['a'] } } as never
const ARRIVAL = { theme: 'jolly', via: 'link' } as never

type Request = [act: () => Promise<unknown>, line: string, body?: unknown]

/** By function: the call, its method and path, and its JSON body when it has one. */
const REQUESTS: Record<string, Request> = {
  setRoomQuestions: [
    () => api.setRoomQuestions('OAK', SESSION, []),
    'POST /api/rooms/OAK/questions',
    { session: SESSION, custom_questions: [] },
  ],
  getModes: [() => api.getModes(), 'GET /api/modes'],
  getVocab: [() => api.getVocab('a/b'), 'GET /api/vocab/a%2Fb'],
  getCredits: [() => api.getCredits(), 'GET /api/credits'],
  getConfig: [() => api.getConfig(), 'GET /api/config'],
  getQuestionCounts: [() => api.getQuestionCounts(), 'GET /api/question-counts'],
  getPlays: [() => api.getPlays(), 'GET /api/plays'],
  createRoom: [
    () =>
      api.createRoom(
        'Zezima',
        SETTINGS,
        'pet',
        true,
        'code',
        [],
        { theme: 'jolly' } as never,
        'OAK',
      ),
    'POST /api/rooms',
    {
      display_name: 'Zezima',
      code: 'OAK',
      avatar: 'pet',
      returning: true,
      invite_only: false,
      public: false,
      settings: SETTINGS,
      custom_questions: [],
      theme: 'jolly',
    },
  ],
  joinRoom: [
    () => api.joinRoom('OAK', 'Zezima', 'pet', true, 'invite', ARRIVAL),
    'POST /api/rooms/OAK/join',
    {
      display_name: 'Zezima',
      avatar: 'pet',
      returning: true,
      key: 'invite',
      theme: 'jolly',
      via: 'link',
    },
  ],
  getDaily: [() => api.getDaily(), 'GET /api/daily'],
  startDaily: [
    () => api.startDaily(SESSION, 'Zezima', 'pet'),
    'POST /api/daily',
    { token: SESSION, display_name: 'Zezima', avatar: 'pet' },
  ],
  getDailyResult: [
    () => api.getDailyResult(SESSION, '2026-12-26'),
    'POST /api/daily/result',
    { token: SESSION, day: '2026-12-26' },
  ],
  askToJoin: [
    () => api.askToJoin('OAK', 'Zezima', 'pet', false, ARRIVAL),
    'POST /api/rooms/OAK/requests',
    { display_name: 'Zezima', avatar: 'pet', returning: false, theme: 'jolly', via: 'link' },
  ],
  pollRequest: [
    () => api.pollRequest('OAK', SESSION),
    'POST /api/rooms/OAK/requests/poll',
    { ticket: SESSION },
  ],
  cancelRequest: [
    () => api.cancelRequest('OAK', SESSION),
    'POST /api/rooms/OAK/requests/cancel',
    { ticket: SESSION },
  ],
  getFreeCode: [() => api.getFreeCode(), 'GET /api/rooms/free-code'],
  getPublicRooms: [() => api.getPublicRooms(), 'GET /api/rooms/public'],
  getRoom: [() => api.getRoom('OAK'), 'GET /api/rooms/OAK'],
  deleteRoom: [() => api.deleteRoom('OAK', SESSION), 'DELETE /api/rooms/OAK', { session: SESSION }],
  getSuggestionAllowance: [() => api.getSuggestionAllowance(), 'GET /api/suggestions/allowance'],
  sendSuggestion: [
    () => api.sendSuggestion({ kind: 'question', content: CONTENT } as never),
    'POST /api/suggestions',
    { kind: 'question', content: CONTENT },
  ],
  findSimilar: [
    () => api.findSimilar(CONTENT),
    'POST /api/suggestions/similar',
    { content: CONTENT },
  ],
  tryQuestion: [
    () => api.tryQuestion(CONTENT, 'a'),
    'POST /api/suggestions/try',
    { content: CONTENT, value: 'a' },
  ],
  getReportAllowance: [() => api.getReportAllowance(), 'GET /api/reports/allowance'],
  getReportModes: [() => api.getReportModes(), 'GET /api/questions/modes'],
  getReportChoices: [() => api.getReportChoices('a&b'), 'GET /api/questions?mode=a%26b'],
  getEveryChoice: [() => api.getEveryChoice(), 'GET /api/questions/all'],
  sendReport: [
    () => api.sendReport({ mode: 'general', text: 'x' } as never),
    'POST /api/reports',
    { mode: 'general', text: 'x' },
  ],
}

const fetched = vi.fn(async (_path: string, _init?: RequestInit) => new Response('{}'))

beforeEach(() => {
  localStorage.clear()
  fetched.mockClear()
  vi.stubGlobal('fetch', fetched)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('each request', () => {
  it.each(Object.entries(REQUESTS))('%s', async (_name, [act, line, body]) => {
    await act()
    expect(fetched).toHaveBeenCalledTimes(1)
    const [path, init] = fetched.mock.calls[0]!
    expect(`${init?.method ?? 'GET'} ${path}`).toBe(line)
    expect(init?.body === undefined ? undefined : JSON.parse(init.body as string)).toEqual(body)
    expect(init?.headers).toEqual(body === undefined ? {} : { 'content-type': 'application/json' })
  })

  it('is in the list above', () => {
    const others = ['ApiFailure', 'dailyOpensAt']
    const calls = Object.entries(api).filter(([, value]) => typeof value === 'function')
    expect(
      calls
        .map(([name]) => name)
        .filter((name) => !others.includes(name))
        .sort(),
    ).toEqual(Object.keys(REQUESTS).sort())
  })
})

it.each([
  ['code', false, false],
  ['link', true, false],
  ['public', false, true],
] as const)('creates a room open by %s', async (access, inviteOnly, isPublic) => {
  await api.createRoom('Zezima', SETTINGS, undefined, false, access)
  const body = JSON.parse(fetched.mock.calls[0]![1]!.body as string) as Record<string, unknown>
  expect([body.invite_only, body.public]).toEqual([inviteOnly, isPublic])
})

it('withdraws a join request even as the page goes', async () => {
  await api.cancelRequest('OAK', SESSION)
  expect(fetched.mock.calls[0]![1]!.keepalive).toBe(true)
})

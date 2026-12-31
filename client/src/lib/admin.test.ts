/** The admin token: taken from the fragment once, kept out of the address bar and URLs. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as admin from './admin'
import {
  ADMIN_TABS,
  adminPath,
  adminTabOf,
  forgetAdminToken,
  getLive,
  hasAdminToken,
  keepAdminToken,
  pendingAdminToken,
  refreshLabel,
  refuseAdminToken,
  takeAdminToken,
  timeUntil,
} from './admin'
import { findSimilar, getSuggestionAllowance, sendSuggestion, tryQuestion } from './api'

const TOKEN = '0123456789abcdef0123456789abcdef'

beforeEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/admin')
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('takeAdminToken', () => {
  it('takes the token from the fragment, out of the address bar, and stores it once kept', () => {
    history.replaceState(null, '', `/admin#token=${TOKEN}`)
    expect(takeAdminToken()).toBe(TOKEN)
    expect(localStorage.getItem('jbi:admin')).toBeNull()
    expect(pendingAdminToken()).toBe(TOKEN)
    keepAdminToken(TOKEN)
    expect(localStorage.getItem('jbi:admin')).toBe(TOKEN)
    expect(pendingAdminToken()).toBeNull()
    expect(location.href).not.toContain(TOKEN)
    expect(location.hash).toBe('')
    expect(location.pathname).toBe('/admin')
  })

  it('uses the stored token on a later visit', () => {
    localStorage.setItem('jbi:admin', TOKEN)
    expect(takeAdminToken()).toBe(TOKEN)
  })

  it('clears any other fragment and has no token without one', () => {
    history.replaceState(null, '', '/admin#nothing')
    expect(takeAdminToken()).toBeNull()
    expect(location.hash).toBe('')
  })

  it('falls back to the stored token when a link’s token is refused', () => {
    localStorage.setItem('jbi:admin', TOKEN)
    history.replaceState(null, '', '/admin#token=bad')
    expect(takeAdminToken()).toBe('bad')
    expect(refuseAdminToken('bad')).toBe(TOKEN)
    expect(localStorage.getItem('jbi:admin')).toBe(TOKEN)
    expect(pendingAdminToken()).toBeNull()
  })

  it('drops a refused stored token, with nothing to fall back to', () => {
    localStorage.setItem('jbi:admin', TOKEN)
    expect(takeAdminToken()).toBe(TOKEN)
    expect(refuseAdminToken(TOKEN)).toBeNull()
    expect(hasAdminToken()).toBe(false)
  })

  it('forgets the token', () => {
    localStorage.setItem('jbi:admin', TOKEN)
    expect(hasAdminToken()).toBe(true)
    forgetAdminToken()
    expect(hasAdminToken()).toBe(false)
    expect(takeAdminToken()).toBeNull()
  })
})

type Request = [act: () => Promise<unknown>, line: string, body?: unknown]

/** By function: the call, its method and path, and its JSON body when it has one. */
const REQUESTS: Record<string, Request> = {
  getLive: [() => admin.getLive(TOKEN), 'GET /api/admin/rooms'],
  getCounts: [() => admin.getCounts(TOKEN), 'GET /api/admin/stats'],
  getQueue: [() => admin.getQueue(TOKEN, 'pending'), 'GET /api/admin/suggestions?status=pending'],
  editSuggestion: [
    () => admin.editSuggestion(TOKEN, 'a/b', { credit: 'Zezima' } as never),
    'PUT /api/admin/suggestions/a%2Fb',
    { credit: 'Zezima' },
  ],
  setSuggestionStatus: [
    () => admin.setSuggestionStatus(TOKEN, 'a/b', 'approved'),
    'POST /api/admin/suggestions/a%2Fb/status',
    { status: 'approved' },
  ],
  getSuggestionPicture: [
    () => admin.getSuggestionPicture(TOKEN, 'a/b'),
    'GET /api/admin/suggestions/a%2Fb/picture',
  ],
  getWholeScreenshot: [
    () => admin.getWholeScreenshot(TOKEN, 'a/b'),
    'GET /api/admin/suggestions/a%2Fb/picture/whole',
  ],
  exportSuggestions: [
    () => admin.exportSuggestions(TOKEN, 'approved'),
    'POST /api/admin/suggestions/export',
    { status: 'approved' },
  ],
  markImported: [() => admin.markImported(TOKEN), 'POST /api/admin/suggestions/imported', {}],
  getReports: [() => admin.getReports(TOKEN, 'open'), 'GET /api/admin/reports?status=open'],
  setReportStatus: [
    () => admin.setReportStatus(TOKEN, 'a/b', 'open'),
    'POST /api/admin/reports/a%2Fb/status',
    { status: 'open' },
  ],
  getPackQuestions: [
    () => admin.getPackQuestions(TOKEN, 'a&b'),
    'GET /api/admin/questions?mode=a%26b',
  ],
  getScreenshots: [() => admin.getScreenshots(TOKEN), 'GET /api/admin/questions/pictures'],
  getQuestionStats: [() => admin.getQuestionStats(TOKEN), 'GET /api/admin/questions/stats'],
  getEditModes: [() => admin.getEditModes(TOKEN), 'GET /api/admin/questions/modes'],
  editPackQuestion: [
    () => admin.editPackQuestion(TOKEN, 'a/b', { payload: {} } as never),
    'PUT /api/admin/questions/a%2Fb',
    { payload: {} },
  ],
  deletePackQuestion: [
    () => admin.deletePackQuestion(TOKEN, 'a/b'),
    'DELETE /api/admin/questions/a%2Fb',
    {},
  ],
  getQuestionChanges: [() => admin.getQuestionChanges(TOKEN), 'GET /api/admin/question-changes'],
  discardQuestionChange: [
    () => admin.discardQuestionChange(TOKEN, 'a/b'),
    'DELETE /api/admin/question-changes/a%2Fb',
    {},
  ],
  exportQuestionChanges: [
    () => admin.exportQuestionChanges(TOKEN),
    'POST /api/admin/question-changes/export',
    {},
  ],
  markQuestionChangesApplied: [
    () => admin.markQuestionChangesApplied(TOKEN),
    'POST /api/admin/question-changes/applied',
    {},
  ],
  getRosterItems: [() => admin.getRosterItems(TOKEN), 'GET /api/admin/roster'],
  renameRosterItem: [
    () => admin.renameRosterItem(TOKEN, 4151, 'Whip'),
    'PUT /api/admin/roster/4151',
    { name: 'Whip' },
  ],
  removeRosterItem: [
    () => admin.removeRosterItem(TOKEN, 4151),
    'DELETE /api/admin/roster/4151',
    {},
  ],
  getRosterChanges: [() => admin.getRosterChanges(TOKEN), 'GET /api/admin/roster-changes'],
  discardRosterChange: [
    () => admin.discardRosterChange(TOKEN, 4151),
    'DELETE /api/admin/roster-changes/4151',
    {},
  ],
  exportRosterChanges: [
    () => admin.exportRosterChanges(TOKEN),
    'POST /api/admin/roster-changes/export',
    {},
  ],
  markRosterChangesApplied: [
    () => admin.markRosterChangesApplied(TOKEN),
    'POST /api/admin/roster-changes/applied',
    {},
  ],
}

describe('the admin requests', () => {
  // Admin's own tests mock this module, so a wrong path or method shows only here.
  it.each(Object.entries(REQUESTS))(
    '%s, with the token as a bearer header and never in the URL',
    async (_name, [act, line, body]) => {
      const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{}'))
      vi.stubGlobal('fetch', fetch)
      vi.stubGlobal('URL', { createObjectURL: () => 'blob:x' })
      await act()
      expect(fetch).toHaveBeenCalledTimes(1)
      const [url, init] = fetch.mock.calls[0]!
      expect(`${init?.method ?? 'GET'} ${url}`).toBe(line)
      expect(init?.body === undefined ? undefined : JSON.parse(init.body as string)).toEqual(body)
      expect(init?.headers).toEqual({
        authorization: `Bearer ${TOKEN}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      })
    },
  )

  it('are all in the list above', () => {
    const verbs = /^(get|set|edit|delete|discard|export|mark|rename|remove)[A-Z]/
    expect(
      Object.keys(admin)
        .filter((name) => verbs.test(name))
        .sort(),
    ).toEqual(Object.keys(REQUESTS).sort())
  })

  it('fail with the status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 401 })),
    )
    await expect(getLive(TOKEN)).rejects.toMatchObject({ status: 401 })
  })
})

describe('timeUntil', () => {
  const now = Date.parse('2026-10-01T12:00:00Z')
  it.each([
    ['2026-10-01T11:00:00Z', 'now'],
    ['2026-10-01T12:41:30Z', '41 min'],
    ['2026-10-01T15:05:00Z', '3 h 5 min'],
    ['2026-10-04T11:00:00Z', '2 d 23 h'],
  ])('%s is %s away', (iso, label) => {
    expect(timeUntil(iso, now)).toBe(label)
  })
})

describe('refreshLabel', () => {
  const now = Date.parse('2026-10-01T12:00:00Z')
  it.each([
    [null, 'Refresh'],
    [now, 'Refresh · 0s ago'],
    [now - 7_900, 'Refresh · 7s ago'],
    [now + 500, 'Refresh · 0s ago'],
  ])('fetched at %s reads %s', (updatedAt, label) => {
    expect(refreshLabel(updatedAt, now)).toBe(label)
  })
})

describe('the tabs', () => {
  it('reads each tab from its path, the overview from /admin alone', () => {
    expect(adminTabOf('/admin')).toBe('overview')
    expect(adminTabOf('/admin/questions')).toBe('questions')
    expect(adminTabOf('/admin/roster')).toBe('roster')
    expect(adminTabOf('/admin/overview')).toBeNull()
    expect(adminTabOf('/admin/rooms')).toBeNull()
    expect(adminTabOf('/admin/questions/x')).toBeNull()
  })

  it('writes the path each tab is read from', () => {
    for (const tab of ADMIN_TABS) expect(adminTabOf(adminPath(tab))).toBe(tab)
  })
})

describe('suggestion calls', () => {
  it('carry the operator bearer only when this browser holds one', async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response('{"left":10,"retry_at":null}'),
    )
    vi.stubGlobal('fetch', fetchMock)
    await getSuggestionAllowance()
    expect(fetchMock.mock.calls[0]).toEqual(['/api/suggestions/allowance', { headers: {} }])
    localStorage.setItem('jbi:admin', TOKEN)
    await getSuggestionAllowance()
    const content = { type: 'free_text', payload: { prompt: 'p', accepted: ['a'] } } as never
    await findSimilar(content)
    await sendSuggestion({ kind: 'question', content } as never)
    await tryQuestion(content)
    expect(fetchMock).toHaveBeenCalledTimes(5)
    for (const call of fetchMock.mock.calls.slice(1)) {
      expect(call[1]?.headers).toMatchObject({ authorization: `Bearer ${TOKEN}` })
    }
  })
})

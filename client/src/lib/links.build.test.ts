/** The build label says which commit runs, whatever zone the reader is in. */

import { expect, it } from 'vitest'

import { buildLabel } from './links'

it('names the version, the UTC day of the commit and its hash', () => {
  const timestamp = Date.UTC(2026, 11, 24, 23, 59) / 1000
  expect(buildLabel('1.1.0', { commit: 'a1b2c3d', timestamp })).toBe(
    'v1.1.0 · build 24 Dec 2026 (a1b2c3d)',
  )
})

it('names the version alone without a build', () => {
  expect(buildLabel('1.1.0', null)).toBe('v1.1.0')
})

/** `git blame` skips the commits that only reformatted. */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(join(import.meta.dirname, '..', path), 'utf8')

describe('git blame', () => {
  it('skips the commits in .git-blame-ignore-revs once make setup has run', () => {
    expect(read('Makefile')).toContain('git config blame.ignoreRevsFile .git-blame-ignore-revs')
    const revs = read('.git-blame-ignore-revs')
      .split('\n')
      .filter((line) => line && !line.startsWith('#'))
    expect(revs.length).toBeGreaterThan(0)
    for (const rev of revs) expect(rev).toMatch(/^[0-9a-f]{40}$/)
  })
})

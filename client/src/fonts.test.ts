/** The clue scroll's pixel font ships in the repo. */

import { describe, expect, it } from 'vitest'

import fontUrl from './assets/fonts/RuneScape-Quill-8.ttf?url'

describe('RuneScape font', () => {
  it('is committed next to the stylesheet', () => {
    expect(fontUrl).toContain('RuneScape-Quill-8')
  })
})

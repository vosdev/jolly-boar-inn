/** The changelog: parsed from `/CHANGELOG.md`, newest first, starting with this build. */

import { describe, expect, it } from 'vitest'

import {
  CHANGELOG,
  groupByMinor,
  isPatch,
  isSemver,
  parseChangelog,
  parseChangelogDate,
  parseInline,
  type ChangelogEntry,
} from './changelog'

/** `1.0.2` as numbers, for comparing versions the way semver does. */
function parts(version: string): number[] {
  return version.split('.').map(Number)
}

function newer(a: string, b: string): boolean {
  const [x, y] = [parts(a), parts(b)]
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! > y[i]!
  return false
}

describe('CHANGELOG', () => {
  it('has an entry for this build, first', () => {
    expect(CHANGELOG[0]!.version).toBe(__APP_VERSION__)
  })

  it('lists semver versions strictly newest first before any trailing milestones', () => {
    let seenMilestone = false
    let prevVersion: string | null = null
    for (const entry of CHANGELOG) {
      if (!isSemver(entry.version)) {
        seenMilestone = true
        continue
      }
      expect(seenMilestone, entry.version).toBe(false)
      if (prevVersion !== null) {
        expect(newer(prevVersion, entry.version), entry.version).toBe(true)
      }
      prevVersion = entry.version
    }
  })

  it('gives every semver entry a real date, never later than the one above', () => {
    let prevDate: string | null = null
    for (const entry of CHANGELOG) {
      if (!isSemver(entry.version)) continue
      const iso = parseChangelogDate(entry.date)
      expect(iso, `${entry.version}: ${entry.date}`).not.toBeNull()
      if (prevDate !== null) expect(iso! <= prevDate, entry.version).toBe(true)
      prevDate = iso
    }
  })

  it('gives every entry a non-empty date and body', () => {
    for (const entry of CHANGELOG) {
      expect(entry.date.trim(), entry.version).not.toBe('')
      expect(entry.blocks.length, entry.version).toBeGreaterThan(0)
    }
  })
})

describe('parseInline', () => {
  it('parses bold, italic and code spans alongside plain text', () => {
    expect(parseInline('Use **bold**, *italic* and `k`/`m` shorthand.')).toEqual([
      { kind: 'text', text: 'Use ' },
      { kind: 'strong', text: 'bold' },
      { kind: 'text', text: ', ' },
      { kind: 'em', text: 'italic' },
      { kind: 'text', text: ' and ' },
      { kind: 'code', text: 'k' },
      { kind: 'text', text: '/' },
      { kind: 'code', text: 'm' },
      { kind: 'text', text: ' shorthand.' },
    ])
  })
})

describe('parseChangelog', () => {
  it('parses headings, paragraphs, subheadings, lists and milestones', () => {
    const entries = parseChangelog(`# Changelog

## 1.0.0 - 17 Dec 2026

Welcome to the inn.

### Ways to play

- **Free for all** — Up to 50 players.
- **Teams** — Up to 6 gods.

## The initial idea - Summer of 2026

A party trivia game for OSRS players.
`)
    expect(entries).toHaveLength(2)
    expect(entries[0]).toEqual({
      version: '1.0.0',
      date: '17 Dec 2026',
      blocks: [
        { kind: 'paragraph', spans: [{ kind: 'text', text: 'Welcome to the inn.' }] },
        { kind: 'heading', text: 'Ways to play' },
        {
          kind: 'list',
          items: [
            [
              { kind: 'strong', text: 'Free for all' },
              { kind: 'text', text: ' — Up to 50 players.' },
            ],
            [
              { kind: 'strong', text: 'Teams' },
              { kind: 'text', text: ' — Up to 6 gods.' },
            ],
          ],
        },
      ],
    })
    expect(entries[1]).toEqual({
      version: 'The initial idea',
      date: 'Summer of 2026',
      blocks: [
        {
          kind: 'paragraph',
          spans: [{ kind: 'text', text: 'A party trivia game for OSRS players.' }],
        },
      ],
    })
  })
})

describe('groupByMinor', () => {
  const entry = (version: string): ChangelogEntry => ({
    version,
    date: '1 Oct 2026',
    blocks: [{ kind: 'paragraph', spans: [{ kind: 'text', text: version }] }],
  })

  it('nests patches under their minor, both newest first', () => {
    const groups = groupByMinor([
      entry('1.1.0'),
      entry('1.0.2'),
      entry('1.0.1'),
      entry('1.0.0'),
      entry('0.1.0'),
      entry('The initial idea'),
    ])
    expect(groups.map((group) => group.key)).toEqual(['1.1', '1.0', '0.1', 'The initial idea'])
    expect(groups[1]!.minor!.version).toBe('1.0.0')
    expect(groups[1]!.patches.map((patch) => patch.version)).toEqual(['1.0.2', '1.0.1'])
    expect(groups[0]!.patches).toEqual([])
    expect(groups[3]!.minor!.version).toBe('The initial idea')
    expect(isPatch('The initial idea')).toBe(false)
  })

  it('keeps patches whose minor never reached main, under a group of their own', () => {
    const groups = groupByMinor([entry('1.2.2'), entry('1.2.1'), entry('1.1.0')])
    expect(groups[0]).toEqual({
      key: '1.2',
      minor: null,
      patches: [entry('1.2.2'), entry('1.2.1')],
    })
  })
})

/**
 * What's new, parsed from `/CHANGELOG.md`, newest first.
 *
 * Semver entries (`1.0.0`, `1.0.1`) group by minor in the footer's sheet, with patches
 * nested above their minor. Milestone entries (`The initial idea`) stand on their own.
 */

import rawChangelog from 'virtual:changelog'

/** An inline span inside a paragraph or list item. */
export type InlineSpan =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; text: string }
  | { kind: 'em'; text: string }
  | { kind: 'code'; text: string }

/** A block inside a changelog entry's body. */
export type ChangelogBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; spans: InlineSpan[] }
  | { kind: 'list'; items: InlineSpan[][] }

export interface ChangelogEntry {
  /** Semver (`1.0.0`) or a milestone heading (`The initial idea`). */
  version: string
  /** Human-readable date as written in `CHANGELOG.md` (`17 Dec 2026`, `Summer of 2026`). */
  date: string
  /** Structured body parsed from markdown. */
  blocks: ChangelogBlock[]
}

export interface ChangelogGroup {
  /** `1.0` for 1.0.0 and its patches, or the milestone heading itself. */
  key: string
  /** The minor or milestone entry; null when only its patches are listed. */
  minor: ChangelogEntry | null
  patches: ChangelogEntry[]
}

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const ENTRY_HEADING = /^##\s+(.+?)\s+[-–—]\s+(.+?)\s*$/
const SUBHEADING = /^###\s+(.+?)\s*$/
const LIST_ITEM = /^[-*]\s+(.+)$/
const INLINE_TOKEN = /\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`/g

const MONTHS: Readonly<Record<string, number>> = {
  Jan: 1,
  Feb: 2,
  Mar: 3,
  Apr: 4,
  May: 5,
  Jun: 6,
  Jul: 7,
  Aug: 8,
  Sep: 9,
  Oct: 10,
  Nov: 11,
  Dec: 12,
}

/** True when `version` is plain `major.minor.patch`. */
export function isSemver(version: string): boolean {
  return SEMVER.test(version)
}

/** True for a patch release, `1.0.1`; false for a minor (`1.0.0`) or milestone. */
export function isPatch(version: string): boolean {
  return isSemver(version) && !version.endsWith('.0')
}

/** Parse a `D Mon YYYY` or `YYYY-MM-DD` date into ISO `YYYY-MM-DD`, or null for fuzzy dates. */
export function parseChangelogDate(date: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (iso !== null) {
    const parsed = new Date(`${date}T00:00:00Z`)
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
      ? date
      : null
  }
  const human = /^(\d{1,2})\s+([A-Z][a-z]{2})\s+(\d{4})$/.exec(date)
  if (human === null) return null
  const day = Number(human[1])
  const month = MONTHS[human[2]!]
  const year = Number(human[3])
  if (month === undefined) return null
  const formatted = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  const parsed = new Date(`${formatted}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === formatted
    ? formatted
    : null
}

/** Split inline `**bold**`, `*italic*` and `` `code` `` into typed spans. */
export function parseInline(text: string): InlineSpan[] {
  const spans: InlineSpan[] = []
  let last = 0
  for (const match of text.matchAll(INLINE_TOKEN)) {
    const index = match.index ?? 0
    if (index > last) spans.push({ kind: 'text', text: text.slice(last, index) })
    if (match[1] !== undefined) spans.push({ kind: 'strong', text: match[1] })
    else if (match[2] !== undefined) spans.push({ kind: 'em', text: match[2] })
    else if (match[3] !== undefined) spans.push({ kind: 'code', text: match[3] })
    last = index + match[0].length
  }
  if (last < text.length) spans.push({ kind: 'text', text: text.slice(last) })
  return spans
}

/** Parse a markdown changelog into structured entries, newest first. */
export function parseChangelog(markdown: string): ChangelogEntry[] {
  const entries: ChangelogEntry[] = []
  let current: ChangelogEntry | null = null
  let paragraph: string[] = []
  let list: InlineSpan[][] | null = null

  const flushParagraph = (): void => {
    if (current !== null && paragraph.length > 0) {
      current.blocks.push({ kind: 'paragraph', spans: parseInline(paragraph.join(' ')) })
    }
    paragraph = []
  }

  const flushList = (): void => {
    if (current !== null && list !== null && list.length > 0) {
      current.blocks.push({ kind: 'list', items: list })
    }
    list = null
  }

  const flushAll = (): void => {
    flushParagraph()
    flushList()
  }

  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line === '') {
      flushAll()
      continue
    }
    const entryMatch = ENTRY_HEADING.exec(line)
    if (entryMatch !== null) {
      flushAll()
      current = { version: entryMatch[1]!.trim(), date: entryMatch[2]!.trim(), blocks: [] }
      entries.push(current)
      continue
    }
    if (current === null) continue
    const headingMatch = SUBHEADING.exec(line)
    if (headingMatch !== null) {
      flushAll()
      current.blocks.push({ kind: 'heading', text: headingMatch[1]!.trim() })
      continue
    }
    const itemMatch = LIST_ITEM.exec(line)
    if (itemMatch !== null) {
      flushParagraph()
      list ??= []
      list.push(parseInline(itemMatch[1]!.trim()))
      continue
    }
    flushList()
    paragraph.push(line)
  }

  flushAll()
  return entries
}

/** The entries as the sheet shows them: a group per minor, its patches newest first. */
export function groupByMinor(entries: ChangelogEntry[]): ChangelogGroup[] {
  const groups = new Map<string, ChangelogGroup>()
  for (const entry of entries) {
    const key = isSemver(entry.version)
      ? entry.version.split('.').slice(0, 2).join('.')
      : entry.version
    const group = groups.get(key) ?? { key, minor: null, patches: [] }
    if (isPatch(entry.version)) group.patches.push(entry)
    else group.minor = entry
    groups.set(key, group)
  }
  return [...groups.values()]
}

export const CHANGELOG: ChangelogEntry[] = parseChangelog(rawChangelog)

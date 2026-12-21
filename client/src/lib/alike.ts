/**
 * Which listed questions the one being typed looks like, from its first words on.
 *
 * The server's similarity check (`server/app/similar.py`) compares two whole questions, so it
 * waits for one. This asks how much of what is typed so far a listed text holds, in runs of
 * three letters, which forgives a typo or a missing apostrophe. A run counts for more the
 * fewer texts have it: "Which boss drops" says little where every question starts so, and the
 * item's name after it says it all.
 */

import { bareWords } from './vocab'

/** Under this share of what is typed a text is another question: see `alike.test.ts`. */
export const ALIKE = 0.5

/** The fewest letters worth comparing: with fewer, half the list has them. */
const LETTERS_MIN = 2

export interface Listed<T> {
  row: T
  runs: ReadonlySet<string>
}

export interface Index<T> {
  listed: readonly Listed<T>[]
  /** How many texts hold each run. */
  held: ReadonlyMap<string, number>
}

function runsOf(bare: string): Set<string> {
  const padded = ` ${bare}`
  const found = new Set<string>()
  for (let at = 0; at + 3 <= padded.length; at++) found.add(padded.slice(at, at + 3))
  return found
}

/** `rows` ready to compare, folded once per list rather than on every keystroke. */
export function indexOf<T>(rows: readonly T[], textOf: (row: T) => string): Index<T> {
  const listed = rows.map((row) => ({ row, runs: runsOf(`${bareWords(textOf(row))} `) }))
  const held = new Map<string, number>()
  for (const { runs } of listed) for (const run of runs) held.set(run, (held.get(run) ?? 0) + 1)
  return { listed, held }
}

/**
 * The rows that hold enough of any of `typed`, best first, each text on its own: a riddle's
 * subject is found whatever its clues say. A tie goes to the shorter text, then the list's order.
 */
export function alike<T>(index: Index<T>, typed: readonly string[]): T[] {
  const weigh = (run: string): number =>
    Math.log((index.listed.length + 1) / (index.held.get(run) ?? 1))
  const wanted = typed
    .map(bareWords)
    .filter((text) => text.length >= LETTERS_MIN)
    .map((text) => [...runsOf(text)].map((run) => ({ run, weight: weigh(run) })))
    .map((runs) => ({ runs, whole: runs.reduce((sum, { weight }) => sum + weight, 0) }))
  const share = (runs: ReadonlySet<string>): number =>
    Math.max(
      0,
      ...wanted.map(
        (text) =>
          text.runs.reduce((sum, { run, weight }) => sum + (runs.has(run) ? weight : 0), 0) /
          text.whole,
      ),
    )
  return index.listed
    .map(({ row, runs }) => ({ row, size: runs.size, score: share(runs) }))
    .filter(({ score }) => score >= ALIKE)
    .sort((a, b) => b.score - a.score || a.size - b.size)
    .map(({ row }) => row)
}

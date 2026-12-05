/**
 * The example codes Home's Join field cycles through: real room words (`data/room-words.json`,
 * as the server deals them), short enough to sit whole in the field on any screen, so a
 * player sees at once that it is an example and that codes come in many shapes.
 */
import WORDS from '../../../data/room-words.json'

/** The longest word that fits the field whole on a phone. */
export const HINT_MAX_LETTERS = 14

/** How long each example stays whole before it is typed away. */
export const HINT_MS = 4000

/** A letter typed in, a letter taken back: slower than the hosts, as it is only one word. */
export const HINT_TYPE_MS = 90
export const HINT_UNTYPE_MS = 45

/** The empty field between one example and the next. */
export const HINT_EMPTY_MS = 400

export const HINT_WORDS: readonly string[] = (WORDS as string[]).filter(
  (word) => word.length <= HINT_MAX_LETTERS,
)

/** A word to show other than `current`, picked by `random` (0 to 1). */
export function nextHint(current: string | null, random: () => number = Math.random): string {
  const choices = HINT_WORDS.filter((word) => word !== current)
  return choices[Math.floor(random() * choices.length)] ?? HINT_WORDS[0] ?? ''
}

/** Where the example stands: `word` with its first `shown` letters showing. */
export interface HintFrame {
  word: string
  shown: number
  untyping: boolean
}

/** An example whole in the field, before it starts cycling. */
export function wholeHint(word: string): HintFrame {
  return { word, shown: word.length, untyping: false }
}

/** How long `frame` stays before the next step. */
export function hintHold(frame: HintFrame): number {
  if (frame.shown === 0) return HINT_EMPTY_MS
  if (frame.untyping) return HINT_UNTYPE_MS
  return frame.shown === frame.word.length ? HINT_MS : HINT_TYPE_MS
}

/** The step after `frame`: take a whole word back a letter at a time, then type a new one. */
export function nextHintFrame(frame: HintFrame, random: () => number = Math.random): HintFrame {
  const { word, shown } = frame
  if (shown === 0) return { word: nextHint(word, random), shown: 1, untyping: false }
  if (frame.untyping || shown === word.length) return { word, shown: shown - 1, untyping: true }
  return { word, shown: shown + 1, untyping: false }
}

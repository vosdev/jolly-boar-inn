/**
 * The words under Home's featured host (section 8 of ideas/design.md) that come from what the
 * server says of a mode rather than from its copy: how a round of it is answered.
 */

/**
 * A question type as a player does it, in the order the chips go. Two types a player does
 * the same way share a chip.
 */
const ANSWER_CHIPS: readonly (readonly [string, string])[] = [
  ['pick_from_list', 'Find it in a list'],
  ['map_pin', 'Pin it on the map'],
  ['picture_pin', 'Pin it on the picture'],
  ['more_less', 'Pick more or less'],
  ['price_is_right', 'Slide to a price'],
  ['ordering', 'Put them in order'],
  ['matching', 'Match them up'],
  ['multiple_choice', 'Pick one'],
  ['pick_all_that_apply', 'Pick all that fit'],
  ['closest_number', 'Guess a number'],
  ['number_slider', 'Guess a number'],
  ['free_text', 'Type the answer'],
]

/** From this many types a mode's chips would fill the row: one chip says so instead. */
export const MIXED_FROM = 5

export const MIXED = 'Mixed question types'

/** The chips for a mode answered in `types`, `/api/modes`'s; none before it answers. */
export function answerChips(types: readonly string[] | null): string[] {
  if (types === null) return []
  const kinds = new Set(types)
  if (kinds.size >= MIXED_FROM) return [MIXED]
  const chips: string[] = []
  for (const [type, chip] of ANSWER_CHIPS) {
    if (kinds.has(type) && !chips.includes(chip)) chips.push(chip)
  }
  return chips
}

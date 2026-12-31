/**
 * The forms a suggestion of its own shape is written in, picked by `Choice.editor`.
 *
 * `SuggestionEditor` draws the frame every suggestion shares: the box, the step line and the
 * two columns around the form, and the difficulty, source and credit steps it hands in as
 * snippets, as it does to the shared question forms. The form draws the fields' column and
 * the one beside it. A form with a `type` is drawn only while that type is picked, so a round
 * that also takes the shared types can swap between them; one without is the choice's only
 * form. `stacks` keeps the columns stacked until a map has room beside the preview.
 */

import type { Component, Snippet } from 'svelte'

import type { CropShare, Screenshot } from '../../lib/photoCrop'
import type { PinTarget } from '../../lib/pins'
import type { OpenQuestion } from '../../lib/protocol'
import type {
  Choice,
  EditorKind,
  QuestionContent,
  SuggestedType,
  SuggestionContent,
} from '../../lib/suggestions'
import ItemForm from './ItemForm.svelte'
import MinimapForm from './MinimapForm.svelte'
import NamedForm from './NamedForm.svelte'
import PhotoForm from './PhotoForm.svelte'
import PictureForm from './PictureForm.svelte'
import PlaceForm from './PlaceForm.svelte'

/** A player's form in tabs: what stands where Save and Cancel would, and Enter's way on. */
export interface StepTabs {
  /** Given the form's own save, which only the last tab offers. */
  actions: Snippet<[() => void]>
  /** Opens the next tab, or returns false on the last, where Enter saves. */
  next: () => boolean
}

export interface FormProgress {
  questionDone: boolean
  /** Whether the place passes, from a form that asks for it in a step of its own. */
  placeDone?: boolean
  extrasFilled: boolean
  extrasValid: boolean
}

export interface StoredScreenshot {
  source: Screenshot
  crop?: CropShare
}

export interface SuggestionFormProps {
  /** The editor's own `$props.id()`, so the form's ids and the frame's share one prefix. */
  id: string
  choice: Choice
  /** The suggestion's content to edit, or none for a new one. */
  content: SuggestionContent | undefined
  /**
   * The name a named form's answer is, bound. The frame holds it, so it outlives the form
   * when the picker swaps to another type and back.
   */
  name?: string
  /** A URL of the picture a picture pin is drawn on, when the server holds it already. */
  picture?: string | null
  /** The screenshot a stored photo is cut from, and its crop unless it is shown whole. */
  whole?: StoredScreenshot | null
  /** The names a shadow may not give: the game asks about them already. */
  asked: readonly string[]
  /** A map round's places already in the game, for its picker; undefined while not known. */
  placed: readonly PinTarget[] | undefined
  /** Every type the round offers, and what to do with one another form writes. */
  picker:
    { options: { value: string; label: string }[]; onpick: (type: string) => void } | undefined
  saveLabel: string
  /** Wraps the question's own fields in the first step's card. */
  stepQuestion: Snippet<[Snippet]>
  /** Wraps the part of a question that is asked for under Details, in a form that has one. */
  stepPlace: Snippet<[Snippet]>
  stepDifficulty: Snippet
  /** Wraps the optional fields in the extras card, for a form whose round takes some. */
  stepExtras?: Snippet<[Snippet]>
  /** The frame's steps under the question's, given whether Save was pressed. */
  fields: Snippet<[boolean]>
  nearSave: Snippet
  /**
   * The question as it shows open, whether the preview may be answered, what stands in its
   * place until there is a picture to show, and what the reveal still waits for.
   */
  preview: Snippet<[OpenQuestion, boolean, Snippet?, string?]>
  /** Set while the form is in tabs, as a player's is; the operator's shows every step at once. */
  tabs?: StepTabs | undefined
  /** Whether the frame's fields pass, asked on every Save. */
  onattempt: () => boolean
  /** Told the name the wiki page follows whenever it changes, from what it was. */
  onsubject: (before: string, after: string) => void
  /** Told the question whenever it changes: whole, or `undefined` while it has problems. */
  ondraft: (question: QuestionContent | undefined) => void
  onprogress: (state: FormProgress) => void
  /** Told what is typed on every change, each text the listed questions can be found by. */
  onwriting?: (texts: string[]) => void
  /** Given the content, a picture read from the player's files in base64, if any, and a photo's crop. */
  onsave: (content: SuggestionContent, picture?: string, crop?: CropShare) => void
  oncancel: () => void
}

export const SUGGESTION_FORMS: Record<
  EditorKind,
  { form: Component<SuggestionFormProps>; type?: SuggestedType; stacks?: boolean }
> = {
  shadow: { form: NamedForm, type: 'pick_from_list' },
  verse: { form: NamedForm, type: 'pick_from_list' },
  riddle: { form: NamedForm, type: 'pick_from_list' },
  place: { form: PlaceForm, type: 'map_pin', stacks: true },
  picture: { form: PictureForm, type: 'picture_pin' },
  photo: { form: PhotoForm, type: 'map_pin', stacks: true },
  minimap: { form: MinimapForm, type: 'map_pin', stacks: true },
  item: { form: ItemForm },
}

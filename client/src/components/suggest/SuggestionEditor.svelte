<script lang="ts">
  /**
   * One suggestion being written, or edited in the operator's queue: the fields of its
   * kind, the wiki page that proves it, and the credit.
   *
   * A question is Create's editor, held to the types its mode offers: an NPC's question
   * names its NPC, a round's names none and is previewed in its round, and one sent with no
   * round is saved with no mode and previewed in none. A round may hold
   * its options to a range, or its proof to a wiki page. A Drop Table question may name an
   * item to picture, and a Who's That NPC? shadow is only the NPC's name, its render four
   * buttons whose right one names the NPC. A shadow, a verse, a place, a picture pin and an
   * item are written in forms of their own (`forms.ts`), inside the same frame; an item's
   * credit is kept but cannot be shown, and neither an item nor a picture pin, whose own
   * screenshot proves it, asks for a source.
   *
   * Nothing is red until the first Save, and Save hands back only a body the server takes.
   *
   * A player writes a new one in tabs, the question, its details and Send, each step's card
   * under one of them, and the pack questions it looks like are named on the way and listed
   * on Send. A tab left unfinished opens when Send is pressed. The operator, editing one,
   * sees every step at once and has the queue's own matches instead.
   */
  import { tick } from 'svelte'
  import { get } from 'svelte/store'

  import type { CustomQuestion, CustomType } from '../../lib/customQuestions'
  import { NAME_MAX } from '../../lib/names'
  import { type MatchingQuestion, readByName } from '../../lib/matching'
  import type { OrderingQuestion } from '../../lib/ordering'
  import type { CropShare } from '../../lib/photoCrop'
  import type { PinTarget } from '../../lib/pins'
  import { profile } from '../../lib/profile'
  import type { OpenQuestion } from '../../lib/protocol'
  import type { Snippet } from 'svelte'
  import {
    creditProblem,
    hasExtras,
    itemPage,
    needsSource,
    QUESTION_DIFFICULTIES,
    takesDifficulty,
    takesIntro,
    writtenIn,
    NO_ROUND,
    pictureItemProblem,
    sourceProblems,
    stageMode,
    stepsFor,
    SUGGESTED_TYPE_LABELS,
    tabsFor,
    wikiProblem,
    type Choice,
    type QuestionContent,
    type QuestionDifficulty,
    type SimilarMatch,
    type SuggestedType,
    type SuggestionBody,
    type SuggestionContent,
  } from '../../lib/suggestions'
  import CustomQuestionForm from '../CustomQuestionForm.svelte'
  import {
    SUGGESTION_FORMS,
    type FormProgress,
    type StepTabs,
    type StoredScreenshot,
  } from './forms'
  import MatchingForm from '../MatchingForm.svelte'
  import OrderingForm from '../OrderingForm.svelte'
  import Segmented from '../Segmented.svelte'
  import SimilarQuestions from './SimilarQuestions.svelte'
  import StepCard from './StepCard.svelte'
  import SuggestSteps from './SuggestSteps.svelte'
  import SuggestTabs from './SuggestTabs.svelte'
  import TryPreview from './TryPreview.svelte'

  let {
    choice,
    initial = undefined,
    asked = [],
    placed = undefined,
    saveLabel = 'Send to Reldo',
    hero = null,
    picture = null,
    whole = null,
    existing = undefined,
    onnpc = undefined,
    onwriting = undefined,
    onsave,
    oncancel,
  }: {
    choice: Choice
    /** The suggestion to edit, or none for a new one. */
    initial?: SuggestionBody
    /**
     * The names a Who's That NPC? question may not give: the game asks about them already.
     * Without them only the server refuses one.
     */
    asked?: readonly string[]
    /** A map round's places already in the game, for its picker; undefined while not known. */
    placed?: readonly PinTarget[] | undefined
    saveLabel?: string
    /** The selfhoster's hero, who stands on the preview's stage when the host asks. */
    hero?: string | null
    /** A URL of the stored picture a picture pin is drawn on, for the operator's editor. */
    picture?: string | null
    /** The screenshot a stored photo is cut from, for the operator to cut again. */
    whole?: StoredScreenshot | null
    /** The questions already in the game, given the ones like this once those are known. */
    existing?: Snippet<[readonly SimilarMatch[] | null]>
    /** Told which NPC asks a random event's question whenever that changes, `''` for none. */
    onnpc?: (npc: string) => void
    /** Told what is typed on every change, each text the listed questions can be found by. */
    onwriting?: (texts: string[]) => void
    onsave: (body: SuggestionBody) => void
    oncancel: () => void
  } = $props()

  const id = $props.id()

  // The form starts from what it was opened on and owns its fields from then on.
  // svelte-ignore state_referenced_locally
  const start = initial?.content as Partial<QuestionContent> | undefined
  // svelte-ignore state_referenced_locally
  let credit = $state(initial?.credit ?? get(profile)?.name ?? '')
  // svelte-ignore state_referenced_locally
  let shown = $state(choice.kind !== 'item' && (initial?.credit_shown ?? false))
  let wiki = $state(start?.wiki ?? '')
  let sourceUrl = $state(start?.source_url ?? '')
  let pictureItem = $state(start?.picture_item ?? '')
  let subjectName = $state(
    start?.type === 'pick_from_list'
      ? ((start.payload?.subject as { name?: string } | undefined)?.name ?? '')
      : '',
  )
  let difficulty = $state<QuestionDifficulty | undefined>(start?.difficulty)
  // An NPC's question is drawn whatever the room's difficulty, so it is asked for none.
  // svelte-ignore state_referenced_locally
  const tiered = choice.kind === 'question' && takesDifficulty(choice.id)
  // svelte-ignore state_referenced_locally
  const sourced = needsSource(choice)
  let attempted = $state(false)

  const customTypes = $derived(
    choice.types.filter(
      (type): type is CustomType =>
        type !== 'ordering' &&
        type !== 'matching' &&
        type !== 'pick_from_list' &&
        type !== 'map_pin' &&
        type !== 'picture_pin',
    ),
  )
  // The type the form opened on, and the one picked since. A round may sort, match and ask,
  // so picking across those lines swaps one form for another, starting it afresh.
  // svelte-ignore state_referenced_locally
  const opened: SuggestedType | undefined = start?.type ?? choice.types[0]
  let current = $state(opened)
  const sorts = $derived(current === 'ordering')
  const matches = $derived(current === 'matching')
  const forms = $derived(
    Number(customTypes.length > 0) +
      Number(choice.types.includes('ordering')) +
      Number(choice.types.includes('matching')) +
      Number(choice.types.includes('pick_from_list')),
  )
  const picker = $derived(
    forms > 1
      ? {
          options: choice.types.map((type) => ({
            value: type,
            label: choice.typeLabels?.[type] ?? SUGGESTED_TYPE_LABELS[type],
          })),
          onpick: (type: string) => (current = type as SuggestedType),
        }
      : undefined,
  )

  // svelte-ignore state_referenced_locally
  const roundPrompt = choice.prompt
  /** A payload with the round's prompt: a fixed one always, any other only on a new question. */
  function prompted(payload: Record<string, unknown>): Record<string, unknown> {
    if (roundPrompt === undefined || (!roundPrompt.fixed && 'prompt' in payload)) return payload
    return { ...payload, prompt: roundPrompt.text }
  }
  // svelte-ignore state_referenced_locally
  const question: CustomQuestion | undefined =
    start?.type === 'ordering' ||
    start?.type === 'matching' ||
    start?.type === 'pick_from_list' ||
    start?.type === 'map_pin' ||
    start?.type === 'picture_pin'
      ? undefined
      : start?.type === undefined
        ? roundPrompt === undefined
          ? undefined
          : { type: customTypes[0] ?? 'multiple_choice', payload: prompted({}) }
        : {
            type: start.type,
            payload: prompted(start.payload ?? {}),
            ...(start.random_event === undefined ? {} : { random_event: start.random_event }),
          }
  const picked = $derived(
    current === opened ||
      current === undefined ||
      current === 'ordering' ||
      current === 'matching' ||
      current === 'pick_from_list' ||
      current === 'map_pin' ||
      current === 'picture_pin'
      ? question
      : { type: current, payload: prompted({}) },
  )
  const ordering: OrderingQuestion | undefined =
    start?.type === 'ordering'
      ? {
          type: 'ordering',
          payload: start.payload ?? {},
          ...(start.random_event === undefined ? {} : { random_event: start.random_event }),
        }
      : undefined
  const matched: MatchingQuestion | undefined =
    start?.type === 'matching'
      ? {
          type: 'matching',
          payload: start.payload ?? {},
          ...(start.random_event === undefined ? {} : { random_event: start.random_event }),
        }
      : undefined
  // The operator may have moved it from a round that pictures its fields to one that does not.
  // svelte-ignore state_referenced_locally
  const matching = matched && !choice.pictureFields ? readByName(matched) : matched

  const creditError = $derived(creditProblem(credit))
  const wikiError = $derived(wikiProblem(wiki))
  const pictureItemError = $derived(pictureItemProblem(pictureItem))
  const sourceErrors = $derived(sourceProblems(wiki, sourceUrl))
  // svelte-ignore state_referenced_locally
  const fresh = initial === undefined
  let alike = $state<readonly SimilarMatch[] | null>(null)
  let drafted = $state<QuestionContent | undefined>(undefined)
  // A round's own form, while its type is picked; else the shared form for that type.
  // svelte-ignore state_referenced_locally
  const own = choice.editor === undefined ? undefined : SUGGESTION_FORMS[choice.editor]
  const owned = $derived(own !== undefined && (own.type === undefined || current === own.type))
  const similarTo = $derived<QuestionContent | undefined>(
    drafted && { ...drafted, ...(choice.id === NO_ROUND ? {} : { mode: choice.id }) },
  )

  let formProgress = $state<FormProgress>({
    questionDone: false,
    extrasFilled: false,
    extrasValid: true,
  })
  const withExtras = $derived(hasExtras(choice))
  const difficultyError = $derived(
    tiered && difficulty === undefined ? 'Please choose a difficulty.' : null,
  )
  const sourcePasses = $derived(
    !sourced ||
      (choice.wikiOnly ? wikiError === null : Object.values(sourceErrors).every((e) => e === null)),
  )
  const creditDone = $derived(creditError === null)
  const steps = $derived(
    stepsFor({
      choice,
      attempted,
      questionDone: formProgress.questionDone,
      placeDone: formProgress.placeDone,
      difficultyDone: !tiered || difficulty !== undefined,
      extrasFilled:
        formProgress.extrasFilled || (Boolean(choice.pictureItem) && pictureItem.trim() !== ''),
      extrasValid: formProgress.extrasValid && (!choice.pictureItem || pictureItemError === null),
      sourceDone: sourcePasses,
      creditDone,
    }),
  )
  const tabs = $derived(tabsFor(choice, steps))
  let open = $state(0)
  const DETAILS = 1
  const last = $derived(tabs.length - 1)
  let bar = $state<SuggestTabs | null>(null)

  async function show(index: number): Promise<void> {
    open = index
    await tick()
    bar?.focus(index)
  }

  /** Opens the first tab that holds Send up, once the form knows it was pressed. */
  async function showMissing(): Promise<void> {
    await tick()
    const first = tabs.findIndex((tab) => tab.missing)
    if (first !== -1 && first !== open) await show(first)
  }

  function next(): boolean {
    if (open >= last) return false
    void show(open + 1)
    return true
  }

  function send(content: SuggestionContent, picture?: string, crop?: CropShare): void {
    onsave({
      kind: choice.kind,
      content,
      credit: credit.trim(),
      credit_shown: shown,
      ...(picture === undefined ? {} : { picture }),
      ...(crop === undefined ? {} : { crop }),
    })
  }

  /** The fields beside a question: whether they pass, asked on the editor's Save. */
  function questionFieldsPass(): boolean {
    attempted = true
    if (fresh) void showMissing()
    const tieredPass = !tiered || difficulty !== undefined
    return creditError === null && pictureItemError === null && sourcePasses && tieredPass
  }

  function givenLinks(): { wiki?: string; source_url?: string } {
    const links = { wiki: wiki.trim(), source_url: sourceUrl.trim() }
    return Object.fromEntries(Object.entries(links).filter(([, url]) => url !== ''))
  }

  function saveQuestion(built: QuestionContent, picture?: string, crop?: CropShare): void {
    const given = sourced ? givenLinks() : {}
    const pictured = choice.pictureItem && pictureItem.trim() !== ''
    send(
      {
        ...built,
        ...(choice.id === NO_ROUND ? {} : { mode: choice.id }),
        ...given,
        ...(pictured ? { picture_item: pictureItem.trim() } : {}),
        ...(tiered && difficulty !== undefined ? { difficulty } : {}),
      },
      picture,
      crop,
    )
  }

  // The page fills in as the name it follows does, until the player writes one of their own.
  function follow(before: string, after: string): void {
    if (wiki.trim() === '' || wiki === itemPage(before)) wiki = itemPage(after)
  }

  function saveOwn(content: SuggestionContent, picture?: string, crop?: CropShare): void {
    if (choice.kind === 'question') saveQuestion(content as QuestionContent, picture, crop)
    else send(content)
  }
</script>

{const walking = $derived<StepTabs | undefined>(fresh ? { actions: walk, next } : undefined)}

{#snippet problem(message: string | null, show: boolean)}
  {#if show && message !== null}
    <p class="error">{message}</p>
  {/if}
{/snippet}

{#snippet wikiField(show: boolean)}
  <div class="field">
    <label for="{id}-wiki">Relevant Wiki page</label>
    <input
      id="{id}-wiki"
      type="text"
      inputmode="url"
      placeholder="https://oldschool.runescape.wiki/w/…"
      bind:value={wiki}
    />
    <p class="note hint">All submissions are fact-checked against the OSRS wiki.</p>
    {@render problem(wikiError, show)}
  </div>
{/snippet}

{#snippet creditFields(show: boolean)}
  <div class="field">
    <label for="{id}-credit">Your name</label>
    <input id="{id}-credit" type="text" maxlength={NAME_MAX} bind:value={credit} />
    <p class="note hint">Up to {NAME_MAX} characters (letters, numbers, spaces, _ and -).</p>
    {@render problem(creditError, show)}
  </div>
  <label class="check">
    <input type="checkbox" bind:checked={shown} disabled={choice.kind === 'item'} />
    Show my name to players when this comes up in a game
  </label>
  {#if choice.kind === 'item'}
    <p class="note hint">
      More or Less, The Price is Right, and Pixel Hunt don't display question authors, though Reldo
      will still see your name.
    </p>
  {/if}
{/snippet}

{#snippet difficultyField(show: boolean)}
  {#if tiered}
    <div class="field">
      <Segmented legend="How hard is it?" options={QUESTION_DIFFICULTIES} bind:value={difficulty} />
      {@render problem(difficultyError, show)}
    </div>
  {/if}
{/snippet}

{#snippet inQuestionFields()}
  {#if choice.questionHint}
    <p class="note hint">{choice.questionHint}</p>
  {/if}
{/snippet}

{#snippet inExtrasFields(show: boolean)}
  {#if choice.pictureItem}
    <div class="field">
      <label for="{id}-picture">Item icon to display</label>
      <input id="{id}-picture" type="text" bind:value={pictureItem} />
      <p class="note hint">Use the exact OSRS Wiki name to show the item's icon.</p>
      {@render problem(pictureItemError, show)}
    </div>
  {/if}
{/snippet}

{#snippet progressHead()}
  {#if fresh}
    <SuggestTabs {tabs} {open} onopen={(index) => void show(index)} bind:this={bar} />
  {:else}
    <SuggestSteps {steps} />
  {/if}
{/snippet}

{#snippet card(title: string, tab: number, body: Snippet)}
  {const index = $derived(steps.findIndex((step) => step.title === title))}
  {#if index !== -1}
    <div hidden={fresh && open !== tab}>
      <StepCard number={index + 1} step={steps[index]!} bare={fresh}>
        {@render body()}
      </StepCard>
    </div>
  {/if}
{/snippet}

{#snippet stepQuestionCard(body: Snippet)}
  {@render card(choice.kind === 'item' ? 'Item' : 'Question', 0, body)}
{/snippet}

{#snippet stepPlaceCard(body: Snippet)}
  {@render card('Place', DETAILS, body)}
{/snippet}

{#snippet difficultyBody()}
  {@render difficultyField(attempted)}
{/snippet}

{#snippet stepDifficultyCard()}
  {@render card('Difficulty', DETAILS, difficultyBody)}
{/snippet}

{#snippet stepExtrasCard(body: Snippet)}
  {@render card('Extras', DETAILS, body)}
{/snippet}

{#snippet questionFields(show: boolean)}
  {#snippet source()}
    {#if choice.wikiOnly}
      {@render wikiField(show)}
    {:else}
      {@render sourceFields(show)}
    {/if}
  {/snippet}
  {#snippet naming()}
    {@render creditFields(show)}
  {/snippet}
  {@render card(choice.wikiOnly ? 'Wiki page' : 'Source', DETAILS, source)}
  {@render card('Credit', last, naming)}
  {#if existing}
    <div hidden={open !== last}>{@render existing(alike)}</div>
  {/if}
{/snippet}

{#snippet sourceFields(show: boolean)}
  <div class="field">
    <label for="{id}-wiki">Relevant Wiki page</label>
    <input
      id="{id}-wiki"
      type="text"
      inputmode="url"
      placeholder="https://oldschool.runescape.wiki/w/…"
      bind:value={wiki}
    />
    <p class="note hint">All submissions are fact-checked against the OSRS wiki.</p>
    {@render problem(sourceErrors.wiki, show)}
  </div>
  <div class="field">
    <label for="{id}-source">Other source (if it’s not on the wiki)</label>
    <input
      id="{id}-source"
      type="text"
      inputmode="url"
      placeholder="https://…"
      bind:value={sourceUrl}
    />
    <p class="note hint">
      A link to a clip, video, or post that backs it up. Only one source is required.
    </p>
    {@render problem(sourceErrors.source_url ?? sourceErrors.either, show)}
  </div>
{/snippet}

{#snippet tryPreview(
  shown: OpenQuestion,
  answerable: boolean = true,
  guide?: Snippet,
  unfinished?: string,
)}
  <TryPreview content={similarTo} question={shown} {answerable} {hero} {guide} {unfinished} />
{/snippet}

{#snippet similar()}
  {#if fresh}
    <div hidden={open === last}>
      <SimilarQuestions content={similarTo} bind:matches={alike} />
    </div>
  {/if}
{/snippet}

{#snippet walk(save: () => void)}
  <div class="walk">
    {#if open > 0}
      <button type="button" onclick={() => void show(open - 1)}>← {tabs[open - 1]?.title}</button>
    {/if}
    {#if open === last}
      <button type="button" class="primary" onclick={save}>{saveLabel}</button>
    {:else}
      <button type="button" class="primary" onclick={next}>Next: {tabs[open + 1]?.title}</button>
    {/if}
  </div>
{/snippet}

{#if own !== undefined && owned}
  <div
    class="editor surface"
    role="group"
    aria-label={fresh ? choice.label : undefined}
    aria-labelledby={fresh ? undefined : `${id}-title`}
  >
    {@render progressHead()}
    <div class={['layout', { stacks: own.stacks, halves: fresh }]}>
      <own.form
        {id}
        {choice}
        content={initial?.content}
        {picture}
        {whole}
        bind:name={subjectName}
        {asked}
        {placed}
        {picker}
        {saveLabel}
        stepQuestion={stepQuestionCard}
        stepPlace={stepPlaceCard}
        stepDifficulty={stepDifficultyCard}
        stepExtras={stepExtrasCard}
        fields={questionFields}
        nearSave={similar}
        tabs={walking}
        preview={tryPreview}
        onattempt={questionFieldsPass}
        onsubject={follow}
        ondraft={(question) => (drafted = question)}
        onprogress={(state) => (formProgress = state)}
        {onwriting}
        onsave={saveOwn}
        {oncancel}
      />
    </div>
  </div>
{:else if choice.kind === 'question' && sorts}
  <OrderingForm
    question={ordering}
    title={choice.label}
    mode={stageMode(choice.id)}
    asker={choice.id === 'random_event' ? 'required' : 'none'}
    intro={takesIntro(choice.id)}
    {picker}
    {saveLabel}
    head={progressHead}
    inQuestion={inQuestionFields}
    inExtras={inExtrasFields}
    stepQuestion={stepQuestionCard}
    stepDifficulty={tiered ? stepDifficultyCard : undefined}
    stepExtras={withExtras ? stepExtrasCard : undefined}
    fields={questionFields}
    onattempt={questionFieldsPass}
    {onnpc}
    ondraft={(question) => (drafted = question)}
    onprogress={(state) => (formProgress = state)}
    onwriting={(question) => onwriting?.(writtenIn(question, choice))}
    nearSave={similar}
    tabs={walking}
    preview={tryPreview}
    onsave={saveQuestion}
    {oncancel}
  />
{:else if choice.kind === 'question' && matches}
  <MatchingForm
    question={matching}
    icons={choice.pictureFields ? 'names' : false}
    title={choice.label}
    mode={stageMode(choice.id)}
    asker={choice.id === 'random_event' ? 'required' : 'none'}
    intro={takesIntro(choice.id)}
    {picker}
    {saveLabel}
    head={progressHead}
    inQuestion={inQuestionFields}
    inExtras={inExtrasFields}
    stepQuestion={stepQuestionCard}
    stepDifficulty={tiered ? stepDifficultyCard : undefined}
    stepExtras={withExtras ? stepExtrasCard : undefined}
    fields={questionFields}
    onattempt={questionFieldsPass}
    {onnpc}
    ondraft={(question) => (drafted = question)}
    onprogress={(state) => (formProgress = state)}
    onwriting={(question) => onwriting?.(writtenIn(question, choice))}
    nearSave={similar}
    tabs={walking}
    preview={tryPreview}
    onsave={saveQuestion}
    {oncancel}
  />
{:else if choice.kind === 'question'}
  <CustomQuestionForm
    question={picked}
    title={choice.label}
    types={customTypes}
    asker={choice.id === 'random_event' ? 'required' : 'none'}
    mode={stageMode(choice.id)}
    quote={choice.quote ?? false}
    explanation={choice.explanation ?? true}
    promptFixed={roundPrompt?.fixed ?? false}
    optionRange={choice.options}
    wording={choice.wording}
    intro={takesIntro(choice.id)}
    {picker}
    {saveLabel}
    head={progressHead}
    inQuestion={inQuestionFields}
    inExtras={inExtrasFields}
    stepQuestion={stepQuestionCard}
    stepDifficulty={tiered ? stepDifficultyCard : undefined}
    stepExtras={withExtras ? stepExtrasCard : undefined}
    fields={questionFields}
    onattempt={questionFieldsPass}
    {onnpc}
    ondraft={(question) => (drafted = question)}
    onprogress={(state) => (formProgress = state)}
    onwriting={(question) => onwriting?.(writtenIn(question, choice))}
    nearSave={similar}
    tabs={walking}
    preview={tryPreview}
    onsave={saveQuestion}
    {oncancel}
  />
{/if}

<style>
  /* The step line's labels never wrap, so a size container holds them to the width there is. */
  .editor {
    container-type: inline-size;
    padding: 1rem;
    border: var(--border-width) solid var(--line);
    border-radius: min(var(--radius), 8px);
    background: var(--panel-raised);
  }

  /* On a phone the preview stands under the fields rather than squeezing beside them. */
  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1.25rem;
    align-items: start;
  }

  @container (min-width: 40rem) {
    .layout:not(.stacks, .halves) {
      grid-template-columns: 3fr 2fr;
    }
  }

  /* A map too narrow to find anything on is no use: it stands over the preview until both fit. */
  @container (min-width: 46rem) {
    .layout.stacks {
      grid-template-columns: 3fr 2fr;
    }

    .layout.halves {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    /* What stands beside a step keeps up with a long one, clear of the top bar. */
    .halves > :global(section) {
      position: sticky;
      top: calc(var(--topbar-height) + 0.75rem);
    }
  }

  .walk {
    display: flex;
    justify-content: space-between;
    gap: 0.75rem;
    margin-top: 0.85rem;
  }

  .walk .primary {
    margin-left: auto;
  }

  .hint {
    margin: 0.3rem 0 0;
  }
</style>

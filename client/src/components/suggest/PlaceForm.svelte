<script lang="ts">
  /**
   * A place on the map: a name, a box and a reach. The name fills in its wiki page, and the
   * operator alone may reword what its round asks. A described round asks the player's own
   * description instead, which may not name the place.
   */
  import { boundsOf, type PinTarget } from '../../lib/pins'
  import type { MapBounds } from '../../lib/map'
  import { DEFAULT_REACH } from '../../lib/mapBox'
  import { fieldHints } from '../../lib/placeholders'
  import {
    descriptionProblem,
    placeProblem,
    placePrompt,
    questionPreview,
    type QuestionContent,
  } from '../../lib/suggestions'
  import type { SuggestionFormProps } from './forms'
  import PlaceField from './PlaceField.svelte'

  let {
    id,
    choice,
    content,
    placed,
    saveLabel,
    tabs,
    stepQuestion,
    stepDifficulty,
    fields,
    nearSave,
    preview,
    onattempt,
    onsubject,
    ondraft,
    onprogress,
    onwriting,
    onsave,
    oncancel,
  }: SuggestionFormProps = $props()

  // The form starts from what it was opened on and owns its fields from then on.
  // svelte-ignore state_referenced_locally
  const start = content as Partial<QuestionContent> | undefined
  // svelte-ignore state_referenced_locally
  const fresh = content === undefined
  const startPlace = (start?.payload?.targets as PinTarget[] | undefined)?.[0]
  let name = $state(startPlace?.name ?? '')
  let box = $state<MapBounds | null>(startPlace === undefined ? null : boundsOf(startPlace))
  let reach = $state((start?.payload?.reach as number | undefined) ?? DEFAULT_REACH)
  let asks = $state(startPlace === undefined ? '' : ((start?.payload?.prompt as string) ?? ''))
  let described = $state((start?.payload?.prompt as string | undefined) ?? '')
  let attempted = $state(false)
  // svelte-ignore state_referenced_locally
  const hints = fieldHints(choice.id)

  const nameError = $derived(placeProblem(name))
  const boxError = $derived(box === null ? 'Mark the location on the map.' : null)
  const askedText = $derived(
    choice.described ? described.trim() : fresh ? placePrompt(name) : asks.trim(),
  )
  const askError = $derived(
    choice.described
      ? descriptionProblem(described, name)
      : askedText === ''
        ? 'Please enter the question prompt.'
        : null,
  )
  const done = $derived(nameError === null && boxError === null && askError === null)
  const question = $derived<QuestionContent>({
    type: 'map_pin',
    mode: choice.id,
    payload: {
      prompt: askedText,
      targets:
        box === null
          ? []
          : [
              {
                name: name.trim(),
                min_x: box.minX,
                max_x: box.maxX,
                min_y: box.minY,
                max_y: box.maxY,
              },
            ],
      ...(reach === DEFAULT_REACH ? {} : { reach }),
    },
  })

  $effect(() => onwriting?.(choice.described ? [name, described] : [name]))
  $effect(() => ondraft(done ? question : undefined))
  $effect(() => onprogress({ questionDone: done, extrasFilled: false, extrasValid: true }))

  function rename(next: string): void {
    onsubject(name, next)
    name = next
  }

  function save(): void {
    attempted = true
    if (!onattempt() || !done) return
    onsave(question)
  }
</script>

{#snippet problem(message: string | null, show: boolean)}
  {#if show && message !== null}
    <p class="error">{message}</p>
  {/if}
{/snippet}

{#snippet body()}
  <div class="field">
    <label for="{id}-place">Location name (exact wiki spelling)</label>
    <input
      id="{id}-place"
      type="text"
      value={name}
      oninput={(event) => rename(event.currentTarget.value)}
    />
    {@render problem(nameError, attempted)}
  </div>
  {#if choice.described}
    <div class="field">
      <label for="{id}-described">Hans's description (without naming the location)</label>
      <textarea id="{id}-described" rows="3" placeholder={hints.prompt} bind:value={described}
      ></textarea>
      {@render problem(askError, attempted)}
    </div>
  {:else if !fresh}
    <div class="field">
      <label for="{id}-asks">Question prompt</label>
      <input id="{id}-asks" type="text" bind:value={asks} />
      {@render problem(askError, attempted)}
    </div>
  {/if}
  <PlaceField
    {box}
    {reach}
    {name}
    {placed}
    onbox={(next) => (box = next)}
    onreach={(next) => (reach = next)}
  />
  {@render problem(boxError, attempted)}
{/snippet}

<div class="fields">
  {#if !tabs}<h3 id="{id}-title">{choice.label}</h3>{/if}
  {@render stepQuestion(body)}
  {@render stepDifficulty()}
  {@render fields(attempted)}
  {@render nearSave()}
  {#if tabs}
    {@render tabs.actions(save)}
  {:else}
    <div class="row actions">
      <button type="button" class="primary" onclick={save}>{saveLabel}</button>
      <button type="button" onclick={oncancel}>Cancel</button>
    </div>
  {/if}
</div>
<section class="preview" aria-label="Preview">
  {#if !tabs}<p class="note">What players will see</p>{/if}
  {@render preview(questionPreview(question), true)}
</section>

<style>
  .fields,
  .preview {
    min-width: 0;
  }

  h3 {
    margin: 0 0 0.75rem;
  }

  .actions {
    margin-top: 1rem;
  }

  .preview > .note {
    margin: 0 0 0.5rem;
  }
</style>

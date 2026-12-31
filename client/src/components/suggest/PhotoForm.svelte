<script lang="ts">
  /**
   * A photo of a place and where it was taken: the suggester's own screenshot, the place's
   * name for the reveal, its box and reach on the map, and what gives it away. The round asks
   * one thing of every photo, so there is no prompt to write.
   *
   * The screenshot is read here and goes up whole and once, with Save, as a picture pin's does,
   * beside the 16:9 part of it players will see (`PhotoCropper`). Before it goes they say it is
   * theirs and that they hid their own character. The operator, editing, says neither, and moves
   * the box and the crop, never the picture.
   */
  import { onDestroy, tick } from 'svelte'

  import label from '../../assets/stage/recon-label.svg'
  import {
    ACROSS,
    croppable,
    cropAt,
    cut,
    DOWN,
    placedAt,
    shareOf,
    type Screenshot,
  } from '../../lib/photoCrop'
  import type { MapBounds } from '../../lib/map'
  import { DEFAULT_REACH } from '../../lib/mapBox'
  import { boundsOf, type PinTarget } from '../../lib/pins'
  import { UPLOAD_NAME, type ReadPicture } from '../../lib/suggestPicture'
  import {
    awaiting,
    placeProblem,
    questionPreview,
    type QuestionContent,
  } from '../../lib/suggestions'
  import type { SuggestionFormProps } from './forms'
  import PhotoCropper from './PhotoCropper.svelte'
  import PhotoGuide from './PhotoGuide.svelte'
  import PlaceField from './PlaceField.svelte'
  import ScreenshotUpload from './ScreenshotUpload.svelte'

  let {
    id,
    choice,
    content,
    placed,
    picture = null,
    whole = null,
    saveLabel,
    tabs,
    stepQuestion,
    stepPlace,
    stepDifficulty,
    stepExtras,
    fields,
    nearSave,
    preview,
    onattempt,
    ondraft,
    onprogress,
    onwriting,
    onsave,
    oncancel,
  }: SuggestionFormProps = $props()

  const EXPLANATION_MAX = 300

  // The form starts from what it was opened on and owns its fields from then on.
  // svelte-ignore state_referenced_locally
  const start = (content as Partial<QuestionContent> | undefined)?.payload
  // svelte-ignore state_referenced_locally
  const fresh = content === undefined
  // svelte-ignore state_referenced_locally
  const prompt = choice.prompt?.text ?? ''
  const startPlace = (start?.targets as PinTarget[] | undefined)?.[0]

  // svelte-ignore state_referenced_locally
  let url = $state<string | null>(picture)
  let encoded = $state<string | null>(null)
  let width = $state((start?.width as number | undefined) ?? 0)
  let height = $state((start?.height as number | undefined) ?? 0)
  let own = $state(!fresh)
  let hidden = $state(!fresh)
  let name = $state(startPlace?.name ?? '')
  let box = $state<MapBounds | null>(startPlace === undefined ? null : boundsOf(startPlace))
  let reach = $state((start?.reach as number | undefined) ?? DEFAULT_REACH)
  let explanation = $state((start?.explanation as string | undefined) ?? '')
  let attempted = $state(false)
  /** The whole screenshot the photo is cut from: the player's file, or the stored one. */
  // svelte-ignore state_referenced_locally
  let source = $state<Screenshot | null>(whole?.source ?? null)
  // svelte-ignore state_referenced_locally
  const kept =
    whole?.crop === undefined
      ? { scale: 1, centre: { x: 0.5, y: 0.5 } }
      : placedAt(whole.crop, whole.source.width, whole.source.height)
  let scale = $state(kept.scale)
  let centre = $state(kept.centre)
  /** Whether the crop was set here, so an edit that leaves it alone sends none. */
  let cropped = $state(false)

  // Only pictures read or cut here are this form's to let go; the queue owns those it passes in.
  let owned: string[] = []
  const release = (keep: string[] = []) => {
    owned.filter((one) => !keep.includes(one)).forEach((one) => URL.revokeObjectURL(one))
    owned = owned.filter((one) => keep.includes(one))
  }
  onDestroy(() => release())

  let cropper = $state<PhotoCropper | null>(null)

  let cuts = 0
  async function recut(): Promise<void> {
    if (source === null) return
    const mine = ++cuts
    const from = source
    cropped = true
    const made = await cut(from.url, cropAt(from.width, from.height, scale, centre))
    if (mine !== cuts) {
      URL.revokeObjectURL(made.url)
      return
    }
    release([from.url])
    owned = [...owned, made.url]
    url = made.url
    width = made.width
    height = made.height
  }

  async function take(read: ReadPicture): Promise<void> {
    release()
    owned = [read.url]
    source = { url: read.url, width: read.width, height: read.height }
    encoded = read.encoded
    scale = 1
    centre = { x: 0.5, y: 0.5 }
    void recut()
    await tick()
    cropper?.open()
  }

  const pictureMissing = $derived(url === null ? 'Please upload a screenshot.' : null)
  const tickError = $derived(
    own && hidden ? null : 'Please confirm both checkboxes before submitting.',
  )
  const nameError = $derived(placeProblem(name))
  const boxError = $derived(box === null ? 'Mark where you took the screenshot on the map.' : null)
  const explained = $derived(explanation.trim())
  const explanationError = $derived(
    explained.length > EXPLANATION_MAX ? `At most ${EXPLANATION_MAX} characters.` : null,
  )
  /** Whole enough to try in the preview: the ticks only hold back sending it. */
  const playable = $derived(pictureMissing === null && nameError === null && boxError === null)
  const lacking = $derived([
    ...(pictureMissing === null ? [] : ['a screenshot']),
    ...(nameError === null ? [] : ['a location name']),
    ...(boxError === null ? [] : ['a place on the map']),
  ])
  const unfinished = $derived(
    lacking.length === 0
      ? undefined
      : `Add ${new Intl.ListFormat('en').format(lacking)} to see the reveal.`,
  )
  const shot = $derived(pictureMissing === null && tickError === null)
  const located = $derived(nameError === null && boxError === null)
  const done = $derived(shot && located)
  const question = $derived<QuestionContent>({
    type: 'map_pin',
    mode: choice.id,
    payload: {
      prompt,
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
      // Overwritten by the server with the stored picture's name and shape.
      screenshot: (start?.screenshot as string | undefined) ?? UPLOAD_NAME,
      width: width || ACROSS * 100,
      height: height || DOWN * 100,
      ...(explained === '' ? {} : { explanation: explained }),
    },
  })

  const shown = $derived(questionPreview(question, url))

  $effect(() => onwriting?.([name]))
  $effect(() => ondraft(playable && explanationError === null ? question : undefined))
  $effect(() =>
    onprogress({
      ...(tabs ? { questionDone: shot, placeDone: located } : { questionDone: done }),
      extrasFilled: explained !== '',
      extrasValid: explanationError === null,
    }),
  )

  function save(): void {
    attempted = true
    if (!onattempt() || !done || explanationError !== null) return
    const crop =
      source === null || !cropped
        ? undefined
        : shareOf(cropAt(source.width, source.height, scale, centre), source.width, source.height)
    onsave(question, encoded ?? undefined, crop)
  }
</script>

{#snippet problem(message: string | null, show: boolean)}
  {#if show && message !== null}
    <p class="error">{message}</p>
  {/if}
{/snippet}

{#snippet screenshot()}
  {#if encoded !== null || picture === null}
    <ScreenshotUpload
      {id}
      missing={attempted ? pictureMissing : null}
      refuse={(read) =>
        croppable(read.width, read.height) ? null : 'This image is too small for a 16:9 crop.'}
      onread={(read) => void take(read)}
    >
      {#if source === null}
        <p class="note hint">You'll be able to crop it right after uploading.</p>
      {/if}
      <p class="note hint">
        PNG, JPEG, or WebP, up to 5 MB. File metadata (like timestamps) is stripped on upload. Reldo
        receives the full screenshot in case the crop needs adjusting, but players only see your
        cropped area.
      </p>
    </ScreenshotUpload>
  {/if}
  <!-- Beside tabs the preview shows it already, and the crop's button stays in sight. -->
  {#if url !== null && !tabs}
    <p class="note">Cropped photo</p>
    <div class="picture" style:aspect-ratio="{ACROSS} / {DOWN}">
      <img src={url} alt="Your screenshot" />
      <img class="dossier" src={label} alt="" />
    </div>
  {/if}
  {#if source !== null}
    <PhotoCropper bind:this={cropper} {source} bind:scale bind:centre oncut={() => void recut()} />
  {/if}
  {#if fresh}
    <fieldset class="ticks">
      <legend>Before you send it</legend>
      <label>
        <input type="checkbox" bind:checked={own} /> I took this screenshot myself in Old School RuneScape
      </label>
      <label>
        <input type="checkbox" bind:checked={hidden} />
        <span>
          I used the official OSRS client and hid my character with <code>::renderself</code>
        </span>
      </label>
      {@render problem(tickError, attempted)}
    </fieldset>
  {/if}
{/snippet}

{#snippet place()}
  <div class="field">
    <label for="{id}-place">Location name (shown at the reveal)</label>
    <input id="{id}-place" type="text" bind:value={name} />
    {@render problem(nameError, attempted)}
  </div>
  <p class="note hint">
    Mark where you took the screenshot. Upper floors count as the ground floor below; dungeons and
    caves aren't on the map.
  </p>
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

{#snippet body()}
  {@render screenshot()}
  {@render place()}
{/snippet}

{#snippet guide()}
  <PhotoGuide />
{/snippet}

{#snippet extras()}
  <div class="field">
    <label for="{id}-explanation">What gives it away?</label>
    <textarea id="{id}-explanation" rows="2" bind:value={explanation}></textarea>
    <p class="note hint">Shown at the reveal.</p>
    {@render problem(explanationError, true)}
  </div>
{/snippet}

<div class="fields">
  {#if !tabs}<h3 id="{id}-title">{choice.label}</h3>{/if}
  {#if tabs}
    {@render stepQuestion(screenshot)}
    {@render stepPlace(place)}
  {:else}
    {@render stepQuestion(body)}
  {/if}
  {@render stepDifficulty()}
  {@render stepExtras?.(extras)}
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
  {@render preview(
    url === null && content === undefined ? awaiting(shown) : shown,
    true,
    tabs && guide,
    unfinished,
  )}
</section>

<style>
  .fields,
  .preview {
    min-width: 0;
  }

  h3 {
    margin: 0 0 0.75rem;
  }

  .picture {
    position: relative;
    width: 100%;
    margin: 0.5rem 0 0.75rem;
    overflow: hidden;
    border: var(--border-width) solid var(--line);
    border-radius: min(var(--radius), 6px);
  }

  .picture img {
    display: block;
    width: 100%;
    height: 100%;
    /* The border takes the frame a hair off 16:9, which `contain` would show as thin bars. */
    object-fit: fill;
  }

  .picture .dossier {
    position: absolute;
    inset: 0;
  }

  .ticks {
    display: grid;
    gap: 0.5rem;
    margin: 0 0 0.75rem;
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: var(--radius);
  }

  .ticks label {
    display: flex;
    gap: 0.5rem;
    align-items: baseline;
  }

  .actions {
    margin-top: 1rem;
  }

  .preview > .note {
    margin: 0 0 0.5rem;
  }
</style>

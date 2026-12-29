<script lang="ts">
  /**
   * "Already in the game": the pack questions of the mode a suggestion is for, so a player
   * finds an example or sees that theirs is already asked.
   *
   * Each row is what players read while the question is open (`reports.label` on the
   * server), after what it is about where that alone tells a repeat: a verse's item, a
   * riddle's subject, a place. A random event's row shows who asks it, the NPC the player
   * picked first. A round on screenshots asks the same of every photo, so it shows the photos.
   *
   * While the search is empty the list looks for what the player is writing (`lib/alike.ts`),
   * best first, and is whole again once nothing in it is like that.
   * Pending and approved suggestions are not in the packs, so never here.
   * A question with no round may repeat any round's, so without a `mode` the list is all of
   * them, each row under its round, and stays empty until there is something to look for.
   * A mode with nothing to list, whether it is not built, not offered here or the fetch
   * failed, gets one line: the list is help, never worth an error.
   */
  import { onMount } from 'svelte'

  import { alike, indexOf } from '../../lib/alike'
  import { getEveryChoice, getReportChoices } from '../../lib/api'
  import { pictureUrl } from '../../lib/pictures'
  import { randomEventFor } from '../../lib/randomEvents'
  import { allPictured, reportModeName, type ReportChoice } from '../../lib/reports'
  import { inGameOrder, subjectOf } from '../../lib/suggestions'
  import { matches, SHOWN_MAX, words } from '../../lib/vocab'
  import NpcFace from '../NpcFace.svelte'

  let {
    mode,
    npc = '',
    written = [],
    open = false,
    onloaded = undefined,
  }: {
    /** The round to list, or null for every one of them. */
    mode: string | null
    /** The NPC picked to ask a random event's question, `''` for none yet. */
    npc?: string
    /** What the question being written says so far, each text to look for on its own. */
    written?: readonly string[]
    /** Whether it starts open. */
    open?: boolean
    /** Told the questions once they arrive, so the editor can refuse one already asked. */
    onloaded?: (rows: readonly ReportChoice[]) => void
  } = $props()

  /** What a row is under: its round in the list of them all, its asker, what it is about. */
  function headingOf(row: ReportChoice): string {
    const round = row.mode === undefined ? null : reportModeName(row.mode)
    const asker = row.random_event === undefined ? null : randomEventFor(row.random_event).name
    return [round, asker, subjectOf(row)].filter((part) => part !== null).join(' · ')
  }

  const PAGE = 24
  const uid = $props.id()
  let photos = $state(PAGE)
  let rows = $state<readonly ReportChoice[] | 'loading' | 'none'>('loading')
  let query = $state('')

  onMount(() => {
    const listing =
      mode === null
        ? getEveryChoice()
        : getReportChoices(mode).then((found) => (found.by === 'question' ? found.choices : []))
    listing.then(
      (found) => {
        rows = found.length > 0 ? found : 'none'
        if (typeof rows !== 'string') onloaded?.(rows)
      },
      () => (rows = 'none'),
    )
  })

  // Folded once per list, rather than on every keystroke.
  const indexed = $derived(
    typeof rows === 'string'
      ? []
      : rows.map((row) => ({
          row,
          label: words(row.label),
          about: words(subjectOf(row) ?? ''),
          asker: row.random_event === undefined ? [] : words(randomEventFor(row.random_event).name),
        })),
  )
  const comparable = $derived(
    indexOf(
      indexed.map((entry) => entry.row),
      (row) => `${subjectOf(row) ?? ''} ${row.label}`,
    ),
  )
  const like = $derived(words(query).length > 0 ? [] : alike(comparable, written))
  const found = $derived.by(() => {
    if (like.length > 0) return like
    const wanted = words(query)
    if (mode === null && wanted.length === 0) return []
    const hits = indexed
      .filter((entry) =>
        [entry.label, entry.about, entry.asker].some((text) => matches(text, wanted)),
      )
      .map((entry) => entry.row)
    return inGameOrder(hits, npc)
  })
</script>

{#snippet closest()}
  {#if like.length > 0}
    <p class="note">Like yours, closest first.</p>
  {/if}
{/snippet}

<details class="panel existing" aria-labelledby="{uid}-title" {open}>
  <summary><h2 id="{uid}-title">Already in the game</h2></summary>
  {#if rows === 'loading'}
    <p class="note">Fetching the list…</p>
  {:else if rows === 'none'}
    <p class="note">The game has no questions here yet.</p>
  {:else if mode !== null && allPictured(rows)}
    {@render closest()}
    <ul class="photos" aria-labelledby="{uid}-title">
      {#each found.slice(0, photos) as row, index (row.id)}
        {const subject = $derived(subjectOf(row))}
        <li>
          <img
            src={pictureUrl(row.picture)}
            alt={subject === null ? `Photo ${index + 1}` : ''}
            loading="lazy"
          />
          {#if subject !== null}<span>{subject}</span>{/if}
        </li>
      {/each}
    </ul>
    {#if found.length > photos}
      <button type="button" class="more" onclick={() => (photos += PAGE)}>
        Show more ({found.length - photos} left)
      </button>
    {/if}
  {:else}
    <input
      type="search"
      aria-label="Search the questions already in the game"
      placeholder="Search"
      bind:value={query}
    />
    {@render closest()}
    {#if found.length === 0 && mode === null && query.trim() === ''}
      <p class="note">
        {written.some((text) => text.trim() !== '')
          ? 'None like yours yet, in any round.'
          : 'Questions like yours show here as you type, from every round.'}
      </p>
    {:else if found.length === 0}
      <p class="note">None of them match.</p>
    {:else}
      <ul aria-labelledby="{uid}-title">
        {#each found.slice(0, SHOWN_MAX) as row (row.id)}
          {const heading = $derived(headingOf(row))}
          <li>
            {#if row.random_event !== undefined}
              <span class="face"><NpcFace npc={row.random_event} /></span>
            {/if}
            {#if heading !== ''}
              <span>
                <strong>{heading}</strong>
                {row.label}
              </span>
            {:else}
              {row.label}
            {/if}
          </li>
        {/each}
      </ul>
      {#if found.length > SHOWN_MAX}
        <p class="note">{found.length - SHOWN_MAX} more — keep typing to narrow the list.</p>
      {/if}
    {/if}
  {/if}
</details>

<style>
  summary {
    cursor: pointer;
  }

  summary h2 {
    display: inline;
    margin: 0;
  }

  .existing[open] summary {
    margin-bottom: 0.75rem;
  }

  input {
    width: 100%;
  }

  /* The list scrolls inside the panel, so a mode with hundreds of questions does not
     push the page out to every one of them. */
  ul {
    list-style: none;
    margin: 0.5rem 0 0;
    padding: 0;
    max-height: 60vh;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--surface-muted) var(--panel-raised);
    overscroll-behavior: contain;
    border: var(--border-width) solid var(--line);
    border-radius: min(var(--radius), 8px);
    background: var(--panel-raised);
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.4rem 0.7rem;
    overflow-wrap: anywhere;
  }

  li + li {
    border-top: var(--border-width) solid var(--line);
  }

  li strong {
    display: block;
    font-size: 0.85rem;
  }

  .face {
    flex: none;
    display: grid;
    place-items: end center;
    width: 2.4rem;
    height: 2.4rem;
    overflow: hidden;
  }

  .note {
    margin: 0.5rem 0 0;
  }

  ul.photos {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
    gap: 0.5rem;
    padding: 0.5rem;
  }

  ul.photos li {
    display: block;
    padding: 0;
    border: none;
  }

  ul.photos span {
    display: block;
    margin-top: 0.25rem;
    font-size: 0.85rem;
  }

  ul.photos img {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    object-fit: cover;
    border-radius: min(var(--radius), 6px);
    background: var(--surface-muted);
  }

  .more {
    margin-top: 0.5rem;
  }
</style>

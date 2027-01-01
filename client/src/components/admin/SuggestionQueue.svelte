<script lang="ts">
  /**
   * The operator's queue of player suggestions, in `/admin`: read one as players would see
   * it, try it and see its reveal, check it against its wiki page, edit, approve or reject it.
   *
   * The approved ones leave in a file for `make import-suggestions`. Exporting marks what
   * the file held, and once the import is merged "Mark as imported" moves exactly those to
   * Imported, where they stay and can be exported again if an import goes wrong. A question
   * for a round not built yet waits in Approved: no export includes it until the round is.
   * One sent with no round can't be approved until it has one: editing a question offers
   * the rounds that take its type, and picking one reopens the editor in it.
   *
   * Everything a player typed is drawn as text, never as markup.
   */
  import { onDestroy, untrack } from 'svelte'

  import {
    downloadJson,
    editSuggestion,
    exportSuggestions,
    getQueue,
    getSuggestionPicture,
    getWholeScreenshot,
    markImported,
    setSuggestionStatus,
    type Queue,
  } from '../../lib/admin'
  import { ApiFailure } from '../../lib/api'
  import { isHttpsLink } from '../../lib/links'
  import { npcArt } from '../../lib/npcs'
  import { screenshotAt } from '../../lib/photoCrop'
  import {
    STATUS_LABELS,
    answerOf,
    choiceOf,
    difficultyName,
    exportName,
    hasIntro,
    hasRound,
    hostOf,
    matchLine,
    modeName,
    NO_ROUND,
    placedIn,
    questionPreview,
    roundsFor,
    summary,
    takesDifficulty,
    type ItemContent,
    type QueuedSuggestion,
    type QuestionContent,
    type SuggestionBody,
    type SuggestionStatus,
  } from '../../lib/suggestions'
  import type { StoredScreenshot } from '../suggest/forms'
  import SuggestionEditor from '../suggest/SuggestionEditor.svelte'
  import TryPreview from '../suggest/TryPreview.svelte'

  let { token, onrefused }: { token: string; onrefused: () => void } = $props()

  const STATUSES: SuggestionStatus[] = ['pending', 'approved', 'rejected', 'imported']
  const KIND_LABELS = { question: 'Question', item: 'Item' } as const

  let status = $state<SuggestionStatus>('pending')
  let queue = $state<Queue | null>(null)
  let opened = $state<string | null>(null)
  let editing = $state<string | null>(null)
  /** The round the suggestion being edited is placed in, `NO_ROUND` while it has none. */
  let round = $state(NO_ROUND)
  let failure = $state<string | null>(null)
  let busy = $state(false)

  const rows = $derived(queue?.suggestions ?? [])

  /** Object URLs of the suggesters' own pictures, by suggestion, fetched as each opens. */
  let pictures = $state<Record<string, string>>({})
  /** The screenshot the photo being edited is cut from, or null for any other suggestion. */
  let whole = $state<StoredScreenshot | null>(null)
  onDestroy(() => {
    Object.values(pictures).forEach((url) => URL.revokeObjectURL(url))
    dropWhole()
  })

  function dropWhole(): void {
    if (whole !== null) URL.revokeObjectURL(whole.source.url)
    whole = null
  }

  $effect(() => {
    const row = rows.find((one) => one.id === opened)
    if (row === undefined || row.kind !== 'question') return
    if (!(row.content as QuestionContent).payload.screenshot) return
    const wanted = row.id
    if (untrack(() => pictures[wanted]) !== undefined) return
    getSuggestionPicture(token, wanted).then(
      (url) => (pictures = { ...pictures, [wanted]: url }),
      () => (failure = 'its picture did not load'),
    )
  })
  const exportable = $derived(rows.filter((row) => row.playable).length)
  const exported = $derived(rows.filter((row) => row.exported_at !== null).length)

  async function run(work: () => Promise<unknown>): Promise<void> {
    if (busy) return
    busy = true
    failure = null
    try {
      await work()
      queue = await getQueue(token, status)
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 401) onrefused()
      else failure = error instanceof ApiFailure ? error.message : 'that did not work'
    } finally {
      busy = false
    }
  }

  async function load(wanted: SuggestionStatus): Promise<void> {
    try {
      const next = await getQueue(token, wanted)
      if (status === wanted) queue = next
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 401) onrefused()
      else failure = error instanceof ApiFailure ? error.message : 'the queue did not load'
    }
  }

  $effect(() => {
    const wanted = status
    untrack(() => {
      opened = null
      editing = null
      queue = null
      void load(wanted)
    })
  })

  function move(row: QueuedSuggestion, next: 'pending' | 'approved' | 'rejected'): void {
    void run(() => setSuggestionStatus(token, row.id, next))
  }

  /** Opens the editor, a photo's with its whole screenshot in hand: a later one would reset it. */
  async function edit(row: QueuedSuggestion): Promise<void> {
    dropWhole()
    failure = null
    if (isPhoto(row)) {
      busy = true
      try {
        const source = await screenshotAt(await getWholeScreenshot(token, row.id))
        whole = { source, ...(row.crop === undefined ? {} : { crop: row.crop }) }
      } catch {
        failure = 'its whole screenshot did not load, so it cannot be cropped'
      } finally {
        busy = false
      }
      if (opened !== row.id) return
    }
    round = row.kind === 'question' ? ((row.content as QuestionContent).mode ?? NO_ROUND) : ''
    editing = row.id
  }

  function isPhoto(row: QueuedSuggestion): boolean {
    if (row.kind !== 'question') return false
    const { type, payload } = row.content as QuestionContent
    return type === 'map_pin' && payload.screenshot !== undefined
  }

  /** Lets a photo's old cut go, so the open row fetches the new one. */
  function forgetPicture(id: string): void {
    const { [id]: old, ...rest } = pictures
    if (old !== undefined) URL.revokeObjectURL(old)
    pictures = rest
  }

  /** The row as it opens in the editor: in the round picked for it, if it is a question. */
  function editedAs(row: QueuedSuggestion): SuggestionBody {
    if (row.kind !== 'question') return row
    return { ...row, content: placedIn(row.content as QuestionContent, round) }
  }

  function save(row: QueuedSuggestion, body: SuggestionBody): void {
    void run(async () => {
      await editSuggestion(token, row.id, {
        content: body.content,
        credit: body.credit,
        credit_shown: body.credit_shown,
        ...(body.crop === undefined ? {} : { crop: body.crop }),
      })
      if (body.crop !== undefined) forgetPicture(row.id)
      editing = null
    })
  }

  function download(which: 'approved' | 'imported'): void {
    void run(async () =>
      downloadJson(await exportSuggestions(token, which), exportName(which, new Date())),
    )
  }

  function imported(): void {
    void run(() => markImported(token))
  }

  function sent(iso: string): string {
    return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  }

  /** The pages to check it against; an item names none, so it is the wiki's own page for it. */
  function checksOf(row: QueuedSuggestion): string[] {
    if (row.kind === 'item') {
      const name = (row.content as ItemContent).name.replace(/ /g, '_')
      return [`https://oldschool.runescape.wiki/w/${encodeURIComponent(name)}`]
    }
    const { wiki, source_url: source } = row.content as QuestionContent
    return [wiki, source].filter((url) => url !== undefined)
  }

  function explanationOf(row: QueuedSuggestion): string | null {
    if (row.kind !== 'question') return null
    const explanation = (row.content as QuestionContent).payload.explanation
    return typeof explanation === 'string' ? explanation : null
  }

  /** Null where the round takes none; one sent without imports as medium. */
  function difficultyOf(row: QueuedSuggestion): string | null {
    if (row.kind !== 'question') return null
    const { mode, difficulty } = row.content as QuestionContent
    if (!takesDifficulty(mode ?? NO_ROUND)) return null
    return difficulty === undefined ? 'Not set, imports as Medium' : difficultyName(difficulty)
  }

  function pictureItemOf(row: QueuedSuggestion): string | null {
    return row.kind === 'question' ? ((row.content as QuestionContent).picture_item ?? null) : null
  }

  function kindLine(row: QueuedSuggestion): string {
    if (row.kind !== 'question') return KIND_LABELS[row.kind]
    const { mode } = row.content as QuestionContent
    return mode === undefined ? 'No round yet' : modeName(mode)
  }
</script>

<section class="panel" aria-labelledby="suggestions-heading">
  <div class="head">
    <h2 id="suggestions-heading">Suggestions</h2>
    <div class="tabs" role="tablist" aria-label="Status">
      {#each STATUSES as each (each)}
        <button
          type="button"
          role="tab"
          aria-selected={status === each}
          class={{ on: status === each }}
          onclick={() => (status = each)}
        >
          {STATUS_LABELS[each]}
          <span class="count">{queue?.counts[each] ?? '–'}</span>
        </button>
      {/each}
    </div>
  </div>

  {#if failure !== null}
    <div class="banner bad">{failure}</div>
  {/if}

  {#if status === 'approved' && queue !== null}
    <div class="export">
      {#if exported > 0}
        <p>
          <strong>{exported} exported.</strong> Run <code>make import-suggestions FILE=…</code>,
          merge it, then mark them imported. Anything approved since waits for the next export.
        </p>
        <div class="row">
          <button type="button" class="primary" disabled={busy} onclick={imported}>
            Mark {exported} as imported
          </button>
          <button
            type="button"
            disabled={busy || exportable === 0}
            onclick={() => download('approved')}
          >
            Export again
          </button>
        </div>
      {:else}
        <p class="note">
          Export downloads every approved suggestion whose round is playable, for
          <code>make import-suggestions</code>.
        </p>
        <button
          type="button"
          class="primary"
          disabled={busy || exportable === 0}
          onclick={() => download('approved')}
        >
          Export {exportable} approved
        </button>
      {/if}
    </div>
  {:else if status === 'imported' && rows.length > 0}
    <div class="export">
      <p class="note">Already imported. Download them again if an import has to be redone.</p>
      <button type="button" disabled={busy} onclick={() => download('imported')}>
        Export again
      </button>
    </div>
  {/if}

  {#if queue === null}
    <p class="note">Loading…</p>
  {:else if rows.length === 0}
    <p class="note">Nothing {STATUS_LABELS[status].toLowerCase()}.</p>
  {:else}
    <ul class="list">
      {#each rows as row (row.id)}
        {const choice = $derived(choiceOf(row.kind, row.content))}
        <li class={{ open: opened === row.id }}>
          <button
            type="button"
            class="summary"
            aria-expanded={opened === row.id}
            onclick={() => {
              opened = opened === row.id ? null : row.id
              editing = null
            }}
          >
            <img src={npcArt(hostOf(row.kind, row.content)).url} alt="" />
            <span class="chip">{kindLine(row)}</span>
            <span class="text">{summary(row)}</span>
            {#if hasRound(row.kind, row.content) && !row.playable}
              <span class="chip warn">Waits for its round</span>
            {/if}
            {#if row.exported_at !== null}<span class="chip ok">Exported</span>{/if}
            <span class="who">{row.credit}{row.credit_shown ? '' : ' · hidden'}</span>
            <span class="when">{sent(row.created_at)}</span>
          </button>

          {#if opened === row.id}
            <div class="detail">
              {#if editing === row.id && choice !== undefined}
                {const placed = $derived(choiceOf(row.kind, editedAs(row).content))}
                <div class="editing">
                  {#if row.kind === 'question'}
                    {const type = $derived((row.content as QuestionContent).type)}
                    {const pictured = $derived(
                      (row.content as QuestionContent).payload.screenshot !== undefined,
                    )}
                    <div class="field round">
                      <label for="round-{row.id}">Round</label>
                      <select id="round-{row.id}" bind:value={round}>
                        {#if !hasRound(row.kind, row.content)}
                          <option value={NO_ROUND}>No round yet</option>
                        {/if}
                        {#each roundsFor(type, pictured) as option (option.id)}
                          <option value={option.id}>{option.label}</option>
                        {/each}
                      </select>
                      <p class="note">
                        Picking another starts the editor afresh from what is saved.
                      </p>
                    </div>
                  {/if}
                  {#key `${round} ${pictures[row.id] ?? ''}`}
                    <SuggestionEditor
                      choice={placed ?? choice}
                      initial={editedAs(row)}
                      saveLabel="Save"
                      picture={pictures[row.id] ?? null}
                      {whole}
                      onsave={(body) => save(row, body)}
                      oncancel={() => (editing = null)}
                    />
                  {/key}
                </div>
              {:else}
                <div class="preview" aria-label="As players will see it">
                  {#if row.kind === 'question'}
                    {const content = $derived(row.content as QuestionContent)}
                    <TryPreview
                      {content}
                      question={questionPreview(content, pictures[row.id])}
                      answerable={!(
                        choiceOf(row.kind, content)?.editor === 'shadow' &&
                        content.type === 'pick_from_list'
                      )}
                    />
                  {:else}
                    <p class="item">{(row.content as ItemContent).name}</p>
                  {/if}
                </div>
                <div class="facts">
                  <dl>
                    <dt>Answer</dt>
                    <dd><strong>{answerOf(row)}</strong></dd>
                    {#if explanationOf(row) !== null}
                      <dt>Explanation</dt>
                      <dd>{explanationOf(row)}</dd>
                    {/if}
                    {#if difficultyOf(row) !== null}
                      <dt>Difficulty</dt>
                      <dd>{difficultyOf(row)}</dd>
                    {/if}
                    {#if pictureItemOf(row) !== null}
                      <dt>Item to show</dt>
                      <dd>{pictureItemOf(row)}</dd>
                    {/if}
                    <dt>Credit</dt>
                    <dd>
                      {row.credit}
                      <span class="note">
                        {row.credit_shown ? 'shown to players' : 'not shown to players'}
                      </span>
                    </dd>
                    <dt>Sent</dt>
                    <dd>{sent(row.created_at)}</dd>
                    {#if row.matches?.length}
                      <dt>Looks like</dt>
                      <dd>
                        <ul class="matches">
                          {#each row.matches as match, index (index)}
                            <li>
                              <strong>{match.score}%</strong>
                              <span class="note">
                                {match.suggestion === null ? 'In' : 'Suggested for'}
                                {match.question.mode === undefined
                                  ? 'no round yet'
                                  : modeName(match.question.mode)}
                              </span>
                              {matchLine(match.question)}
                              <strong>
                                {answerOf({ kind: 'question', content: match.question })}
                              </strong>
                            </li>
                          {/each}
                        </ul>
                      </dd>
                    {/if}
                  </dl>
                  {#each checksOf(row) as link, index (index)}
                    <p class="check">
                      <span class="note">{index === 0 ? 'Fact-check' : 'Also'}</span>
                      {#if isHttpsLink(link)}
                        <a href={link} target="_blank" rel="noopener noreferrer">{link} ↗</a>
                      {:else}
                        <span>{link}</span>
                      {/if}
                    </p>
                  {/each}
                  {#if !hasRound(row.kind, row.content)}
                    <p class="note">Edit it to pick its round before approving it.</p>
                  {:else if !hasIntro(row.kind, row.content)}
                    <p class="note">Edit it to write its intro before approving it.</p>
                  {/if}
                  {#if row.status !== 'imported'}
                    <div class="row">
                      {#if row.status !== 'approved'}
                        <button
                          type="button"
                          class="primary"
                          disabled={busy ||
                            !hasRound(row.kind, row.content) ||
                            !hasIntro(row.kind, row.content)}
                          onclick={() => move(row, 'approved')}
                        >
                          Approve
                        </button>
                      {/if}
                      <button type="button" disabled={busy} onclick={() => void edit(row)}>
                        Edit
                      </button>
                      {#if row.status !== 'rejected'}
                        <button
                          type="button"
                          class="reject"
                          disabled={busy}
                          onclick={() => move(row, 'rejected')}
                        >
                          Reject
                        </button>
                      {/if}
                      {#if row.status !== 'pending'}
                        <button type="button" disabled={busy} onclick={() => move(row, 'pending')}>
                          Back to pending
                        </button>
                      {/if}
                    </div>
                  {/if}
                </div>
              {/if}
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1rem;
  }

  .head h2 {
    margin: 0;
  }

  .tabs {
    display: inline-flex;
    border: var(--border-width) solid var(--line);
    border-radius: min(var(--radius), 8px);
    overflow: hidden;
  }

  .tabs button {
    border: none;
    border-radius: 0;
    border-right: var(--border-width) solid var(--line);
    background: var(--panel-raised);
  }

  .tabs button:last-child {
    border-right: none;
  }

  .tabs button.on {
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 600;
  }

  .count {
    margin-left: 0.35rem;
    font-variant-numeric: tabular-nums;
    opacity: 0.8;
  }

  .export {
    background: var(--panel-raised);
    border: var(--border-width) solid var(--line);
    border-radius: min(var(--radius), 8px);
    padding: 0.75rem 1rem;
    margin-bottom: 1rem;
  }

  .export p {
    margin: 0 0 0.6rem;
  }

  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    border: var(--border-width) solid var(--line);
    border-radius: min(var(--radius), 8px);
    background: var(--panel-raised);
  }

  .list li + li {
    border-top: 1px solid var(--line);
  }

  .summary {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
    border: none;
    border-radius: 0;
    background: none;
    text-align: left;
  }

  .summary img {
    flex: none;
    width: 32px;
    height: 32px;
    object-fit: contain;
    image-rendering: pixelated;
  }

  .text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chip {
    flex: none;
    font-size: 0.78rem;
    font-weight: 600;
    padding: 0.05rem 0.55rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    color: var(--muted);
    white-space: nowrap;
  }

  .chip.ok {
    border-color: var(--ok);
    color: var(--ok);
  }

  .chip.warn {
    border-color: var(--warn);
    color: var(--warn);
  }

  .who,
  .when {
    flex: none;
    font-size: 0.85rem;
    color: var(--muted);
    white-space: nowrap;
  }

  .when {
    width: 10rem;
    text-align: right;
  }

  .detail {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 1.5rem;
    padding: 1rem;
    border-top: 1px dashed var(--line);
  }

  .detail > .editing {
    grid-column: 1 / -1;
    min-width: 0;
  }

  .round select {
    max-width: 20rem;
  }

  .item {
    font-size: 1.2rem;
    font-weight: 700;
    margin: 0;
  }

  .matches {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .matches li {
    overflow-wrap: anywhere;
  }

  .matches li + li {
    margin-top: 0.3rem;
  }

  dl {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.35rem 1rem;
    margin: 0 0 1rem;
  }

  dt {
    color: var(--muted);
    font-size: 0.9rem;
  }

  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .check {
    display: grid;
    gap: 0.2rem;
    padding: 0.6rem 0.8rem;
    margin: 0 0 1rem;
    border: var(--border-width) solid var(--line);
    border-radius: min(var(--radius), 8px);
    background: var(--panel);
  }

  .check a {
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .reject {
    border-color: var(--bad);
    color: var(--bad);
  }
</style>

<script lang="ts">
  /**
   * `/suggest`: a question, an examine line or an item for the packs, sent to the
   * operator's queue (`lib/suggestions.ts`). Each card's editor has an address of its own,
   * so the browser's Back returns to the cards.
   *
   * Only for a browser that has finished a game, as Home's link is. Before any field the
   * page asks the server how many suggestions this address has left this hour, so a
   * player at the limit is told before writing a question rather than after. Built for a
   * computer: writing a question is desk work, not something done at the pub table. So the
   * editor takes more than the page's width there, with its preview beside it. A place on the map is offered only once this server's map has loaded.
   */
  import { onMount, untrack } from 'svelte'
  import { hero, heroes } from 'virtual:branding'

  import ExistingQuestions from '../components/suggest/ExistingQuestions.svelte'
  import SuggestionEditor from '../components/suggest/SuggestionEditor.svelte'
  import { ApiFailure, getSuggestionAllowance, sendSuggestion } from '../lib/api'
  import { tilesLoad } from '../lib/map'
  import { HOUSE } from '../lib/modes'
  import { npcArt } from '../lib/npcs'
  import type { PinTarget } from '../lib/pins'
  import {
    CHOICES,
    choiceAt,
    choicePath,
    existingMode,
    maySuggest,
    needsMap,
    retryIn,
    type Choice,
    type SimilarMatch,
    type SuggestionBody,
  } from '../lib/suggestions'
  import { routeIn, routeOut } from '../lib/routeFade'
  import { SUGGEST_PATH } from '../lib/suggestPath'
  import { watchTheme } from '../lib/theme'

  let {
    card,
    navigate,
  }: {
    /** The slug of the card whose editor the address opens, null on the cards. */
    card: string | null
    navigate: (to: string) => void
  } = $props()

  const allowed = maySuggest()
  // The card for the inn's own host shows the selfhoster's hero, as Home does, else the boar.
  let theme = $state('')
  const heroArt = $derived(heroes[theme] ?? hero)
  onMount(() => watchTheme((current) => (theme = current)))
  let view = $state<'checking' | 'pick' | 'write' | 'sending' | 'sent' | 'limited'>('checking')
  let retryAt = $state<string | null>(null)
  let failure = $state<string | null>(null)
  /** Remounts the editor for a fresh form of the same kind after "Suggest another". */
  let round = $state(0)
  /** Who asks the random event being written, so the list starts with theirs. */
  let asker = $state('')
  /** What is typed so far, which the list looks for while its search is empty. */
  let written = $state<readonly string[]>([])
  /** The shadows' labels in Who's That NPC?: the NPCs on the list, already asked about. */
  let asked = $state<readonly string[]>([])
  /** A map round's places already in the game, for its picker; undefined while not known. */
  let placed = $state<readonly PinTarget[] | undefined>()
  let mapped = $state(false)
  const offered = $derived(CHOICES.filter((option) => mapped || !needsMap(option)))
  const choice = $derived(choiceAt(card, offered))

  async function allowanceLeft(): Promise<boolean> {
    try {
      const allowance = await getSuggestionAllowance()
      retryAt = allowance.retry_at
      return allowance.left > 0
    } catch {
      // The send will say so if it really is over; a failed check is no reason to stop.
      return true
    }
  }

  async function checkAllowance(): Promise<boolean> {
    const left = await allowanceLeft()
    if (!left) view = 'limited'
    return left
  }

  function limitText(): string {
    return `Reldo can only read so many suggestions per hour! Try again ${retryIn(retryAt, Date.now())}.`
  }

  onMount(() => {
    if (!allowed) return
    const tiles = tilesLoad().then((found) => (mapped = found))
    // The cards wait for the map, or its rounds would pop in among them. So does a link to one
    // of those rounds, which would open on the cards and then jump.
    const linked = choiceAt(card, CHOICES)
    const waits = linked === null || needsMap(linked)
    void Promise.all([checkAllowance(), waits ? tiles : null]).then(([ok]) => {
      if (ok) view = choice === null ? 'pick' : 'write'
    })
  })

  // Back and Forward change the card as well as the cards do, so each card starts afresh here.
  $effect.pre(() => {
    const opened = choice
    untrack(() => {
      asked = []
      placed = undefined
      written = []
      failure = null
      if (view === 'pick' || view === 'write' || view === 'sent') {
        view = opened === null ? 'pick' : 'write'
      }
    })
  })

  function pick(next: Choice): void {
    navigate(choicePath(next))
  }

  function toCards(): void {
    navigate(SUGGEST_PATH)
  }

  async function send(body: SuggestionBody): Promise<void> {
    if (view === 'sending') return
    view = 'sending'
    failure = null
    try {
      await sendSuggestion(body)
      view = 'sent'
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 429) {
        // The form stays, with what they wrote, to send once the hour is over.
        await allowanceLeft()
        failure = limitText()
      } else {
        failure =
          error instanceof ApiFailure
            ? error.message
            : "Couldn't send your suggestion. Please try again."
      }
      view = 'write'
    }
  }

  async function another(): Promise<void> {
    round += 1
    if (await checkAllowance()) view = choice === null ? 'pick' : 'write'
  }
</script>

{#if !allowed}
  <section class="panel">
    <h1>Suggest a question</h1>
    <p>Play a game first, then come back here to suggest questions.</p>
    <div class="row">
      <button type="button" class="primary" onclick={() => navigate('/create')}>
        Create a room
      </button>
      <button type="button" onclick={() => navigate('/how-to-play')}>How to play</button>
      <button type="button" onclick={() => navigate('/')}>Home</button>
    </div>
  </section>
{:else if view === 'checking'}
  <section class="panel">
    <h1>Suggest a question</h1>
    <p class="note">Checking with Reldo…</p>
  </section>
{:else if view === 'limited'}
  <section class="panel">
    <h1>Suggest a question</h1>
    <p>{limitText()}</p>
    <button type="button" onclick={() => navigate('/')}>Home</button>
  </section>
{:else if view === 'sent'}
  <section class="panel">
    <h1>Thanks, it's on Reldo's desk</h1>
    <p>
      Every suggestion is reviewed, and approved ones are added in a future update. Since there are
      no accounts, you won't get a reply — keep an eye out for yours in-game!
    </p>
    <div class="row">
      <button type="button" class="primary" onclick={() => void another()}>Suggest another</button>
      <button type="button" onclick={() => navigate('/')}>Home</button>
    </div>
  </section>
{:else}
  {#if failure !== null}
    <div class="banner bad">{failure}</div>
  {/if}
  <div class="swap">
    {#if choice === null}
      <section class="panel" in:routeIn out:routeOut>
        <h1>Suggest a question</h1>
        <p class="note">
          Player-submitted questions are reviewed by Reldo before being added to the game.
        </p>
        <h2>What would you like to suggest?</h2>
        <ul class="choices">
          {#each offered as option (option.id)}
            {const art = $derived(
              option.host === HOUSE.id && heroArt !== null
                ? { url: heroArt, cut: 'hero' }
                : npcArt(option.host),
            )}
            <li>
              <button type="button" class="choice" onclick={() => pick(option)}>
                <img src={art.url} alt="" class={art.cut} />
                <span>
                  <strong>{option.label}</strong>
                  <span class="note">{option.hint}</span>
                </span>
              </button>
            </li>
          {/each}
        </ul>
      </section>
    {:else}
      {const mode = $derived(existingMode(choice))}
      {const asks = $derived(choice.kind === 'question')}
      <section class={['panel', { wide: asks }]} in:routeIn out:routeOut>
        <div class="head">
          <h1>{asks ? `Suggest a question: ${choice.label}` : 'Suggest an item'}</h1>
          <button type="button" class="link" onclick={toCards}>← All suggestion types</button>
        </div>
        {#snippet existing(matches: readonly SimilarMatch[] | null)}
          <ExistingQuestions
            {mode}
            npc={asker}
            {written}
            {matches}
            onloaded={(rows) => {
              asked = rows.filter((row) => row.npc !== undefined).map((row) => row.label)
              placed = rows.flatMap((row) => row.places ?? [])
            }}
          />
        {/snippet}
        {#key `${choice.id}:${round}`}
          <SuggestionEditor
            {choice}
            {asked}
            {placed}
            hero={heroArt}
            saveLabel={view === 'sending' ? 'Sending…' : 'Send to Reldo'}
            existing={asks ? existing : undefined}
            onnpc={(npc) => (asker = npc)}
            onwriting={(texts) => (written = texts)}
            onsave={(body) => void send(body)}
            oncancel={toCards}
          />
        {/key}
      </section>
    {/if}
  </div>
{/if}

<style>
  .swap {
    display: grid;
  }

  .swap > :global(*) {
    grid-area: 1 / 1;
    min-width: 0;
  }

  h1 {
    margin-top: 0;
  }

  .choices {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    /* As many columns as keep a card's hint readable: one on a phone, three on a computer. */
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr));
    gap: 0.75rem;
  }

  .choice {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
    height: 100%;
    text-align: left;
    background: var(--panel-raised);
  }

  .choice img {
    flex: none;
    width: 48px;
    height: 48px;
    object-fit: contain;
    image-rendering: pixelated;
  }

  /* Hosts face the scroll from its left; a render faces the other way (lib/npcs.ts). */
  .choice img.render {
    transform: scaleX(-1);
    object-fit: cover;
    object-position: top;
  }

  .choice strong {
    display: block;
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.25rem 1rem;
    margin-bottom: 0.75rem;
  }

  .head h1 {
    margin-bottom: 0;
  }

  /* A step and its preview side by side need more than the page's width, centred on it. */
  @media (min-width: 70rem) {
    .wide {
      --writing: min(86rem, 100vw - 3rem);
      width: var(--writing);
      margin-inline: calc((100% - var(--writing)) / 2);
    }
  }
</style>

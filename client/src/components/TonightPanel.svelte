<script lang="ts">
  /**
   * The host's Tonight's game panel, the same with the doors shut and open: the hosts and
   * their running order, the house rules and the random events, a tab each. Every tab stays
   * mounted and only hides, so nothing set on one is lost by moving to another, a question
   * half written included.
   *
   * A game mode is a round, presented by its host. Ticking three hosts makes a three-round
   * game, and each round carries its own question count. The default and the range it is
   * held to come from `GET /api/modes`, which is the server's own mode registry, so the
   * panel never invents a number the server would refuse. How long a question lasts is not
   * the host's to set per round: each question's type says, and the room's one pace scales
   * every one of them.
   *
   * The hosts stand in Home's groups (`ModeRoster`), the same order every visit. Beside
   * them the face last hovered or tapped is told in full; on a phone, where nothing fits
   * beside, a strip at the foot of the screen says what the last tap did instead.
   *
   * "Pick for me" asks how many modes. It ticks that many faces at random for the host to
   * adjust. In a room with surprise rounds it can keep them a surprise instead: the faces
   * fold away and only the number is sent, so the server draws the modes at the start and
   * not even the host's browser knows them. Their lengths are unknown here, so the events
   * are counted as the shortest draw would have them.
   *
   * `/api/modes` lists `custom` and `random_event` too, with no round length: their questions
   * are never a round but random events, so the panel offers every mode but those two. How
   * often they come is the host's one choice about events. The host's own questions
   * (`CustomQuestions`) each take one of those events.
   *
   * `onchange` hears each edit, and `settings` is what the room holds: a change there that
   * this panel did not send is another admin's, and takes over. The same game told again, as
   * a join does, leaves an edit on its way alone; a `welcome` or a refusal does not.
   */
  import { onMount, untrack } from 'svelte'
  import { get } from 'svelte/store'

  import { ApiFailure, type ModeBounds, type ModePacing } from '../lib/api'
  import { eventSlots, overCap, type HostQuestion } from '../lib/customQuestions'
  import { minutes, plannedSeconds } from '../lib/duration'
  import { loadModes } from '../lib/howToPlay'
  import { UPCOMING_MODES } from '../lib/modes'
  import {
    EVENT_EVERY,
    type Difficulty,
    type EventFrequency,
    type ModeSettings,
    type Pace,
  } from '../lib/protocol'
  import { tonightKey, type TonightSettings } from '../lib/gameSetup'
  import { requestsSettled } from '../lib/stores'
  import CustomQuestions from './CustomQuestions.svelte'
  import HouseRules from './HouseRules.svelte'
  import ModeRoster from './ModeRoster.svelte'
  import PickForMe from './PickForMe.svelte'
  import RandomEvents from './RandomEvents.svelte'
  import RosterHostCard from './RosterHostCard.svelte'
  import RoundList from './RoundList.svelte'
  import RoundToast from './RoundToast.svelte'

  /** The server's cap on a room, over every round. `NewRoomSettings` checks the same. */
  const MAX_QUESTIONS = 100

  const TABS = [
    { id: 'rounds', label: 'Rounds' },
    { id: 'rules', label: 'House rules' },
    { id: 'events', label: 'Random events and custom questions' },
  ] as const

  type Tab = (typeof TABS)[number]['id']

  let {
    settings = null,
    hidden,
    own = true,
    teams = false,
    onchange,
    onquestions,
    onproblems,
  }: {
    /** What the game is set to now; null is a new one, with nothing picked. */
    settings?: TonightSettings | null
    /** The room hides its rounds, which is what lets Pick for me keep them a surprise. */
    hidden: boolean
    /** This browser holds the host's question bank. */
    own?: boolean
    /** A team game, which never deals items. */
    teams?: boolean
    onchange: (settings: TonightSettings) => void
    /** The questions ticked, after a change; a new panel has said nothing yet. */
    onquestions: (questions: HostQuestion[]) => void
    /** What stops the doors opening, and what stops the game starting, in words. */
    onproblems: (open: string | null, start: string | null) => void
  } = $props()

  const id = $props.id()

  let pace = $state<Pace>('run')
  let difficulty = $state<Difficulty>('mixed')
  let standingsSeconds = $state(10)
  let frequency = $state<EventFrequency>('default')
  let modeOrder = $state<'listed' | 'random'>('random')
  let closeWhenAllAnswered = $state(true)
  let nameWrongAnswers = $state(true)
  let items = $state(true)
  /** The server draws the rounds unseen, rather than the host picking them. */
  // A room that stops hiding its rounds cannot keep them a surprise, so any change of
  // `hidden` clears it; it is only ever set while hidden.
  let surprise = $derived.by(() => {
    void hidden
    return false
  })
  let randomCount = $state(4)
  let pickingForMe = $state(false)
  /** The rounds, in the order they will play: one per mode, and the list is the order. */
  let rounds = $state<ModeSettings[]>([])
  let customQuestions = $state<HostQuestion[]>([])
  /** A question open in the editor, unsaved: leaving now would lose it. */
  let editingQuestion = $state(false)

  let tab = $state<Tab>('rounds')

  /** What the server will play and what it will accept for each, or null until it says. */
  let pacing = $state<ModePacing[] | null>(null)
  let pacingFailure = $state<string | null>(null)

  const roundModes = $derived(pacing?.filter((mode) => mode.questions !== null) ?? [])
  const playable = $derived(roundModes.map((mode) => mode.id))
  const tickedModes = $derived(rounds.map((round) => round.mode))

  /** The panel's width, which says whether the host card fits beside the roster. */
  let width = $state(0)
  /** One column, as the `.rounds` container query lays it out on a phone. */
  const narrow = $derived(width > 0 && width <= 36 * 16)
  /** The face on the host card: the last hovered or tapped, else the first. */
  let shown = $state<string | null>(null)
  /** What the last tap on the roster did, for the phone's strip, and where to undo it to. */
  let last = $state<{ mode: string; added: boolean; at: number } | null>(null)
  const bounds = $derived(
    Object.fromEntries(roundModes.map((mode) => [mode.id, mode.questions])) as Record<
      string,
      ModeBounds
    >,
  )
  const cardMode = $derived(shown ?? playable[0] ?? UPCOMING_MODES[0]?.id ?? null)
  /** At most every mode there is to draw, and at least one. */
  const randomMax = $derived(Math.max(1, roundModes.length))
  const randomRounds = $derived(Math.min(randomCount, randomMax))
  /** The shortest rounds a surprise could draw: the events counted are the fewest it gets. */
  const shortestDraw = $derived(
    roundModes
      .map((mode) => mode.questions?.default ?? 1)
      .sort((a, b) => a - b)
      .slice(0, randomRounds),
  )
  const lengths = $derived(surprise ? shortestDraw : rounds.map((round) => round.questions))
  const questionCount = $derived(lengths.reduce((total, length) => total + length, 0))
  /**
   * The events the room adds to that, counted as the server counts them (`eventSlots`).
   * They are questions the room will play, so they are in the total and under the cap.
   */
  const eventCount = $derived(eventSlots(lengths, EVENT_EVERY[frequency]))
  const totalCount = $derived(questionCount + eventCount)
  const eventsAtMore = $derived(eventSlots(lengths, EVENT_EVERY.more))
  const typical = $derived<Record<string, number | null>>(
    Object.fromEntries((pacing ?? []).map((mode) => [mode.id, mode.seconds?.[pace] ?? null])),
  )
  /** A surprise's rounds are unknown here, so each counts as an average offered round. */
  const averageRound = $derived.by(() => {
    const known = roundModes.flatMap((mode) => typical[mode.id] ?? [])
    return known.length === 0 ? 0 : known.reduce((total, s) => total + s, 0) / known.length
  })
  const duration = $derived(
    minutes(
      plannedSeconds(
        surprise
          ? lengths.map((questions) => ({ questions, seconds: averageRound }))
          : rounds.map((round) => ({
              questions: round.questions,
              seconds: typical[round.mode] ?? 0,
            })),
        eventCount,
        typical.random_event ?? averageRound,
        standingsSeconds,
        nameWrongAnswers,
      ),
    ),
  )
  const picked = $derived(surprise || rounds.length > 0)
  const tooManyOwn = $derived(overCap(customQuestions.length, eventCount, frequency, eventsAtMore))
  /** What must be settled before this game leaves the browser, in words. */
  const problem = $derived(
    !surprise && totalCount > MAX_QUESTIONS
      ? `${totalCount} questions is over the ${MAX_QUESTIONS}-question limit.`
      : editingQuestion
        ? "Finish or cancel the question you're writing first."
        : null,
  )
  const roundsWord = $derived(
    surprise
      ? `${randomRounds} surprise round${randomRounds === 1 ? '' : 's'}`
      : `${rounds.length} round${rounds.length === 1 ? '' : 's'}`,
  )
  /** What the game adds up to, or null with nothing picked. */
  const summary = $derived(
    !picked
      ? null
      : `${roundsWord} · ${surprise ? 'at least ' : ''}${totalCount} question${totalCount === 1 ? '' : 's'} · ${duration}`,
  )
  /** The summary beside the tag chips: the Running order beside it already counts the questions. */
  const rosterSummary = $derived(summary === null ? null : `${roundsWord} · ${duration}`)
  const tally = $derived(
    `${questionCount} question${questionCount === 1 ? '' : 's'} in the rounds` +
      (eventCount > 0 ? `, plus ${eventCount} random event${eventCount === 1 ? '' : 's'}.` : '.'),
  )
  const built = $derived<TonightSettings>({
    items,
    ...(surprise ? { surprise_modes: randomRounds } : { modes: rounds }),
    mode_order: surprise ? 'random' : modeOrder,
    random_event_frequency: frequency,
    pace,
    difficulty,
    standings_seconds: standingsSeconds,
    close_when_all_answered: closeWhenAllAnswered,
    name_wrong_answers: nameWrongAnswers,
  })

  /** The game as last heard from or told to the room, so neither echoes the other. */
  let known = ''
  /** Edited to, in order, and not heard back yet: hearing one is no news, whatever was edited since. */
  let sent: string[] = []
  /** The game as the room last told it. Every join tells it again, which is no news either. */
  let heard = ''
  /** `$requestsSettled` then: once that moves, an edit was refused or lost, and the room is right. */
  let heardAt = get(requestsSettled)

  function take(from: TonightSettings): void {
    const drawn = from.surprise_modes ?? 0
    surprise = hidden && drawn > 0
    if (drawn > 0) randomCount = drawn
    rounds = from.modes ?? []
    modeOrder = from.mode_order
    frequency = from.random_event_frequency
    pace = from.pace
    difficulty = from.difficulty
    standingsSeconds = from.standings_seconds
    closeWhenAllAnswered = from.close_when_all_answered
    nameWrongAnswers = from.name_wrong_answers
    items = from.items
    known = tonightKey(from)
  }

  // Seeded once, before the effects below can read it as an edit.
  // svelte-ignore state_referenced_locally
  if (settings !== null) {
    take(settings)
    heard = tonightKey(settings)
  }
  known = untrack(() => tonightKey(built))

  $effect(() => {
    const from = settings
    if (from === null) return
    const key = tonightKey(from)
    const again = key === heard && $requestsSettled === heardAt
    if ($requestsSettled !== heardAt) sent = []
    heard = key
    heardAt = $requestsSettled
    const echo = sent.indexOf(key)
    // The edits before it never went out, or were heard already.
    sent = sent.slice(echo + 1)
    if (echo >= 0 || again || key === known) return
    // An edit still on its way out lands on top of this, so its echo is news.
    sent = []
    untrack(() => take(from))
  })

  $effect(() => {
    const next = $state.snapshot(built) as TonightSettings
    const key = tonightKey(next)
    if (key === known) return
    known = key
    sent.push(key)
    untrack(() => onchange(next))
  })

  let spoken: string | null = null
  $effect(() => {
    const questions = $state.snapshot(customQuestions) as HostQuestion[]
    const key = JSON.stringify(questions)
    const first = spoken === null
    const same = key === spoken
    spoken = key
    if (!first && !same) untrack(() => onquestions(questions))
  })

  $effect(() => {
    onproblems(problem, problem ?? (picked ? tooManyOwn : null))
  })

  onMount(() => {
    void loadModes().then(
      (modes) => (pacing = modes),
      (error: unknown) =>
        (pacingFailure =
          error instanceof ApiFailure ? error.message : "Couldn't reach the server."),
    )
  })

  /** A round of `mode` at that mode's own length, which is what ticking it gives you. */
  function roundFor(mode: ModePacing): ModeSettings {
    return { mode: mode.id, questions: mode.questions?.default ?? 1 }
  }

  function toggle(id: string, on: boolean): void {
    const mode = roundModes.find((entry) => entry.id === id)
    if (mode === undefined) return
    const at = rounds.findIndex((round) => round.mode === id)
    // Click order, deliberately: the list is the running order, so a mode ticked last
    // plays last, until the host moves it or hands the order to `random`.
    rounds = on ? [...rounds, roundFor(mode)] : rounds.filter((round) => round.mode !== id)
    shown = id
    last = { mode: id, added: on, at: on ? rounds.length - 1 : at }
  }

  /** Take the last tap back, a removed round returning to where it stood in the order. */
  function undo(): void {
    if (last === null) return
    const { mode, added, at } = last
    last = null
    const entry = roundModes.find((one) => one.id === mode)
    if (added) rounds = rounds.filter((round) => round.mode !== mode)
    else if (entry !== undefined && !rounds.some((round) => round.mode === mode)) {
      rounds = [...rounds.slice(0, at), roundFor(entry), ...rounds.slice(at)]
    }
  }

  /** Draw `count` modes for the server to keep secret, or tick that many in place of the ticked. */
  function pickForMe(count: number, secret: boolean): void {
    pickingForMe = false
    randomCount = count
    surprise = hidden && secret
    tab = 'rounds'
    if (secret) return
    const shuffled = [...roundModes]
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!]
    }
    rounds = shuffled.slice(0, count).map(roundFor)
  }
</script>

<section class="panel tonight" aria-labelledby="{id}-title" bind:clientWidth={width}>
  <div class="head">
    <div class="title">
      <h2 id="{id}-title">Tonight's game</h2>
      <!-- Beside the roster on a wide panel: here its changing width moved the tabs. -->
      {#if narrow && summary !== null}<p class="sum">{summary}</p>{/if}
    </div>
    <div class="tabs" role="tablist" aria-label="Tonight's settings">
      {#each TABS as one, index (one.id)}
        <button
          type="button"
          role="tab"
          id="{id}-{one.id}"
          aria-selected={tab === one.id}
          aria-controls="{id}-{one.id}-panel"
          onclick={() => (tab = one.id)}
        >
          {index + 1} · {one.label}
        </button>
      {/each}
    </div>
  </div>

  {#if problem !== null}
    <p class="problem">{problem}</p>
  {/if}

  <div
    class="pane rounds"
    role="tabpanel"
    id="{id}-rounds-panel"
    aria-labelledby="{id}-rounds"
    hidden={tab !== 'rounds'}
  >
    <div class="hosts">
      {#if pacingFailure !== null}
        <p class="error">{pacingFailure}</p>
      {:else if pacing === null}
        <p class="note">Loading game modes…</p>
      {:else if surprise}
        {#if !narrow && summary !== null}<p class="sum">{summary}</p>{/if}
        <p class="count">{roundsWord}, drawn when the game starts</p>
        <p class="note">Nobody sees the rounds — not even you — until each one starts.</p>
        <button type="button" onclick={() => (surprise = false)}>Choose the rounds instead</button>
      {:else}
        <ModeRoster
          {playable}
          picked={tickedModes}
          shown={narrow ? null : shown}
          aside={narrow ? null : rosterSummary}
          ontoggle={toggle}
          onshow={(mode) => (shown = mode)}
        />
      {/if}
    </div>
    <div class="side">
      {#if !narrow && !surprise && pacing !== null && cardMode !== null}
        <RosterHostCard mode={cardMode} soon={!playable.includes(cardMode)} />
      {/if}
      <button
        type="button"
        class="pick"
        onclick={() => (pickingForMe = true)}
        disabled={roundModes.length === 0}
      >
        Pick for me
      </button>
      <RoundList
        bind:rounds
        bind:order={modeOrder}
        {bounds}
        surprise={surprise ? randomRounds : null}
        {tally}
      />
    </div>
  </div>

  <div
    class="pane"
    role="tabpanel"
    id="{id}-rules-panel"
    aria-labelledby="{id}-rules"
    hidden={tab !== 'rules'}
  >
    {@render paneSum()}
    <HouseRules
      bind:pace
      bind:difficulty
      bind:standingsSeconds
      bind:closeWhenAllAnswered
      bind:nameWrongAnswers
      bind:items
      {teams}
    />
  </div>

  <div
    class="pane"
    role="tabpanel"
    id="{id}-events-panel"
    aria-labelledby="{id}-events"
    hidden={tab !== 'events'}
  >
    {@render paneSum()}
    <RandomEvents
      bind:frequency
      slots={eventCount}
      atLeast={surprise}
      own={own ? customQuestions : []}
    />
    {#if own}
      <CustomQuestions
        bind:questions={customQuestions}
        bind:editing={editingQuestion}
        slots={eventCount}
        {frequency}
        atMore={eventsAtMore}
      />
    {/if}
  </div>
</section>

{#snippet paneSum()}
  {#if !narrow && summary !== null}<p class="sum pane-sum">{summary}</p>{/if}
{/snippet}

{#if narrow && last !== null && tab === 'rounds' && !surprise}
  <RoundToast mode={last.mode} added={last.added} onundo={undo} onclose={() => (last = null)} />
{/if}

{#if pickingForMe}
  <PickForMe
    count={randomCount}
    max={randomMax}
    {surprise}
    canHide={hidden}
    onPick={pickForMe}
    onCancel={() => (pickingForMe = false)}
  />
{/if}

<style>
  /* A code is a sheet of two lines, which leaves the room to the panel. */
  :global(.frame:has(.tonight)) {
    --scroll-lines: 2;
  }

  /* The panel takes what the room has left, so the stage never scrolls around it: it runs
     from the room's stage down through everything that holds this panel. */
  :global(.fitted .stage-in:has(.tonight)),
  :global(.fitted .stage-in :has(.tonight)) {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    width: 100%;
    margin-bottom: 0;
  }

  /* The host's dialogue box and sheet share a row, which leaves the height to the panel. */
  :global(.fitted .stage.stage:has(.tonight)) {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: auto minmax(0, 1fr);
    column-gap: 1rem;
    align-items: stretch;
  }

  :global(.fitted .stage.stage:has(.tonight) > .under) {
    grid-column: 1 / -1;
  }

  /* As tall as the sheet beside it, so the row ends level. */
  :global(.fitted .stage.stage:has(.tonight) > .speaker .bubble) {
    height: 100%;
    align-content: center;
  }

  /* Half the column, so the sheet's words come down from the size a whole one can take. */
  :global(.fitted .stage.stage:has(.tonight) > .stage-row) {
    --scroll-text: 1.15;
  }

  .tonight {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-bottom: 0;
    container-type: inline-size;
  }

  :global(.fitted) .tonight {
    flex: 1;
    min-height: 0;
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 1.5rem;
  }

  .head h2 {
    margin: 0;
    font-size: 1.1rem;
  }

  .sum {
    margin: 0;
    color: var(--muted);
    font-size: 0.85rem;
  }

  /* Where the Rounds tab has it, at the end of the chips' row. */
  .pane-sum {
    text-align: right;
    line-height: 2rem;
  }

  .tabs {
    flex: 1 1 18rem;
    display: flex;
    gap: 0.4rem;
  }

  .tabs button {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    padding: 0 0 0.2rem;
    border: 0;
    background: none;
    font: inherit;
    font-size: 0.8rem;
    font-weight: 700;
    text-align: left;
    color: var(--muted);
    cursor: pointer;
  }

  .tabs button::before {
    content: '';
    align-self: stretch;
    height: 5px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--line) 40%, var(--panel));
  }

  .tabs [aria-selected='true']::before {
    background: var(--accent);
  }

  .tabs [aria-selected='true'],
  .tabs button:hover {
    color: var(--ink);
  }

  .problem {
    margin: 0;
    color: var(--bad);
    font-size: 0.9rem;
  }

  .pane {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: thin;
    padding-top: 0.25rem;
  }

  .pane[hidden] {
    display: none;
  }

  /* Hosts on the left, what they add up to on the right, staying while the hosts scroll. */
  .rounds {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 17rem;
    gap: 1rem;
    align-items: start;
  }

  .side {
    position: sticky;
    top: 0;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .pick {
    min-height: 2.5rem;
  }

  /* One column on a phone, with Pick for me over the hosts it picks from. */
  @container (max-width: 36rem) {
    .rounds {
      grid-template-columns: minmax(0, 1fr);
    }

    .side {
      display: contents;
    }

    .pick {
      order: -1;
    }

    /* The three stay on one row, smaller: the long last name takes two lines in its tab. */
    .tabs button {
      white-space: nowrap;
      font-size: 0.75rem;
    }

    .tabs button:last-child {
      min-width: 0;
      white-space: normal;
    }
  }

  .count {
    margin: 0;
    font-weight: 700;
  }

  /* What a tab holds is already on this panel, so it brings no panel of its own. */
  .pane :global(.panel) {
    margin: 0 0 1rem;
    padding: 0;
    background: none;
    border: none;
    box-shadow: none;
  }
</style>

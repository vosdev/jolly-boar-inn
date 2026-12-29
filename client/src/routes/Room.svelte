<script lang="ts">
  /**
   * `/r/:code` for a browser that has a session: open the socket, let `stores.ts` hold
   * what comes back, and pick a screen from it.
   *
   * The screen is a state machine over `room.status` and, inside `playing`,
   * `room.phase` — the same two fields the server's own `Room` carries, kept in step by
   * `stores.ts` as frames arrive:
   *
   *   lobby ─ start_game ─▶ playing/splash ─ question_open ─▶ playing/open ─┐
   *                              ▲                 ▲                        │
   *                              │                 │        question_closed │
   *                              │                 │                        ▼
   *                              └── room_updated ─┴─── question_open ── playing/reveal
   *                                  (a new round) │                         │   │
   *                                                │            room_updated │   │
   *                                                │                         ▼   │
   *                                                └──── question_open ── playing/standings
   *                                                                              │
   *   finished ◀───────────────── game_finished ─────────────────────────────────┘
   *
   * The splash comes round before each round's first question and before no other, so a
   * random event, which is a question inside a round, never gets one and neither does the
   * question after it. The event draws its own announcement instead: `RandomEvent`, the NPC
   * and their question, with the answers held back until `answerable_at`. Its reveal hands
   * the stage back to the host as it ends. The standings
   * follow every round but the last, whatever the splash does, and only between
   * rounds: inside one, there is no board under the reveal, and the last round's
   * standings are the final screen, the same hiscores with a ceremony before them.
   *
   * `playing` with no question and nothing revealed is the gap between a reveal ending
   * and the next question opening. It is a frame or two wide in practice, and after a
   * restart it is however long the recovery reveal has left, so it gets a screen
   * of its own rather than a blank panel. A phase this build does not know lands there
   * too, which is how a build from before `standings` existed rides one out.
   *
   * Every screen with a stage shares one (`lib/sharedStage.svelte.ts`), drawn after the
   * screens, so it moves from screen to screen rather than each screen putting up its own.
   *
   * The room is a frame (`lib/roomFit.ts`): the stage on the left and the table column on
   * the right, laid out at one size and scaled to the window, or stacked on a phone. What a
   * screen puts at the table it hands over with `AtTable`. The top bar says where the night
   * is (`lib/barWhere.ts`), and an admin's Host menu there holds what the phase lets
   * them do (`lib/hostMenu.ts`). The TV keeps its own view and has no frame. A daily room is
   * alone at its table, so it has no column: the stage stands in the middle, as on a final.
   *
   * A screen reader hears the changes through one polite live region that stays mounted
   * for the whole visit, because a region inserted already filled is often never read: a
   * question opening, or who interrupts with a random event, the verdict on it, and a
   * lost connection. Focus moves to the
   * question's heading as it opens, since the answer just pressed is disabled or gone and
   * would otherwise drop focus back to the top of the page. The tab's title names the
   * screen.
   */
  import { onMount, tick, untrack } from 'svelte'
  import { siteName } from 'virtual:branding'

  import Connecting from '../components/Connecting.svelte'
  import ConfirmDialog from '../components/ConfirmDialog.svelte'
  import EmoteButton from '../components/EmoteButton.svelte'
  import ErrorBanner from '../components/ErrorBanner.svelte'
  import FinalStandings from '../components/FinalStandings.svelte'
  import AtTable from '../components/AtTable.svelte'
  import Lobby from '../components/Lobby.svelte'
  import RoomFrame from '../components/RoomFrame.svelte'
  import QuestionStage from '../components/QuestionStage.svelte'
  import QuestionTable from '../components/QuestionTable.svelte'
  import RevealTally from '../components/RevealTally.svelte'
  import Standings from '../components/Standings.svelte'
  import Splash from '../components/Splash.svelte'
  import SoundChip from '../components/SoundChip.svelte'
  import SharedStageView from '../components/stage/SharedStageView.svelte'
  import { barWhere, whereOf } from '../lib/barWhere'
  import { canEmote, type EmoteId } from '../lib/emotes'
  import { BOOK, itemPoints } from '../lib/heldItems'
  import { hostMenu, type HostAction } from '../lib/hostMenu'
  import { historyPath, latestPastGame } from '../lib/history'
  import { answersOnly } from '../lib/tv'
  import { measureRoom, watchRoomSize } from '../lib/roomFit'
  import type { Onward } from '../lib/onward'
  import { petOf } from '../lib/pets'
  import { RevealPickers, sharePickers } from '../lib/pickers.svelte'
  import { RoomTable, shareTable } from '../lib/roomTable.svelte'
  import { SharedStage, shareStage } from '../lib/sharedStage.svelte'
  import { clearSession, getSession, normalizeCode } from '../lib/session'
  import {
    answerCount,
    applyServerMessage,
    connection,
    endedLive,
    itemUsed,
    lastClosed,
    noteAnswerSent,
    players,
    question,
    questionLive,
    resetRoom,
    room,
    roomSend,
    standings,
    teamStandings,
    you,
    yourAnswer,
  } from '../lib/stores'
  import { teamsOf } from '../lib/teams'
  import { timerBar } from '../lib/timerbar'
  import { nextTab, nextUp, type Next } from '../lib/nextUp'
  import { reloadIfStale } from '../lib/version'
  import { listFor, prefetchVocab } from '../lib/vocab'
  import { RoomSocket, type ClosureReason } from '../lib/ws'

  let {
    code,
    navigate,
    onstale,
  }: {
    code: string
    navigate: (to: string) => void
    /** The room never took the stored session, which is gone: it was for an earlier room by this word. */
    onstale?: () => void
  } = $props()

  let socket = $state<RoomSocket | null>(null)
  let departure = $state<{ reason: ClosureReason; detail: string } | null>(null)
  let endingGame = $state(false)
  /** The question the host pressed End the round on, while they confirm it. */
  let endingRound = $state<number | null>(null)

  onMount(() => {
    resetRoom()
    const session = getSession(code)
    if (session === null) {
      navigate(`/r/${code}`) // No session: the router sends us to Join instead.
      return
    }
    let welcomed = false
    const live = new RoomSocket(code, session, {
      onMessage: (message) => {
        if (message.t === 'welcome') {
          if (reloadIfStale(message.server_version)) return
          welcomed = true
        }
        applyServerMessage(message)
      },
      onState: (state) => connection.set(state),
      onClosed: (reason, detail) => {
        // A deleted room's players kept its result; that is what this link means now.
        const past = reason === 'no_room' ? latestPastGame(code) : null
        if (past !== null) {
          navigate(historyPath(past))
          return
        }
        // A session the room will not accept is worth nothing; drop it so the next
        // visit offers a fresh join rather than failing the same way forever.
        if (reason === 'bad_session' || reason === 'kicked') clearSession(code, session)
        if (reason === 'bad_session' && !welcomed && onstale !== undefined) {
          onstale()
          return
        }
        departure = { reason, detail }
      },
    })
    socket = live
    // The identity chip in the top bar renames and re-rolls through this socket.
    roomSend.set((message) => live.send(message))
    live.open()
    return () => {
      roomSend.set(null)
      timerBar.set(null)
      live.close()
      socket = null
    }
  })

  const FAREWELL: Record<ClosureReason, string> = {
    replaced: 'You opened this room on another device, so this one was disconnected.',
    bad_session: "You're no longer connected to this room. Join again to come back.",
    kicked: 'The host removed you from the room.',
    no_room: 'This room is no longer available — it may have expired or been removed.',
    protocol: 'Lost connection due to a technical error. Reloading usually fixes it.',
    stopped: 'Disconnected.',
  }

  // `bad_session` and `kicked` dropped the session above, so a reload lands on Join,
  // not back in the room. Say so rather than promising a reconnect that cannot happen.
  const RETRY = $derived(
    departure === null || departure.reason === 'no_room'
      ? null
      : departure.reason === 'bad_session' || departure.reason === 'kicked'
        ? 'Join again'
        : 'Reconnect',
  )

  const isAdmin = $derived($you?.role === 'admin')
  /** A daily attempt: one player, a reveal that waits on them, and a result for an end. */
  const daily = $derived($room?.daily ?? null)
  /** The position, 0-based. `index` is it while open; `current_index` survives a close. */
  const position = $derived($question?.index ?? $room?.current_index ?? 0)
  /**
   * The round in progress. `question_open` carries its own, which is the one to trust
   * while a question is up: a round can change with no splash to announce it. The splash
   * is the exception, since the question still held is the previous round's.
   */
  const segment = $derived(
    $room?.phase === 'splash'
      ? ($room.segment ?? null)
      : ($question?.segment ?? $room?.segment ?? null),
  )
  /** 1-based within the round, for people; a daily's rounds are one question, so its whole set. */
  const number = $derived(
    segment === null || daily !== null ? position + 1 : position - segment.start + 1,
  )
  const total = $derived(
    daily !== null
      ? ($room?.total ?? 0)
      : (segment?.count ?? $question?.total ?? $room?.total ?? 0),
  )
  /**
   * How long this question is open for: only the frame knows, since its type and the
   * room's pace decide. The clock starts at `answerable_at`, after the scroll has typed
   * the question in, so that is what the length is measured from.
   */
  const questionSeconds = $derived(
    $question === null
      ? 0
      : (Date.parse($question.ends_at) -
          Date.parse($question.answerable_at ?? $question.opened_at)) /
          1000,
  )
  // A typed or shared link may be in any case; the address bar takes the server's
  // spelling once the room answers, so a copied link reads as the word. An invite's key goes
  // then too: App leaves it there in case the session is no good and Join needs it.
  $effect(() => {
    const spelled = $room?.code
    if (spelled === undefined || daily !== null || normalizeCode(spelled) !== code) return
    const path = `/r/${spelled}`
    if (location.pathname + location.hash !== path) history.replaceState(history.state, '', path)
  })
  // Fetched as the question arrives rather than when its view mounts, so a question
  // spends its hold fetching the list instead of the first seconds of answering.
  $effect(() => {
    const vocab = listFor($question)
    if (vocab !== null) prefetchVocab(vocab)
  })
  /**
   * What the reveal hands over to, from the room rather than the question that closed: a
   * client that arrived during the reveal never saw that one.
   */
  const afterReveal = $derived.by(() => {
    const current = $room
    if (current?.phase !== 'reveal' || current.current_index === null) return null
    const at = { index: current.current_index, total: current.total }
    if (current.segment === null && at.index + 1 < at.total) return 'Next question'
    const segment = current.segment ?? { start: 0, count: at.total }
    return nextUp({ ...at, segment }, current.settings.standings_seconds > 0)
  })
  /**
   * The bar under the top bar: the open question's clock, or the reveal's or the
   * standings' countdown to what comes next. The splash draws its own, and nothing else
   * in a room is timed.
   */
  $effect(() => {
    const current = $room
    const open = $question
    if (departure !== null || current === null || current.status !== 'playing') {
      timerBar.set(null)
    } else if (current.phase === 'open' && open !== null) {
      timerBar.set({
        endsAt: open.ends_at,
        totalSeconds: questionSeconds,
        label: 'to answer',
        ...(daily === null ? { progress: `${number}/${total}` } : { stage: true }),
      })
    } else if (current.phase === 'reveal' && daily !== null) {
      timerBar.set({
        endsAt: current.next_at ?? new Date().toISOString(),
        totalSeconds: 0,
        label: '',
        waits: true,
      })
    } else if (
      (current.phase === 'reveal' || current.phase === 'standings') &&
      current.next_at !== null &&
      daily === null
    ) {
      const standing = current.phase === 'standings'
      const what = afterReveal ?? 'Next question'
      timerBar.set({
        endsAt: current.next_at,
        totalSeconds: standing ? current.settings.standings_seconds : (current.reveal_seconds ?? 0),
        label: standing ? 'to the next round' : `to the ${what.toLowerCase()}`,
        ...(standing
          ? {
              quiet: !isTv,
              ...(!isTv &&
                segment !== null && { progress: `${segment.index + 1}/${segment.total}` }),
            }
          : { progress: `${number}/${total}`, ...(!isTv && { next: nextTab(what) }) }),
      })
    } else {
      timerBar.set(null)
    }
  })
  /** A name for the reveal's tally: whoever is in the room, or was in the standings. */
  function nameOf(id: string): string | null {
    return (
      $players.find((player) => player.id === id)?.display_name ??
      $standings.find((standing) => standing.player_id === id)?.display_name ??
      null
    )
  }
  /** A pet for the reveal's results: whoever is in the room, or was in the standings. */
  function petById(id: string): string {
    const player = $players.find((one) => one.id === id)
    const standing = $standings.find((one) => one.player_id === id)
    return petOf(player ?? { id, avatar: standing?.avatar ?? null })
  }
  /** Our own row in the reveal, if we answered. */
  const yourResult = $derived(
    $you === null || $lastClosed === null ? null : ($lastClosed.results[$you.id] ?? null),
  )
  /** What your item added on this close, for its part of your points chip. */
  const yourItem = $derived(
    $you === null || $lastClosed === null
      ? null
      : (itemPoints($lastClosed.results, $lastClosed.settled ?? {}, $players).find(
          // The Book's points are the answer's own, already the chip's first part.
          (row) => row.playerId === $you.id && row.byBook !== true,
        ) ?? null),
  )
  const phone = $derived(answersOnly($players, $you))
  /** The question's own heading, for the heading line and the title. */
  const questionTitle = $derived(`Question ${number} of ${total}`)

  let heading = $state<HTMLElement | null>(null)

  /** Someone typing, into the name editor say, keeps their focus when a question opens. */
  function typing(): boolean {
    const active = document.activeElement
    return (
      (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) &&
      !active.disabled
    )
  }

  let spokenQuestion: string | null = null
  $effect(() => {
    const open = $question
    if (open === null || open.question_id === spokenQuestion) return
    spokenQuestion = open.question_id
    untrack(() => {
      void tick().then(() => {
        if (!typing()) heading?.focus()
      })
    })
  })

  const previousTitle = document.title
  // Keep the short inn name in the tab rather than a whole route title like "Daily OSRS Quiz — …".
  const siteTitle = previousTitle.includes(' — ') ? siteName : previousTitle
  const screenTitle = $derived(
    departure !== null
      ? 'Disconnected'
      : $room === null
        ? 'Connecting'
        : $room.status === 'lobby'
          ? 'Lobby'
          : $room.status === 'finished'
            ? 'Final standings'
            : $room.phase === 'splash' && $room.segment !== null
              ? `Round ${$room.segment.index + 1} of ${$room.segment.total}`
              : $room.phase === 'standings'
                ? 'Standings'
                : questionTitle,
  )
  $effect(() => {
    document.title = `${screenTitle} · ${siteTitle}`
  })
  onMount(() => () => {
    document.title = previousTitle
  })

  /** The host's skip, naming the phase and question on screen (see `Skip`). */
  function skip(): void {
    const current = $room
    if (current === null || current.phase === 'idle' || current.current_index === null) return
    socket?.send({ t: 'skip', phase: current.phase, index: current.current_index })
  }

  /**
   * The skip button says where it goes. From a reveal that is the next question, except
   * after a round's last, which goes to the standings (or the next round with them off),
   * and after the game's last, which goes to the final screen.
   */
  const SKIP_TO: Record<Next, string> = {
    'Next question': 'Skip to the next question',
    Standings: 'Show the standings now',
    'Next round': 'Start the next round now',
    'Final standings': 'Show the final standings',
  }
  const skipLabel = $derived.by(() => {
    const current = $room
    if (current?.phase === 'splash') return 'Start the round now'
    if (current?.phase === 'open') return 'Close this question now'
    if (current?.phase === 'standings') return 'Start the next round now'
    return SKIP_TO[afterReveal ?? 'Next question']
  })

  /** Ask before ending the round on screen; standings have no round left to end. */
  const askEndRound = $derived.by(() => {
    const current = $room
    if (current === null || current.current_index === null) return null
    if (current.phase !== 'splash' && current.phase !== 'open' && current.phase !== 'reveal') {
      return null
    }
    const at = current.current_index
    return () => (endingRound = at)
  })

  /** The last round's end is the game's, and the dialog says so. */
  const endRoundMessage = $derived.by(() => {
    const round = $room?.segment
    if (round != null && $room !== null && round.start + round.count >= $room.total) {
      return 'This is the last round. End the game now and show the final standings?'
    }
    return 'End this round now and move on to the next one?'
  })

  const stage = new SharedStage()
  shareStage(stage)
  const table = new RoomTable()
  shareTable(table)

  const isTv = $derived($you?.role === 'tv')

  let fit = $state(measureRoom())
  const framed = $derived(isTv ? null : fit)

  const pickers = new RevealPickers()
  sharePickers(pickers)
  pickers.who = (id) => {
    const player = $players.find((one) => one.id === id)
    const standing = $standings.find((one) => one.player_id === id)
    const name = player?.display_name ?? standing?.display_name ?? null
    if (name === null) return null
    return { name, pet: petOf(player ?? { id, avatar: standing?.avatar ?? null }) }
  }
  $effect(() => {
    // A phone has the results sheet, the TV its own panel: only the desktop room names them.
    pickers.on = framed !== null
    pickers.youId = $you?.id ?? null
    pickers.showNames = $room?.settings.name_wrong_answers === true
  })
  const revealing = $derived($room?.status === 'playing' && $room.phase === 'reveal')
  /** The question the table panel is about: the open one, or the one being revealed. */
  const tableFor = $derived.by(() => {
    if (isTv || daily !== null || $room?.status !== 'playing') return null
    if ($room.phase === 'open') return $question
    if ($room.phase === 'reveal') return $lastClosed?.was ?? null
    return null
  })

  onMount(() => {
    const stop = watchRoomSize(() => (fit = measureRoom()))
    return () => {
      stop()
      barWhere.set(null)
      hostMenu.set(null)
    }
  })

  $effect(() => {
    const current = $room
    barWhere.set(
      isTv || departure !== null || current === null
        ? null
        : whereOf(current.status, current.phase, segment, daily !== null),
    )
  })

  /** What the host can do in this phase; the lobby and the final screen have their own. */
  const hostActions = $derived.by((): HostAction[] | null => {
    const current = $room
    if (!isAdmin || socket === null || departure !== null || current?.status !== 'playing') {
      return null
    }
    return [
      { label: skipLabel, run: skip },
      ...(askEndRound === null ? [] : [{ label: 'End the round', run: askEndRound }]),
      { label: 'End the game', run: () => (endingGame = true) },
    ]
  })

  $effect(() => {
    hostMenu.set(hostActions)
  })

  /** The Book of Knowledge answered the open question for us. */
  const booked = $derived($itemUsed === BOOK)

  function useItem(): void {
    const open = $question
    if (open !== null) socket?.send({ t: 'use_item', question_id: open.question_id })
  }

  function answer(value: unknown): void {
    const open = $question
    if (open === null || socket === null) return
    if (!socket.send({ t: 'answer', question_id: open.question_id, value })) return
    noteAnswerSent(value)
  }

  const emoting = $derived(
    socket !== null && canEmote($room, $you, $question, $yourAnswer !== null || booked),
  )

  function sendEmote(emote: EmoteId): boolean {
    return socket?.send({ t: 'emote', emote }) ?? false
  }

  /** The way on from a daily's question, in the host's box; pressed only once it is revealed. */
  const onward = $derived.by((): Onward | undefined => {
    if (daily === null) return undefined
    const text = position + 1 >= total ? 'Click here to see your score' : 'Click here to continue'
    return $room?.phase === 'reveal' ? { text, press: skip } : { text }
  })

  /** Enter is a daily reveal's Next, unless it is already pressing something focused. */
  function nextOnEnter(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.repeat || event.altKey || event.ctrlKey || event.metaKey)
      return
    if (daily === null || $room?.phase !== 'reveal') return
    const target = event.target
    if (
      target instanceof Element &&
      target.closest('button, a, input, textarea, select, [contenteditable], [role="button"]')
    )
      return
    event.preventDefault()
    skip()
  }

  function leave(): void {
    navigate('/')
  }
</script>

{#snippet emotes(strip: boolean)}
  <EmoteButton send={sendEmote} {strip} />
{/snippet}

{#snippet tally(panel: boolean)}
  {#if $lastClosed !== null && $lastClosed.was !== null}
    <RevealTally
      type={$lastClosed.was.type}
      reveal={$lastClosed.reveal}
      results={$lastClosed.results}
      unanswered={$lastClosed.unanswered}
      {nameOf}
      youId={$you?.id ?? null}
      showNames={$room?.settings.name_wrong_answers === true}
      suggestedBy={$lastClosed.suggested_by ?? null}
      items={itemPoints($lastClosed.results, $lastClosed.settled ?? {}, $players)}
      teams={$room?.settings.teams ?? []}
      teamOf={teamsOf($players)}
      {panel}
      petOf={panel ? petById : null}
    />
  {/if}
{/snippet}

{#snippet results()}
  {@render tally(true)}
{/snippet}

<svelte:window onkeydown={nextOnEnter} />

<RoomFrame
  fit={framed}
  {revealing}
  final={$room?.status === 'finished' || daily !== null}
  bind:table={table.target}
>
  {#if departure !== null}
    <!-- The room's code is in the top bar (section 4). These headings say which screen
             you are on, which is what the code used to be crowding out. -->
    <section class="panel">
      <h1>Disconnected</h1>
      <p>{FAREWELL[departure.reason]}</p>
      <div class="row">
        {#if RETRY !== null}
          <button type="button" class="primary" onclick={() => location.reload()}>{RETRY}</button>
        {/if}
        <button type="button" onclick={leave}>Home</button>
      </div>
    </section>
  {:else}
    {#if $connection === 'reconnecting'}
      <div class="banner">Connection lost — reconnecting…</div>
    {/if}
    {#if isTv}
      <SoundChip />
    {/if}

    {#if $room === null}
      <Connecting />
    {:else if $room.status === 'lobby'}
      {#if socket !== null}
        <Lobby {socket} />
      {/if}
    {:else if $room.status === 'finished' && daily !== null}
      <!-- `/daily` swaps this for the result as soon as it has it. -->
      <Connecting />
    {:else if $room.status === 'finished'}
      <FinalStandings
        standings={$standings}
        teamStandings={$teamStandings}
        teamOf={teamsOf($players)}
        youId={$you?.id ?? null}
        ceremony={$endedLive}
        stacked={framed === null}
        tv={$you?.role === 'tv'}
      >
        <div class="row">
          {#if isAdmin}
            <button type="button" class="primary" onclick={() => socket?.send({ t: 'rematch' })}>
              Another round
            </button>
          {/if}
          <button type="button" onclick={leave}>Home</button>
        </div>
      </FinalStandings>
    {:else if $room.phase === 'splash' && $room.segment !== null}
      <!-- The splash is the whole screen: no header, no scoreboard, nothing to read past.
               The host's skip is on the card, small, for the same reason. -->
      <ErrorBanner />
      <Splash
        segment={$room.segment}
        endsAt={$room.next_at}
        players={$players}
        youId={$you?.id ?? null}
        onReady={(ready) => socket?.send({ t: 'ready', ready })}
        tv={$you?.role === 'tv'}
        settings={$room.settings}
        played={$room.played}
      />
    {:else}
      <!-- playing. A question's screen is the stage and nothing to read past it. -->
      <div class:column={$room.phase !== 'standings'}>
        {#if $room.phase === 'standings'}
          <h1 class="sr">
            {#if segment !== null}
              <span class="round">After round {segment.index + 1} of {segment.total}</span>
            {/if}
            Standings
          </h1>
        {:else}
          <!-- The splash said which round this is, and the timer bar's tab says which
                 question: the heading is only for a screen reader and for focus. -->
          <h1 class="sr" bind:this={heading} tabindex="-1">
            {#if segment !== null && segment.total > 1 && daily === null}
              <span class="round">Round {segment.index + 1} of {segment.total}</span>
            {/if}
            {questionTitle}
          </h1>
        {/if}

        <ErrorBanner />

        {#if tableFor !== null}
          <AtTable>
            <QuestionTable
              players={$players}
              youId={$you?.id ?? null}
              questionId={tableFor.question_id}
              waiting={$answerCount?.waiting ?? null}
              results={$room.phase === 'open' ? null : ($lastClosed?.results ?? null)}
              hostOnly={!tableFor.you_can_answer}
              teams={$room.settings.teams}
              stacked={framed === null}
              unanswered={$lastClosed?.unanswered ?? []}
              outcome={$room.phase !== 'open' && $lastClosed?.was != null ? results : undefined}
              openQuestion={$room.phase === 'open' ? $question : null}
              answered={$yourAnswer !== null || booked}
              used={$itemUsed}
              onUse={useItem}
              emotes={emoting ? emotes : undefined}
            />
          </AtTable>
        {/if}

        {#if $room.phase === 'standings'}
          <Standings
            standings={$standings}
            teamStandings={$teamStandings}
            {segment}
            next={$room.next_segment ?? null}
            endsAt={$room.next_at}
            youId={$you?.id ?? null}
            stacked={framed === null}
            tv={$you?.role === 'tv'}
            drops={$room.drops ?? []}
            emotes={emoting ? emotes : undefined}
          />
        {:else if $room.phase === 'open' && $question !== null}
          <QuestionStage
            question={$question}
            yourValue={$yourAnswer}
            {booked}
            onAnswer={answer}
            live={$questionLive}
            answersOnly={phone}
            {onward}
            tv={$you?.role === 'tv'}
          />
        {:else if $lastClosed !== null && $lastClosed.was !== null}
          <QuestionStage
            question={$lastClosed.was}
            reveal={$lastClosed.reveal}
            yourValue={$yourAnswer}
            result={yourResult}
            item={yourItem}
            results={$lastClosed.results}
            onAnswer={() => {}}
            nextAt={$room.next_at}
            answersOnly={phone}
            {onward}
            tv={$you?.role === 'tv'}
          >
            {#if $you?.role === 'tv'}
              {@render tally(false)}
            {/if}
            {#if daily !== null && $room.phase === 'reveal'}
              {#if $lastClosed.suggested_by != null}
                <p class="credit">Question by {$lastClosed.suggested_by}</p>
              {/if}
            {/if}
          </QuestionStage>
        {:else if $lastClosed !== null}
          <section class="panel">
            <p class="note">That question is closed.</p>
          </section>
        {:else}
          <!-- A reveal we arrived into: reconnected mid-reveal, or a room that just came
                 back from a restart. No `question_closed` reached this client, so there is
                 nothing to reveal. There is no board here either: inside a round, where
                 everyone stands waits for the round's end. -->
          <section class="panel">
            <p class="note">
              {$room.phase === 'reveal'
                ? daily !== null
                  ? 'Between questions.'
                  : 'Between questions — the next one opens shortly.'
                : 'Waiting for the next question…'}
            </p>
          </section>
        {/if}
      </div>
    {/if}

    <SharedStageView {stage} />

    {#if endingGame && isAdmin}
      <ConfirmDialog
        message="End the game now and show the final standings?"
        confirmLabel="End the game"
        onConfirm={() => {
          socket?.send({ t: 'end_game' })
          endingGame = false
        }}
        onCancel={() => (endingGame = false)}
      />
    {/if}
    {#if endingRound !== null && isAdmin}
      <ConfirmDialog
        message={endRoundMessage}
        confirmLabel="End the round"
        onConfirm={() => {
          if (endingRound !== null) socket?.send({ t: 'end_round', index: endingRound })
          endingRound = null
        }}
        onCancel={() => (endingRound = null)}
      />
    {/if}
  {/if}
</RoomFrame>

<style>
  .column {
    max-width: 30rem;
    margin-inline: auto;
  }

  /* On the desktop frame a question's column is as wide as the stage it holds. */
  :global(.fitted) .column {
    max-width: var(--stage-wide);
  }

  .credit {
    margin: 0.75rem 0 0;
    color: var(--muted);
    font-style: italic;
    text-align: center;
    overflow-wrap: anywhere;
  }

  .round {
    display: block;
    font-size: 0.8rem;
    font-weight: 400;
    text-transform: uppercase;
    letter-spacing: 0.12em;
    color: var(--muted);
  }
</style>

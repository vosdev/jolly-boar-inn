<script lang="ts">
  /**
   * `/r/:code` for a browser with no session for that room.
   *
   * The room is looked up first so a wrong code fails here rather than on a name the
   * player just thought about. `GET /api/rooms/{code}` says only the room's status and
   * how many players are in it.
   *
   * Then, with a room still in its lobby (section 5.1):
   *
   * - **A profile** joins straight through under its name and pet. A returning player
   *   taps a link and is in the lobby; they are never asked again.
   * - **No profile** gets `NamePrompt` first, pre-filled with a generated name and pet,
   *   and cannot dismiss it. The join happens on its button, so nobody in the lobby ever
   *   sees a name the player did not at least look at. What they confirm becomes the
   *   profile, so the next room is the same face and the same name.
   *
   * A `name_taken` turns the number on the end over and tries again, up to three times,
   * before it is the player's problem: two people who rolled the same base name in one
   * room will happen, and a random name that fails at the door removes no friction at
   * all. The profile keeps the name it had; only this room sees the new number. Anything
   * else that goes wrong — the room filled up, the name was refused — falls back to a
   * form, pre-filled with the name that was tried.
   *
   * An invite-only room wants the key from its link's `#k=` fragment, which is replaced
   * away once they are in. Without it, or with an old one, the player is offered to ask
   * the host instead of being asked for a link: a non-admin shares the link without the
   * key, so whoever they sent it to already has the only link they were given. They wait
   * here, polling, until a host answers, or in a chat app telling the host: the request
   * outlives two minutes without a poll. Leaving or closing the page withdraws it.
   */
  import { onDestroy, onMount } from 'svelte'
  import { get } from 'svelte/store'

  import NameField from '../components/NameField.svelte'
  import NamePrompt from '../components/NamePrompt.svelte'
  import {
    ApiFailure,
    askToJoin,
    cancelRequest,
    getRoom,
    joinRoom,
    pollRequest,
    type Credentials,
    type RoomSnapshot,
  } from '../lib/api'
  import { historyPath, latestPastGame } from '../lib/history'
  import { keyFromHash } from '../lib/invite'
  import { nameProblem, resuffix } from '../lib/names'
  import { profile, returningVisitor, saveProfile } from '../lib/profile'
  import { setSession } from '../lib/session'
  import { arrival, counted, failureOf, reportFailure, routeOf, type Arrival } from '../lib/stats'

  /** Fresh numbers tried after the first `name_taken`, before giving up. */
  const REROLLS = 3
  /** Between polls while a host decides. */
  const POLL_MS = 2000

  /** Why a request to the host ended without letting the player in. */
  const REQUEST_TEXT: Record<string, string> = {
    request_denied: "The host didn't let you in.",
    request_gone: "The host didn't respond in time. You can ask again.",
    requests_full: 'Too many people are waiting to be let in. Try again in a minute.',
    room_full: 'The room is full.',
    not_open: 'The game has already started.',
    name_taken: 'Someone just took that name. Try asking again.',
  }

  let { code, navigate }: { code: string; navigate: (to: string) => void } = $props()

  let snapshot = $state<RoomSnapshot | null>(null)
  let lookupError = $state<string | null>(null)
  let joiningAs = $state<string | null>(null)
  /** A browser with no profile is being asked for one before it joins. */
  let naming = $state(false)
  let displayName = $state('')
  let failure = $state<string | null>(null)
  const key = keyFromHash(location.hash)
  /** Read before anything here replaces the history entry Home left it in. */
  const via = routeOf(key, history.state)
  /** Why the room wants its link, while it does: `key_required` or `bad_key`. */
  let inviteOnly = $state(false)
  /** The join the room refused for want of its key, which asking the host stands in for. */
  let interrupted: { name: string; remember: boolean } | null = null
  /** A request to the host this page is waiting on, and the name it asked as. */
  let waiting = $state<{
    ticket: string
    asked: string
    name: string
    remember: boolean
    reporting: Arrival
  } | null>(null)
  let requestProblem = $state<string | null>(null)
  let pollTimer: ReturnType<typeof setTimeout> | undefined
  /** The player went to another page, which a late answer must not take them away from. */
  let left = false

  const status = $derived(snapshot?.status ?? null)
  const joinable = $derived(status === 'lobby')
  const busy = $derived(joiningAs !== null)

  onMount(async () => {
    try {
      snapshot = await getRoom(code)
    } catch (error) {
      const gone = error instanceof ApiFailure && (error.status === 404 || error.status === 410)
      const past = gone ? latestPastGame(code) : null
      if (past !== null) {
        navigate(historyPath(past))
        return
      }
      if (error instanceof ApiFailure && error.code === 'not_found') reportFailure('not_found')
      lookupError =
        error instanceof ApiFailure && error.code === 'not_found'
          ? `Room ${code} doesn't exist.`
          : error instanceof ApiFailure
            ? error.message
            : "Couldn't reach the server."
      return
    }
    if (snapshot.status === 'lobby') await enter()
    else reportFailure('not_joinable')
  })

  /** Straight through with the profile, once. A browser with none is asked for one first. */
  async function enter(): Promise<void> {
    const current = get(profile)
    if (current === null) {
      naming = true
      return
    }
    await join(current.name)
  }

  /** The prompt's answer is the profile before it is a join, so the pet goes with it. */
  function named(name: string, pet: string): void {
    saveProfile(name, pet)
    naming = false
    void join(name)
  }

  /** `attempt` as `name`, turning its number over on `name_taken`. Throws what is left. */
  async function withFreshNumber<T>(
    name: string,
    attempt: (name: string) => Promise<T>,
  ): Promise<T> {
    let tried = name
    for (let n = 0; ; n++) {
      joiningAs = tried
      try {
        return await attempt(tried)
      } catch (error) {
        if (!(error instanceof ApiFailure && error.code === 'name_taken') || n >= REROLLS || left) {
          throw error
        }
        tried = resuffix(tried)
      }
    }
  }

  /** In: `remembered` is the name to save as the profile, for one typed into the form here. */
  function land(credentials: Credentials, remembered: string | null): void {
    setSession(code, credentials.session)
    if (remembered !== null) saveProfile(remembered)
    if (left) return
    history.replaceState(null, '', `/r/${code}`)
    navigate(`/r/${code}`)
  }

  /** `remember` saves the name as the profile: set for a name typed into the form here. */
  async function join(name: string, remember = false): Promise<void> {
    failure = null
    const reporting = arrival(via)
    try {
      const credentials = await withFreshNumber(name, (tried) =>
        joinRoom(code, tried, $profile?.pet, returningVisitor, key, reporting),
      )
      counted(reporting)
      land(credentials, remember ? name : null)
    } catch (error) {
      reportFailure(failureOf(error))
      if (
        error instanceof ApiFailure &&
        (error.code === 'key_required' || error.code === 'bad_key')
      ) {
        inviteOnly = true
        interrupted = { name, remember }
        return
      }
      inviteOnly = false
      displayName = joiningAs ?? name
      failure =
        error instanceof ApiFailure ? error.message : "Couldn't join the room. Please try again."
    } finally {
      joiningAs = null
    }
  }

  function requestText(error: unknown): string {
    if (!(error instanceof ApiFailure)) return "Couldn't reach the server."
    return REQUEST_TEXT[error.code] ?? error.message
  }

  /** Ask the host to let in the join the room refused, and start waiting. */
  async function ask(): Promise<void> {
    if (busy || interrupted === null) return
    const { name, remember } = interrupted
    requestProblem = null
    let asked = name
    const reporting = arrival(via)
    try {
      const { ticket } = await withFreshNumber(name, (tried) => {
        asked = tried
        return askToJoin(code, tried, $profile?.pet, returningVisitor, reporting)
      })
      if (left) {
        withdraw(ticket)
        return
      }
      waiting = { ticket, asked, name, remember, reporting }
      pollTimer = setTimeout(() => void poll(), POLL_MS)
    } catch (error) {
      reportFailure(failureOf(error))
      requestProblem = requestText(error)
    } finally {
      joiningAs = null
    }
  }

  async function poll(): Promise<void> {
    const current = waiting
    if (current === null) return
    clearTimeout(pollTimer)
    pollTimer = undefined
    try {
      const answer = await pollRequest(code, current.ticket)
      if (waiting !== current) return
      if (answer.status === 'waiting') {
        pollTimer = setTimeout(() => void poll(), POLL_MS)
        return
      }
      waiting = null
      counted(current.reporting)
      land(answer, current.remember ? current.name : null)
    } catch (error) {
      if (waiting !== current) return
      // A blip in the connection or the server is no answer; the request outlives a few polls.
      if (error instanceof ApiFailure && (error.status === 0 || error.status >= 500)) {
        pollTimer = setTimeout(() => void poll(), POLL_MS)
        return
      }
      waiting = null
      reportFailure(failureOf(error))
      requestProblem = requestText(error)
    }
  }

  function withdraw(ticket: string): void {
    void cancelRequest(code, ticket).catch(() => undefined)
  }

  function stopWaiting(): void {
    clearTimeout(pollTimer)
    pollTimer = undefined
    if (waiting === null) return
    withdraw(waiting.ticket)
    waiting = null
  }

  onDestroy(() => {
    left = true
    stopWaiting()
  })

  /**
   * A phone stops the timer while it shows another app, so ask on the way back in. Not beside
   * a poll still out: the first to hear "accepted" spends the ticket, and the other fails.
   */
  function onVisible(): void {
    if (document.visibilityState === 'visible' && pollTimer !== undefined) void poll()
  }

  function submit(event: SubmitEvent): void {
    event.preventDefault()
    if (busy || nameProblem(displayName) !== null) return
    void join(displayName.trim(), true)
  }
</script>

<svelte:document onvisibilitychange={onVisible} />
<svelte:window onpagehide={stopWaiting} />

<!-- The code is not in the top bar (section 4), and this is the one screen where
     nothing else says which room you are about to join. -->
<section class="panel">
  <h1>Room {code}</h1>
  {#if lookupError === null && snapshot === null}
    <p class="tagline">Looking for the room…</p>
  {:else if joinable && snapshot !== null}
    <p class="tagline">
      {snapshot.players}
      {snapshot.players === 1 ? 'player' : 'players'} in the lobby.
    </p>
    {#if !naming && !inviteOnly && failure === null}
      <p class="tagline">Joining as {joiningAs ?? $profile?.name ?? '…'}…</p>
    {/if}
  {/if}
</section>

{#if lookupError !== null}
  <section class="panel">
    <p>{lookupError}</p>
    <button type="button" onclick={() => navigate('/')}>Home</button>
  </section>
{:else if snapshot !== null && !joinable}
  <section class="panel">
    <p>{status === 'playing' ? 'This game has already started.' : 'This game has finished.'}</p>
    <button type="button" onclick={() => navigate('/')}>Home</button>
  </section>
{:else if snapshot !== null}
  {#if waiting !== null}
    <section class="panel">
      <p>Waiting for the host to let you in as {waiting.asked}…</p>
      <p class="note">Keep this page open.</p>
      <button type="button" onclick={stopWaiting}>Cancel</button>
    </section>
  {:else if inviteOnly}
    <section class="panel">
      <p>This room is invite-only.</p>
      <button class="primary" type="button" disabled={busy} onclick={ask}>
        Ask the host to let you in
      </button>
      {#if requestProblem !== null}
        <p class="error">{requestProblem}</p>
      {/if}
    </section>
  {:else if failure !== null}
    <section class="panel">
      <form onsubmit={submit}>
        <NameField id="name" bind:value={displayName} avoid={code} />
        <button class="primary" type="submit" disabled={busy || nameProblem(displayName) !== null}>
          {busy ? 'Joining…' : 'Join'}
        </button>
        <p class="error">{failure}</p>
      </form>
    </section>
  {/if}
{/if}

{#if naming}
  <NamePrompt action="Join" avoid={code} onConfirm={named} />
{/if}

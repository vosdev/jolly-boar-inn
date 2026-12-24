<script lang="ts">
  /**
   * `/daily`: the day's set, alone and once, from a link with no room code.
   *
   * Start asks the server for a room built from the stored set (`POST /api/daily`) and
   * plays it in `Room`, which knows a daily room by `room.daily`. Opening the page again
   * while an attempt runs, or after one today, goes straight to the server, which resumes
   * the attempt with a fresh session or refuses with `daily_played`. Either end, finishing
   * or that refusal, shows the result (`DailyResult`) for the attempt's own day. An attempt
   * left unfinished here may have run out on the server since, so that is asked first: a
   * start would otherwise begin today's without a word. A daily that finished here is one of
   * those until its result is in, since the score is kept nowhere else.
   *
   * The name is the profile's, else a generated one. Nobody else sees it.
   */
  import { onDestroy, onMount } from 'svelte'
  import { get } from 'svelte/store'

  import DailyOpens from '../components/DailyOpens.svelte'
  import DailyResultScreen from '../components/DailyResult.svelte'
  import {
    ApiFailure,
    dailyOpensAt,
    getDaily,
    getDailyResult,
    startDaily,
    type DailyToday,
  } from '../lib/api'
  import {
    dailyScores,
    dailyToken,
    lastDaily,
    noteDaily,
    resumes,
    saveScore,
    streak,
    type DailyResult,
  } from '../lib/daily'
  import { generateName } from '../lib/names'
  import { profile } from '../lib/profile'
  import { DAILY_INTRO } from '../lib/seo'
  import { clearSession, setSession } from '../lib/session'
  import { room } from '../lib/stores'
  import Room from './Room.svelte'

  let { navigate }: { navigate: (to: string) => void } = $props()

  type View =
    | { name: 'loading' }
    | { name: 'intro'; today: DailyToday }
    | { name: 'playing'; code: string }
    | { name: 'result'; result: DailyResult; streak: number }
    | { name: 'closed'; opensAt: string }
    | { name: 'error'; message: string }

  let view = $state<View>({ name: 'loading' })
  let starting = $state(false)

  onMount(() => {
    void load()
  })

  /** Today's daily, resumed or shown; before the first one, when it opens. */
  async function load(): Promise<void> {
    try {
      const today = await getDaily()
      const last = lastDaily()
      if (last !== null && !last.finished && (await ranOut(last.day))) return
      if (resumes(last, today.day)) await begin(today)
      else view = { name: 'intro', today }
    } catch (failure) {
      const opensAt = dailyOpensAt(failure)
      view =
        opensAt === null
          ? { name: 'error', message: "The daily challenge isn't available right now." }
          : { name: 'closed', opensAt }
    }
  }

  /** Show `day`'s result if its attempt is over; whether it was. */
  async function ranOut(day: string): Promise<boolean> {
    try {
      show(await getDailyResult(dailyToken(), day))
      return true
    } catch (error) {
      if (error instanceof ApiFailure && error.code === 'no_result') return false
      throw error
    }
  }

  async function begin(today: DailyToday): Promise<void> {
    starting = true
    const you = get(profile)
    try {
      const { code, session } = await startDaily(
        dailyToken(),
        you?.name ?? generateName(),
        you?.pet,
      )
      setSession(code, session)
      const last = lastDaily()
      noteDaily({ day: last !== null && !last.finished ? last.day : today.day, finished: false })
      view = { name: 'playing', code }
    } catch (error) {
      if (error instanceof ApiFailure && error.code === 'daily_played') {
        show((error.body as { result: DailyResult }).result)
      } else {
        view = { name: 'error', message: error instanceof Error ? error.message : String(error) }
      }
    } finally {
      starting = false
    }
  }

  function show(result: DailyResult): void {
    noteDaily({ day: result.day, finished: true })
    saveScore(result)
    view = { name: 'result', result, streak: streak(dailyScores(), result.day) }
  }

  /** Waits before asking again for a result that did not come, the room's end still on screen. */
  const RETRY_MS = [1000, 3000, 6000]
  let gone = false
  /** The room whose result is being asked for, so one that reports its end twice asks once. */
  let asking: string | null = null
  onDestroy(() => (gone = true))

  async function showResult(code: string, day: string): Promise<void> {
    if (asking === code) return
    asking = code
    for (const wait of [...RETRY_MS, null]) {
      try {
        const result = await getDailyResult(dailyToken(), day)
        if (gone) return
        // The room is over, and its word will be another room's one day.
        clearSession(code)
        show(result)
        return
      } catch (error) {
        if (gone) return
        if (wait === null) {
          view = { name: 'error', message: error instanceof Error ? error.message : String(error) }
          return
        }
        await new Promise((done) => setTimeout(done, wait))
        if (gone) return
      }
    }
  }

  // The day comes from the room, since a resumed attempt can be yesterday's.
  $effect(() => {
    const daily = $room?.daily
    if (view.name !== 'playing' || daily == null) return
    noteDaily({ day: daily.day, finished: false })
    if ($room?.status === 'finished') void showResult(view.code, daily.day)
  })
</script>

{#if view.name === 'playing'}
  {#key view.code}
    <Room code={view.code} {navigate} />
  {/key}
{:else if view.name === 'result'}
  <DailyResultScreen result={view.result} streak={view.streak} onHome={() => navigate('/')} />
{:else}
  <section class="panel daily">
    {#if view.name === 'loading'}
      <p class="note">Loading daily challenge…</p>
    {:else if view.name === 'intro'}
      <h1>Daily #{view.today.number}</h1>
      <p>{DAILY_INTRO}</p>
      <div class="row">
        <button
          type="button"
          class="primary"
          disabled={starting}
          onclick={() => view.name === 'intro' && begin(view.today)}
        >
          Start
        </button>
        <button type="button" onclick={() => navigate('/')}>Home</button>
      </div>
    {:else if view.name === 'closed'}
      <h1>Daily challenge</h1>
      <DailyOpens opensAt={view.opensAt} onopen={() => void load()} />
      <div class="row">
        <button type="button" onclick={() => navigate('/')}>Home</button>
      </div>
    {:else}
      <h1>Daily</h1>
      <p>{view.message}</p>
      <div class="row">
        <button type="button" onclick={() => navigate('/')}>Home</button>
      </div>
    {/if}
  </section>
{/if}

<style>
  .daily {
    max-width: 30rem;
    margin-inline: auto;
  }
</style>

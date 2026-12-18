<script lang="ts">
  /**
   * The room panel of a lobby with its doors shut: who can join, whether its rounds are a
   * surprise, and Open the lobby. All of it is settled by opening, since rounds already
   * shown cannot be hidden again, so the panel goes with the doors.
   */
  import { onMount } from 'svelte'

  import type { RoomAccess } from '../lib/api'
  import { publicRooms, roomHours } from '../lib/config'
  import Segmented from './Segmented.svelte'
  import Switch from './Switch.svelte'

  const ACCESS: { value: RoomAccess; label: string; note: string }[] = [
    { value: 'code', label: 'Room code', note: 'Anyone you give the room code to can join.' },
    {
      value: 'link',
      label: 'Invite link',
      note: "The room code alone won't let anyone in — they'll need the invite link or your approval.",
    },
    {
      value: 'public',
      label: 'Public',
      note: 'Listed on the homepage so anyone can join.',
    },
  ]

  let {
    access = $bindable(),
    hideRounds = $bindable(),
    busy,
    blocked,
    failure,
    onopen,
  }: {
    access: RoomAccess
    hideRounds: boolean
    busy: boolean
    /** What stops the doors opening, in words, or null when nothing does. */
    blocked: string | null
    failure: string | null
    onopen: () => void
  } = $props()

  const id = $props.id()
  let hours = $state<number | null>(null)
  let listed = $state(false)
  const options = $derived(ACCESS.filter((option) => listed || option.value !== 'public'))

  onMount(() => {
    void roomHours().then((loaded) => (hours = loaded))
    void publicRooms().then((loaded) => {
      listed = loaded
      // A draft kept from before may still ask for what this server no longer offers.
      if (!loaded && access === 'public') access = 'code'
    })
  })
</script>

<section class="panel doors" aria-labelledby="{id}-title">
  <h2 id="{id}-title">Your room</h2>
  <Segmented legend="Who can join" hideLegend {options} bind:value={access} />
  <p class="note">{ACCESS.find((option) => option.value === access)?.note}</p>
  <Switch label="Surprise rounds" checked={hideRounds} onclick={() => (hideRounds = !hideRounds)} />
  <p class="note">Hide the chosen game modes from players in the lobby.</p>
  {#if blocked !== null}
    <p class="note">{blocked}</p>
  {/if}
  <button type="button" class="primary open" disabled={busy || blocked !== null} onclick={onopen}>
    {busy ? 'Opening…' : 'Open the lobby'}
  </button>
  {#if failure !== null}
    <p class="banner bad">{failure}</p>
  {/if}
  <p class="note">
    These settings and the room code are locked once you open the lobby.
    {#if hours !== null}Rooms stay open for {hours} hours.{/if}
  </p>
</section>

<style>
  .doors {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
  }

  h2 {
    margin: 0;
    font-size: 1.1rem;
  }

  .note {
    margin: 0;
    font-size: 0.85rem;
  }

  .doors :global(.segments) {
    flex: 1;
    flex-wrap: nowrap;
  }

  .doors :global(.segments label) {
    flex: 1;
    padding-inline: 0.3rem;
    text-align: center;
  }

  .open {
    min-height: 3rem;
    font-size: 1rem;
  }

  .banner {
    margin: 0;
  }
</style>

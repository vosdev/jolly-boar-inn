<script lang="ts">
  /**
   * The face last hovered or tapped on the roster, told in full: its host, what the round
   * asks and its tags, with the same tick the face gives. Beside the roster only: a phone
   * has no room for it and says what a tap did in `RoundToast` instead.
   */
  import { MODES, UPCOMING_MODES, hostOf, modeLabel } from '../lib/modes'
  import { npcArt } from '../lib/npcs'
  import { tagsOf } from '../lib/roster'

  let {
    mode,
    picked,
    ontoggle,
  }: {
    mode: string
    picked: boolean
    ontoggle: (on: boolean) => void
  } = $props()

  const upcoming = $derived(UPCOMING_MODES.find((entry) => entry.id === mode))
  const soon = $derived(upcoming !== undefined && MODES[mode] === undefined)
  const host = $derived(hostOf(mode).host)
  const art = $derived(npcArt(host.id))
  const hint = $derived(MODES[mode]?.hint ?? upcoming?.hint ?? null)
  const tags = $derived(tagsOf(mode))
</script>

<div class="host-card">
  <img class={art.cut} src={art.url} alt="" draggable="false" />
  <h3>{soon ? upcoming?.label : modeLabel(mode)}</h3>
  <p class="by">Hosted by {host.name}</p>
  {#if hint}<p class="hint">{hint}</p>{/if}
  {#if tags.length > 0}
    <ul class="tags">
      {#each tags as tag (tag)}<li>{tag}</li>{/each}
    </ul>
  {/if}
  {#if soon}
    <p class="soon">Coming soon</p>
  {:else}
    <button type="button" class:primary={!picked} onclick={() => ontoggle(!picked)}>
      {picked ? 'Remove round' : 'Add round'}
    </button>
  {/if}
</div>

<style>
  .host-card {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    padding: 0.75rem;
    background: var(--panel-raised);
    border: var(--border-width) solid color-mix(in srgb, var(--line) 60%, transparent);
    border-radius: min(var(--radius), 8px);
  }

  img {
    align-self: center;
    width: 4rem;
    height: 4rem;
    object-fit: contain;
    object-position: bottom;
  }

  img.render {
    object-fit: cover;
    object-position: top;
    transform: scaleX(-1);
  }

  h3 {
    margin: 0;
    font-size: 1rem;
    text-align: center;
  }

  p {
    margin: 0;
  }

  .by {
    color: var(--muted);
    font-size: 0.8rem;
    text-align: center;
  }

  .hint {
    font-size: 0.85rem;
    line-height: 1.4;
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .tags li {
    padding: 0.05rem 0.55rem;
    border-radius: 999px;
    background: var(--muted);
    color: var(--panel);
    font-size: 0.75rem;
    font-weight: 600;
  }

  button {
    margin-top: 0.25rem;
  }

  .soon {
    margin-top: 0.25rem;
    color: var(--muted);
    font-size: 0.85rem;
    font-weight: 600;
    text-align: center;
  }
</style>

<script lang="ts">
  /**
   * What goes in the stage's dialogue box: the speaker's name, centred, then the line. A
   * `chip` sits at the right end of the name's row: your points on the reveal.
   * `later` is what the box says at other moments of the same screen, laid out unseen in
   * the same place, so the box is the tallest one's height from the first frame and nothing
   * under it moves when the words change.
   *
   * `centred` centres the line under the name, as the game's own dialogue does, for a screen
   * whose short line would otherwise leave the name over an empty half of the box.
   *
   * `onward` is the game's "Click here to continue" at the box's foot: a daily's way on. The
   * whole box presses it, except on a map, where the box lies over what a player drags.
   * Until it has a `press` it only keeps its row, so the reveal moves nothing.
   */
  import type { Snippet } from 'svelte'

  import type { Onward } from '../../lib/onward'

  let {
    name,
    line,
    later,
    heading = false,
    chip,
    centred = false,
    onward,
  }: {
    name: string
    line?: Snippet
    later?: Snippet | Snippet[]
    /** The name as a heading: a random event's NPC, who is the screen's subject. */
    heading?: boolean
    chip?: Snippet
    centred?: boolean
    onward?: Onward
  } = $props()

  const unseen = $derived(later === undefined ? [] : Array.isArray(later) ? later : [later])
</script>

{#snippet label()}
  {#if heading}<h2 class="name">{name}</h2>{:else}<p class="name">{name}</p>{/if}
{/snippet}

{#if chip === undefined}
  {@render label()}
{:else}
  <div class="title">
    <div class="who">{@render label()}</div>
    <div class="chip">{@render chip()}</div>
  </div>
{/if}
<div class={['stack', { centred }]}>
  <div class="line">{@render line?.()}</div>
  {#each unseen as other, i (i)}
    <div class="line later" aria-hidden="true">{@render other()}</div>
  {/each}
</div>
{#if onward?.press !== undefined}
  <button type="button" class="onward" onclick={onward.press}>{onward.text}</button>
{:else if onward !== undefined}
  <p class="onward later" aria-hidden="true">{onward.text}</p>
{/if}

<style>
  /* The name stays centred over the box while the chip has room; short of it, the name
     gives way to the left. */
  .title {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(max-content, 1fr);
    align-items: center;
    column-gap: 0.6rem;
    margin: 0 0 0.45rem;
  }

  .who {
    grid-column: 2;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: center;
    gap: 0.2rem 0.6rem;
  }

  .chip {
    grid-column: 3;
    justify-self: end;
    white-space: nowrap;
  }

  .title .name {
    margin: 0;
    overflow-wrap: break-word;
  }

  /* A chip too wide to stand beside the whole name, as an item's points are on a phone, goes
     under it. */
  @container (max-width: 26rem) {
    .title {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem 0.6rem;
    }

    .who {
      flex: 1 1 auto;
    }

    .chip {
      margin-left: auto;
    }
  }

  .name {
    margin: 0 0 0.45rem;
    font: inherit;
    color: var(--speaker);
    text-align: center;
  }

  .stack {
    display: grid;
  }

  .stack.centred {
    text-align: center;
  }

  .line {
    grid-area: 1 / 1;
  }

  .line > :global(p) {
    margin: 0;
  }

  .line > :global(p + p) {
    margin-top: 0.3rem;
  }

  .later {
    visibility: hidden;
  }

  .onward {
    display: block;
    width: 100%;
    min-height: 0;
    margin: auto 0 0;
    padding: 0.4rem 0 0;
    border: none;
    background: none;
    box-shadow: none;
    color: var(--onward);
    font: inherit;
    font-size: 1.15em;
    text-align: center;
  }

  button.onward {
    cursor: pointer;
  }

  /* Over the whole of `StageView`'s box, its nearest positioned ancestor, the chathead too. */
  button.onward::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 4;
  }

  button.onward:hover {
    background: none;
    text-decoration: underline;
  }

  /* On a map the box lets a drag through to the map under it, all but the line itself. */
  :global(.stage.map) button.onward {
    pointer-events: auto;
  }

  :global(.stage.map) button.onward::after {
    content: none;
  }
</style>

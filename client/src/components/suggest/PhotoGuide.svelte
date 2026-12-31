<script lang="ts">
  /**
   * How to take a screenshot for KGP Recon: an example of a whole one, then the steps, each
   * with a picture of the game where one helps.
   */
  import example from '../../assets/recon/example.webp'
  import hover from '../../assets/recon/hover.webp'
  import layout from '../../assets/recon/layout.webp'
  import minimap from '../../assets/recon/minimap.webp'
  import xp from '../../assets/recon/xp.webp'
  import { WIDE_ENOUGH } from '../../lib/photoCrop'

  const ALT = 'A game window with everything closed or hidden except the orbs'
  let dialog = $state<HTMLDialogElement | null>(null)
</script>

<section class="guide" aria-label="How to take the screenshot">
  <figure>
    <button
      type="button"
      class="open"
      aria-label="Show the example full size"
      title="Show full size"
      onclick={() => dialog?.showModal()}
    >
      <img src={example} alt={ALT} />
    </button>
    <figcaption>
      Example screenshot. You'll crop yours after uploading, and the top-right orbs will be covered
      by a label automatically.
    </figcaption>
  </figure>
  <ol>
    <li>Use the official OSRS client, not RuneLite.</li>
    <li>
      In Display settings, choose <strong>Resizable - Modern layout</strong>.
      <img class="game" src={layout} alt="" />
    </li>
    <li>
      Make your game window at least {WIDE_ENOUGH} pixels wide (we'll check the size when you upload it).
    </li>
    <li>
      Right-click the world map orb and select <strong>Minimise Minimap</strong>.
      <img class="game" src={minimap} alt="" />
    </li>
    <li>
      Right-click the XP orb and select <strong>Hide XP drops</strong>.
      <img class="game" src={xp} alt="" />
    </li>
    <li>Type <code>::renderself</code> in chat to hide your character.</li>
    <li>Close the chatbox and any open menus.</li>
    <li>Wait until there are no other players on screen.</li>
    <li>
      Move your mouse outside the game window so no hover text appears in the top-left corner.
      <img class="game" src={hover} alt="" />
    </li>
  </ol>
</section>

<dialog
  bind:this={dialog}
  aria-label="Example screenshot"
  onclick={(event) => {
    if (event.target === dialog) dialog?.close()
  }}
>
  <img src={example} alt={ALT} />
  <form method="dialog">
    <button type="submit">Close</button>
  </form>
</dialog>

<style>
  .guide {
    container-type: inline-size;
  }

  figure {
    margin: 0 0 0.75rem;
  }

  .open {
    display: block;
    width: 100%;
    padding: 0;
    overflow: hidden;
    border-radius: min(var(--radius), 6px);
    cursor: zoom-in;
  }

  .open img {
    display: block;
    width: 100%;
    height: auto;
  }

  dialog {
    padding: 0.5rem;
    border: var(--border-width) solid var(--line);
    border-radius: var(--radius);
    background: var(--panel);
  }

  dialog::backdrop {
    background: var(--scrim);
  }

  /* Its own size at most: a screenshot scaled up is only blurrier. */
  dialog img {
    display: block;
    max-width: 100%;
    max-height: calc(100dvh - 8rem);
  }

  form {
    display: flex;
    justify-content: flex-end;
    margin-top: 0.5rem;
  }

  figcaption {
    margin-top: 0.35rem;
    color: var(--muted);
    font-size: 0.9rem;
  }

  ol {
    margin: 0;
    padding-left: 1.4rem;
  }

  li {
    break-inside: avoid;
    margin-bottom: 0.6rem;
  }

  /* Columns, not a grid, whose rows leave a gap under a step that stands beside a taller one. */
  @container (min-width: 34rem) {
    ol {
      columns: 2;
      column-gap: 2rem;
    }
  }

  .game {
    display: block;
    max-width: 100%;
    margin-top: 0.35rem;
    border-radius: 3px;
    image-rendering: pixelated;
  }
</style>

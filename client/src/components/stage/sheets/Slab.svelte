<script lang="ts">
  /**
   * The Inferno's obsidian slab: polished black glass in a thin rim of chipped rock, which
   * stands in the lava, so the rim glows red at the foot and is cold black at the top. The rim
   * is a nine-slice drawn twice, face for face the same, and the lit one fades in down the
   * sheet, so any height of slab is lit alike.
   */
  import Facets from './Facets.svelte'
  import type { SheetProps } from './index'

  let { children }: SheetProps = $props()
</script>

{#snippet behind()}
  <Facets />
  <div class="sheen" aria-hidden="true"></div>
{/snippet}

{#snippet over()}
  <div class="rock cold" aria-hidden="true"></div>
  <div class="rock lit" aria-hidden="true"></div>
{/snippet}

{@render children(behind, over)}

<style>
  :global(.scroll[data-sheet='slab']) {
    --rock: calc(14px * var(--k));
    filter: drop-shadow(0 3px 5px rgb(0 0 0 / 0.55));
  }

  /* The rock's own edge is ragged, so the glass stops short of it. */
  :global(.scroll[data-sheet='slab'] .paper) {
    --facet-shade: black;
    --facet-shade-opacity: 0.13;
    background: linear-gradient(
      155deg,
      var(--scroll-paper),
      color-mix(in srgb, var(--scroll-paper), black 45%) 50%,
      color-mix(in srgb, var(--scroll-paper), black 55%)
    );
    clip-path: inset(calc(var(--rock) / 3));
  }

  .sheen {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      155deg,
      transparent 16%,
      rgb(255 255 255 / 0.05) 25%,
      transparent 32%,
      rgb(255 255 255 / 0.03) 35%,
      transparent 38%,
      transparent 74%,
      rgb(255 255 255 / 0.02) 82%,
      transparent 90%
    );
    pointer-events: none;
  }

  .rock {
    position: absolute;
    inset: 0;
    border: var(--rock) solid transparent;
    border-image: url('../../../assets/textures/slab-rim-cold.svg') 16 round;
    pointer-events: none;
  }

  .rock.lit {
    border-image-source: url('../../../assets/textures/slab-rim-hot.svg');
    mask-image: linear-gradient(to bottom, transparent 45%, black 95%);
  }

  /* A phone's words sit closer to the sheet's edge. */
  @media (max-width: 447.98px) {
    :global(.scroll[data-sheet='slab']) {
      --rock: 9px;
    }
  }
</style>

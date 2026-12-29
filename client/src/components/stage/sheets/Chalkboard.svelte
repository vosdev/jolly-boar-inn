<script lang="ts">
  /**
   * The inn's chalkboard: brown-black slate in an oak frame, its rails over its stiles, and a
   * ledge at the foot with two chalks and the eraser. A rail's bands run along it, so it
   * stretches without distorting.
   */
  import { ART } from '../../../lib/sheet'
  import type { SheetProps } from './index'

  let { children }: SheetProps = $props()
</script>

{#snippet rail(side: 'top' | 'bottom' | 'left' | 'right')}
  {const upright = $derived(side === 'left' || side === 'right')}
  <svg
    class="rail {side}"
    viewBox={upright ? '0 0 12 100' : '0 0 100 12'}
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <g transform={upright ? 'matrix(0 1 1 0 0 0)' : undefined}>
      <rect width="100" height="12" fill={ART.oak} />
      <rect width="100" height="2" fill={ART.oakLight} />
      <rect y="8" width="100" height="2" fill={ART.oakShade} />
      <rect y="10" width="100" height="2" fill={ART.oakDark} />
    </g>
  </svg>
{/snippet}

{#snippet over()}
  {@render rail('left')}
  {@render rail('right')}
  {@render rail('top')}
  {@render rail('bottom')}
  <svg class="ledge" viewBox="0 0 170 16" aria-hidden="true">
    <rect y="9" width="170" height="7" fill={ART.oak} />
    <rect y="9" width="170" height="2" fill={ART.oakLight} />
    <rect y="14" width="170" height="2" fill={ART.oakDark} />
    <rect x="18" y="4" width="26" height="5" fill={ART.chalk} />
    <rect x="52" y="4" width="16" height="5" fill={ART.chalkYellow} />
    <rect x="104" width="44" height="9" fill={ART.eraser} />
    <rect x="104" y="5" width="44" height="4" fill={ART.eraserFelt} />
  </svg>
{/snippet}

{@render children(undefined, over)}

<style>
  :global(.scroll[data-sheet='chalkboard']) {
    --rim: calc(12px * var(--k));
    /* What the panels' dark green would be too dim for on the slate. */
    --sheet-accent: var(--scroll-muted);
  }

  :global(.scroll[data-sheet='chalkboard'] .paper) {
    background: radial-gradient(
      120% 90% at 20% 0,
      color-mix(in srgb, var(--scroll-paper), white 6%),
      var(--scroll-paper) 55%,
      color-mix(in srgb, var(--scroll-paper), black 20%)
    );
    box-shadow:
      inset 0 0 0 calc(2px * var(--k)) rgb(0 0 0 / 0.4),
      inset 0 calc(6px * var(--k)) calc(14px * var(--k)) rgb(0 0 0 / 0.4);
  }

  .rail {
    position: absolute;
    z-index: 1;
    display: block;
  }

  .rail.top,
  .rail.bottom {
    left: 0;
    width: 100%;
    height: var(--rim);
  }

  .rail.left,
  .rail.right {
    top: 0;
    width: var(--rim);
    height: 100%;
  }

  .rail.top {
    top: 0;
  }

  .rail.bottom {
    bottom: 0;
  }

  .rail.left {
    left: 0;
  }

  .rail.right {
    right: 0;
  }

  .ledge {
    position: absolute;
    z-index: 1;
    right: 9%;
    bottom: calc(6px * var(--k));
    width: calc(150px * var(--k));
    height: calc(14px * var(--k));
  }
</style>

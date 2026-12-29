<script lang="ts">
  /**
   * Pollnivneach's doorway: whitewashed wall under a timber beam, red curtains tied back either
   * side and the red sill of the town's windows at its foot. Only the curtains' lower halves
   * stretch, so the ties stay at one height on any sheet.
   */
  import { ART } from '../../../lib/sheet'
  import type { SheetProps } from './index'

  let { children }: SheetProps = $props()
</script>

{#snippet curtain(side: 'left' | 'right')}
  <div class="curtain {side}" aria-hidden="true">
    <svg class="swag" viewBox="0 0 34 120" preserveAspectRatio="none">
      <path fill={ART.curtain} d="M0 0H34V14L27 60L15 104V120H0Z" />
      <path fill={ART.curtainLight} d="M6 0H15L12 60L7 108H3Z" />
      <path fill={ART.curtainDark} d="M20 0H26L20 62L11 106H8L16 60Z" />
      <path fill={ART.curtainLight} d="M30 0H34V14L27 60L22 80L26 52Z" />
    </svg>
    <svg class="tie" viewBox="0 0 20 10" preserveAspectRatio="none">
      <rect width="20" height="10" fill={ART.beamDark} />
      <rect width="20" height="4" fill={ART.beamLight} />
    </svg>
    <svg class="fall" viewBox="0 0 24 100" preserveAspectRatio="none">
      <path fill={ART.curtain} d="M0 0H15L22 22L24 100H0Z" />
      <path fill={ART.curtainLight} d="M3 0H7L10 24V100H4Z" />
      <path fill={ART.curtainDark} d="M10 0H13L17 26L18 100H13L13 26Z" />
    </svg>
  </div>
{/snippet}

{#snippet beam(part: string)}
  <svg class={part} viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true">
    <rect width="100" height="14" fill={ART.beamDark} />
    <rect width="100" height="10" fill={ART.beam} />
    <rect width="100" height="4" fill={ART.beamLight} />
  </svg>
{/snippet}

{#snippet behind()}
  <div class="shade"></div>
  <svg class="sill" viewBox="0 0 100 9" preserveAspectRatio="none" aria-hidden="true">
    <rect width="100" height="9" fill={ART.curtainDark} />
    <rect y="2" width="100" height="7" fill={ART.sill} />
  </svg>
{/snippet}

{#snippet over()}
  {@render curtain('left')}
  {@render curtain('right')}
  {@render beam('beam')}
  {@render beam('end left')}
  {@render beam('end right')}
{/snippet}

{@render children(behind, over)}

<style>
  :global(.scroll[data-sheet='doorway'] .paper) {
    background: linear-gradient(
      color-mix(in srgb, var(--scroll-edge) 22%, var(--scroll-paper)),
      var(--scroll-paper) calc(46px * var(--k))
    );
  }

  .shade {
    --deep: calc(14px * var(--k)) calc(-12px * var(--k));
    position: absolute;
    inset: 0;
    box-shadow:
      inset calc(26px * var(--k)) 0 var(--deep) rgb(60 30 10 / 0.4),
      inset calc(-26px * var(--k)) 0 var(--deep) rgb(60 30 10 / 0.4);
  }

  .sill {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 100%;
    height: calc(9px * var(--k));
  }

  .curtain {
    position: absolute;
    z-index: 1;
    /* From behind the beam. */
    top: calc(6px * var(--k));
    bottom: 0;
    left: 0;
    display: flex;
    flex-direction: column;
    width: calc(34px * var(--k));
  }

  .curtain.right {
    left: auto;
    right: 0;
    transform: scaleX(-1);
  }

  .curtain svg {
    display: block;
    flex: none;
  }

  .swag {
    width: 100%;
    height: calc(110px * var(--k));
  }

  .tie {
    width: 50%;
    height: calc(8px * var(--k));
  }

  .curtain .fall {
    flex: 1;
    width: 72%;
    height: 0;
    min-height: 0;
  }

  .beam,
  .end {
    position: absolute;
    z-index: 2;
    top: calc(3px * var(--k));
    left: 0;
    width: 100%;
    height: calc(14px * var(--k));
  }

  .end {
    top: 0;
    width: calc(12px * var(--k));
    height: calc(20px * var(--k));
  }

  .end.right {
    left: auto;
    right: 0;
  }

  /* On a phone the words run to 1rem from the edge (`edge` in `ClueScroll.svelte`). */
  @media (max-width: 447.98px) {
    .curtain {
      width: 15px;
    }
  }
</style>

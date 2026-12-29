<script lang="ts">
  /**
   * Zanaris behind the page, one of two scenes each page load: a grove of giant mushrooms, or
   * one great fairy ring from above, with the page inside it.
   *
   * Either is drawn once, at the top; a longer page goes on over the meadow, which is the
   * theme's own texture on <body>, and all there is of a calm background.
   */
  import { onMount } from 'svelte'

  import { watchTheme } from '../lib/theme'

  const SCENES = ['grove', 'ring'] as const
  const scene = SCENES[Math.floor(Math.random() * SCENES.length)] ?? 'grove'

  let here = $state(false)

  onMount(() => watchTheme((theme, calm) => (here = theme === 'zanaris' && !calm)))
</script>

{#if here}
  <div class={['fairyland', scene]} aria-hidden="true" data-scene={scene}></div>
{/if}

<style>
  /* Under #app's content, as `Floor.svelte`'s, and centred as the meadow under it is. */
  .fairyland {
    position: absolute;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    background-position: top center;
  }

  /* The trees go on past a very wide window's edge; the clumps go on down the page. */
  .grove {
    background-image:
      url('../assets/textures/zanaris-grove.svg'), url('../assets/textures/zanaris-clumps.svg');
    background-repeat: repeat-x, repeat;
  }

  .ring {
    background-image: url('../assets/textures/zanaris-ring.svg');
    background-repeat: no-repeat;
  }
</style>

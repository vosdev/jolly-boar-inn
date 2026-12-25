<script lang="ts">
  /**
   * The Old school bond beside a link that asks for one. Game art is not committed, so
   * without its file the link's words stand alone.
   */
  import PixelArt from './PixelArt.svelte'

  let { size }: { size: number } = $props()

  // Its own file by name: `itemIcon` would put every item's address in the first load.
  const src = Object.values(
    import.meta.glob<string>('../assets/items/13190.png', {
      eager: true,
      query: '?url',
      import: 'default',
    }),
  )[0]
</script>

{#if src !== undefined}
  <span class="bond" style:width="{size}px" style:height="{size}px"><PixelArt {src} {size} /></span>
{/if}

<style>
  .bond {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
  }
</style>

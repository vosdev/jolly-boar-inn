<script lang="ts">
  /**
   * The menu's Theme section (section 1 of ideas/design.md): a grid of emblem tiles, the
   * chosen one ringed.
   *
   * One tile per theme `app.css` defines — `THEMES`, which a test holds to the stylesheet —
   * then the themes still to come, disabled, so players see what is on its way. Nothing
   * else: no "follow my device", because nothing in this app follows the device. A
   * browser that has never chosen is on `jolly`, and the grid says so.
   *
   * A list of rows grew a full row per theme and pushed the menu past a phone's height, so
   * the tiles sit in a grid, each with its name under it, so nobody has to tap a theme to
   * learn what it is called: three abreast, or five on the wide sheet (`wide`) where the
   * longest name fits its tile. On the narrowest phones a name too long for three abreast
   * gives way to its short one.
   *
   * Each emblem sits on a tile carrying its own `data-theme`, so the tile is that theme's
   * panel and the mark is in that theme's accent, whatever the page is painted in.
   *
   * Picking one repaints at once and the menu stays open, so a player can walk through the
   * themes with the arrow keys and see each on the real screen behind it. Nothing but
   * `data-theme` on <html> changes, so nothing remounts: a question stays open and its
   * timer keeps running on the server's clock.
   *
   * Under them, one choice for all of them: the theme's ground as it is, or calm, with
   * nothing standing on it.
   */
  import { EMBLEMS, isBuilt, UNBUILT_THEMES, type EmblemId } from '../lib/emblems'
  import { THEME_LABELS, type Theme } from '../lib/theme'
  import Emblem from './Emblem.svelte'
  import Segmented from './Segmented.svelte'

  let {
    current,
    onpick,
    calm,
    oncalm,
    wide = false,
  }: {
    current: Theme
    onpick: (theme: Theme) => void
    calm: boolean
    oncalm: (calm: boolean) => void
    wide?: boolean
  } = $props()

  const BACKGROUNDS = [
    { value: false, label: 'Standard' },
    { value: true, label: 'Calm' },
  ]

  function labelOf(theme: EmblemId): { name: string; short?: string } {
    return isBuilt(theme) ? THEME_LABELS[theme] : { name: UNBUILT_THEMES[theme] }
  }
</script>

<fieldset class="themes">
  <legend class="section-title">Theme</legend>
  <div class={['grid', { wide }]}>
    {#each EMBLEMS as theme (theme)}
      {const built = $derived(isBuilt(theme))}
      {const { name, short } = $derived(labelOf(theme))}
      <label class={['option', { selected: theme === current, unbuilt: !built }]}>
        <input
          type="radio"
          name="theme"
          value={theme}
          disabled={!built}
          checked={theme === current}
          onchange={() => isBuilt(theme) && onpick(theme)}
        />
        <span class="tile" data-theme={theme} aria-hidden="true"><Emblem {theme} /></span>
        <span class="name" data-short={short}>{name}</span>
      </label>
    {/each}
  </div>
  <div class="calm">
    <Segmented legend="Background" heading options={BACKGROUNDS} bind:value={() => calm, oncalm} />
  </div>
</fieldset>

<style>
  fieldset {
    margin: 0;
    padding: 0;
    border: none;
  }

  .themes {
    container-type: inline-size;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.3rem;
  }

  @container (min-width: 28.75rem) {
    .grid.wide {
      grid-template-columns: repeat(5, minmax(0, 1fr));
    }
  }

  .calm {
    margin-top: 0.6rem;
  }

  /* Beside its control, not above it as the sheet's other headings are. */
  .calm :global(legend.section-title) {
    margin: 0;
  }

  .option {
    position: relative;
    display: grid;
    justify-items: center;
    margin: 0;
    padding: 0.3rem 0;
    border: var(--border-width) solid transparent;
    border-radius: var(--radius);
    color: var(--ink);
    cursor: pointer;
  }

  .option:hover:not(.unbuilt) {
    border-color: var(--line);
  }

  .option.unbuilt {
    opacity: 0.55;
    cursor: default;
  }

  .option.selected {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }

  .option:has(input:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  /* The radio is the keyboard's way in — arrows move through the themes — and the tile
     around it is what the eye reads, so the circle itself is not drawn. */
  input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
    margin: 0;
    pointer-events: none;
  }

  /* Resolves against the tile's own data-theme, not the page's. The theme's swatch, flat,
     without the texture, which is busier than a 32px mark can stand against. */
  .tile {
    width: 2.75rem;
    height: 2.75rem;
    padding: 0.35rem;
    background: var(--swatch);
    border: var(--border-width) solid var(--line);
    border-radius: var(--radius);
  }

  /* The Infernal cape is nearly as dark as its tile, so it glows in its lava accent. */
  .tile[data-theme='tzhaar'] :global(.emblem) {
    filter: drop-shadow(0 0 3px var(--accent));
  }

  .name {
    margin-top: 0.3rem;
    padding-inline: 0.15rem;
    font-size: 0.8rem;
    line-height: 1.2;
    text-align: center;
  }

  .selected .name {
    font-weight: 600;
  }

  @container (max-width: 17.5rem) {
    .name[data-short] {
      font-size: 0;
    }

    .name[data-short]::after {
      content: attr(data-short);
      font-size: 0.8rem;
      line-height: 1.2;
    }
  }
</style>

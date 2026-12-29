<script lang="ts">
  /**
   * Jolly's page behind everything: the inn's bar, and its taproom while a game is played. The
   * textures are bare; this sets out the drinks, new ones each visit (`lib/inn.ts`), and at the
   * bar hangs the trophies, Broav right and a unicorn or a bass left, and puts the bartender
   * behind the counter.
   *
   * Either room is drawn once, at the top: a longer page goes on over bare floorboards, with a
   * carpet under its column.
   *
   * The trophies keep one size, so they never reach down to the shelves, and stand on the wall
   * the page leaves beside it: none where that is too narrow, on a phone, or behind a TV's stage.
   *
   * A calm background is neither room, only the floorboards (`--texture-calm`).
   */
  import { onMount, untrack } from 'svelte'
  import { sineInOut } from 'svelte/easing'
  import { fade, type TransitionConfig } from 'svelte/transition'

  import barDrinks from '../assets/inn/bar-drinks.webp'
  import bartender from '../assets/inn/bartender.webp'
  import bass from '../assets/inn/mounted-bass.webp'
  import broav from '../assets/inn/mounted-broav.webp'
  import unicorn from '../assets/inn/mounted-unicorn.webp'
  import tableDrinks from '../assets/inn/table-drinks.webp'
  import taproom from '../assets/textures/inn-taproom.svg'
  import { INN, type Placed, setCounter, setTables, stockShelves } from '../lib/inn'
  import { BAR_SHEET, TABLE_SHEET } from '../lib/innDrinks'
  import { whenIdle } from '../lib/preload'
  import { roomShown } from '../lib/roomFit'
  import { cuts } from '../lib/routeFade'
  import { watchTheme } from '../lib/theme'
  import { tvFit } from '../lib/tv'

  let {
    playing = false,
  }: {
    /** A game is being played, so the page is the taproom. */
    playing?: boolean
  } = $props()

  /** How long one room takes to turn into the other. */
  const ROOM_MS = 700
  /** How long the trophies take to go from a page's wall or come to a room's. */
  const WALL_MS = 300

  let here = $state(false)
  let width = $state(0)
  let height = $state(0)
  const seed = Math.floor(Math.random() * 2 ** 32)
  /** What hangs left of the page: the first beside it, the other only where there is room for both. */
  const trophies = Math.random() < 0.5 ? [unicorn, bass] : [bass, unicorn]

  const floor = $derived($roomShown === null ? null : $roomShown.fit.left)
  /** The room's edge the trophies hang by; null for their own place, which a centred stage leaves free. */
  const edge = $derived($roomShown?.centred === true ? null : floor)

  onMount(() => watchTheme((theme, calm) => (here = theme === 'jolly' && !calm)))

  /** The page opened in the middle of a game, on the taproom: there is no bar to fade from. */
  let opening = $state(untrack(() => playing))
  /** The taproom's pictures are decoded, or failed to: it never fades in half drawn. */
  let ready = $state(untrack(() => playing))
  const taproomShown = $derived(playing && ready)

  $effect(() => {
    if (!playing) opening = false
  })

  $effect(() => {
    if (!here || ready) return
    // Before any game, so that one starts in the taproom, but after what the page itself needs.
    if (playing) fetchTaproom()
    else whenIdle(fetchTaproom)
  })

  function fetchTaproom(): void {
    void Promise.allSettled([taproom, tableDrinks].map(decoded)).then(() => (ready = true))
  }

  async function decoded(url: string): Promise<void> {
    const image = new Image()
    image.src = url
    // jsdom has no decode().
    await image.decode?.()
  }

  /** The taproom fades over the bar and off it again. */
  function over(node: Element): TransitionConfig {
    return cuts() ? { duration: 0 } : fade(node, { duration: ROOM_MS, easing: sineInOut })
  }

  /** The trophies change places between a page and a room by fading, never by sliding across. */
  function rehung(node: Element): TransitionConfig {
    return cuts() ? { duration: 0 } : fade(node, { duration: WALL_MS })
  }

  /** The bar stands whole under the taproom until that covers it, so nothing dips to the wood between. */
  function under(_node: Element): TransitionConfig {
    return { duration: cuts() ? 0 : ROOM_MS }
  }
</script>

{#snippet drinks(placed: Placed[], url: string, sheet: { width: number; height: number })}
  <svg class="drinks" {width} {height} focusable="false">
    {#each placed as { drink: [name, kind, left, top, wide, tall], x, y }, index (index)}
      <svg
        {x}
        {y}
        width={wide}
        height={tall}
        viewBox="{left} {top} {wide} {tall}"
        data-drink={name}
        data-kind={kind}
      >
        <image href={url} width={sheet.width} height={sheet.height} />
      </svg>
    {/each}
  </svg>
{/snippet}

{#if here}
  <div
    class={['inn', { 'beside-room': floor !== null }]}
    aria-hidden="true"
    data-inn={taproomShown ? 'taproom' : 'bar'}
    style:--room-floor={floor === null ? null : `${floor}px`}
    bind:clientWidth={width}
    bind:clientHeight={height}
  >
    <div class="boards" style:top="{INN.height}px">
      <div class="carpet"></div>
    </div>
    {#if opening && taproomShown}
      <div class="cover" style:height="{INN.height}px"></div>
    {/if}
    {#if !taproomShown}
      <div class="bar" out:under>
        {@render drinks(stockShelves(width, seed), barDrinks, BAR_SHEET)}
        {#if $tvFit === null}
          {#key edge === null}
            <div
              class="walls"
              style:--beside-stage={edge === null ? null : `${edge}px`}
              transition:rehung
            >
              <div class="side left">
                {#each trophies as url, index (url)}
                  <img
                    class={['trophy', { far: index === 1 }]}
                    src={url}
                    alt=""
                    width="250"
                    height="250"
                    draggable="false"
                  />
                {/each}
              </div>
              <div class="side right">
                <img class="trophy" src={broav} alt="" width="250" height="250" draggable="false" />
                <img
                  class="keeper"
                  src={bartender}
                  alt=""
                  width="206"
                  height="272"
                  draggable="false"
                />
              </div>
            </div>
          {/key}
        {/if}
        {@render drinks(setCounter(width, seed), barDrinks, BAR_SHEET)}
      </div>
    {:else}
      <div class="taproom" transition:over>
        {@render drinks(setTables(width, seed), tableDrinks, TABLE_SHEET)}
      </div>
    {/if}
  </div>
{/if}

<style>
  /* Under #app's content, as `Floor.svelte`'s, and so above the bar on <body>. */
  .inn {
    position: absolute;
    inset: 0;
    z-index: -1;
    overflow: hidden;
    pointer-events: none;
    --beside-stage: calc((100% - var(--page-width)) / 2);
  }

  .bar,
  .taproom {
    position: absolute;
    inset: 0;
  }

  /* Its texture lies once, over the bar's, coming and going. */
  .taproom {
    z-index: 1;
    background-image: var(--texture-play);
    background-repeat: repeat-x;
  }

  /* Dimmed, the floor under it too, so that the rugs and tables do not vie with the question. */
  .taproom::after {
    content: '';
    position: absolute;
    inset: 0;
    background: rgb(0 0 0 / 0.33);
  }

  /* Over the texture's own next repeat, whose boards end where these begin. */
  .boards {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background-image: var(--texture-floor);
  }

  /* Floorboards over the bar on <body>, until the taproom's own picture is there. */
  .cover {
    position: absolute;
    inset: 0 0 auto;
    background-image: var(--texture-floor);
  }

  /* A little wider than the page's column, so that its edges show. */
  .carpet {
    position: absolute;
    top: 3.5rem;
    bottom: 3.5rem;
    left: max(6px, var(--beside-stage) - 5rem);
    right: max(6px, var(--beside-stage) - 5rem);
    border: 12px solid transparent;
    border-image: var(--texture-carpet) 12 fill round;
  }

  .drinks {
    position: absolute;
    inset: 0;
    display: block;
  }

  :global(body:has(main.wide)) .inn {
    --beside-stage: calc((100% - var(--page-wide)) / 2);
  }

  :global(body:has(main .home)) .inn {
    --beside-stage: calc((100% - var(--home-width)) / 2);
  }

  .inn.beside-room {
    --beside-stage: var(--room-floor);
  }

  /* Measured by the widest page's column on every page, so that nothing on the wall moves from
     one to the next, and in a room with a table by the room's edge. From the window's width, which a page's
     scrollbar does not change. */
  .walls {
    position: absolute;
    inset: 0;
    --beside-stage: calc((100vw - var(--page-wide)) / 2);
  }

  /* The wall either side of that column, which what hangs there is measured by. */
  .side {
    position: absolute;
    top: 0;
    bottom: 0;
    width: max(0px, var(--beside-stage));
    container-type: inline-size;
    --trophy: min(250px, 100cqw - 14px);
    /* Halfway across a narrow wall, and near the page on a wide one. */
    --off: min((100cqw - var(--trophy)) / 2, 50px);
  }

  .side.left {
    left: 0;
  }

  .side.right {
    left: calc(100vw - max(0px, var(--beside-stage)));
  }

  .side img {
    position: absolute;
    display: none;
  }

  .trophy {
    top: calc(var(--topbar-height) + 12px);
    width: var(--trophy);
    height: var(--trophy);
    /* The bass is wider than it is tall. */
    object-fit: contain;
  }

  .left .trophy {
    right: var(--off);
  }

  .right .trophy {
    left: var(--off);
  }

  /* His feet are behind the counter, whose back edge is at 708px on the texture. */
  .keeper {
    top: 436px;
    left: calc(var(--off) + var(--trophy) / 2 - 103px);
  }

  .left .far {
    right: calc(var(--off) + var(--trophy) + 50px);
  }

  @container (width >= 186px) {
    .side .trophy:not(.far),
    .side .keeper {
      display: block;
    }
  }

  @container (width >= 620px) {
    .side .far {
      display: block;
    }
  }
</style>

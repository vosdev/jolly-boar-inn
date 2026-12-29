<script lang="ts">
  /**
   * What lies strewn across a theme's floor, behind everything: the Party Room's balloons
   * and what fell out of them, Morytania's creatures with a Barrows brother among them, and the few
   * visitors of the Jungle, Pollnivneach and Prifddinas, with the rugs on Pollnivneach's roofs. In the Wilderness it hangs on the
   * wall instead, and a monster looms from a bottom corner of the window.
   *
   * A balloon pops where it is clicked, and leaves what it held. The click is heard on the
   * window: a room covers the whole floor, though most of it is see-through.
   *
   * Drawn only while such a theme is the page's. A theme is nothing but `data-theme` on
   * <html>, so that attribute is what this watches. Positions and colours are SVG
   * attributes rather than styles, which `style-src 'self'` would refuse.
   */
  import { onMount } from 'svelte'
  import { SvelteMap } from 'svelte/reactivity'

  import {
    type Balloon,
    balloonAt,
    FLOORS,
    type FloorTheme,
    hasFloor,
    layRugs,
    lurk,
    RUG,
    scatter,
    SPRITES,
  } from '../lib/floor'
  import { BALLOON_COLOURS, BALLOON_POSES, BURST, LOOT, partyArt } from '../lib/party'
  import { whenIdle } from '../lib/preload'
  import { roomShown } from '../lib/roomFit'
  import { tvFit } from '../lib/tv'

  /** Whether a phone shows the monster in its corner: true while a game is played. */
  let { corner = false }: { corner?: boolean } = $props()

  let theme = $state<FloorTheme | null>(null)
  let width = $state(0)
  let height = $state(0)
  const seed = Math.floor(Math.random() * 2 ** 32)

  const drops = $derived(theme === null ? [] : scatter(FLOORS[theme], width, height, seed))

  const rugs = $derived(theme === null ? [] : layRugs(FLOORS[theme], width, height, seed))

  const looming = $derived(theme === null ? null : lurk(FLOORS[theme], width, seed))
  /** A wide screen has the room to show it larger. */
  const size = $derived(width >= 1920 ? 1.35 : 1)

  /** How long a balloon takes to burst. */
  const BURST_MS = 180

  let floor = $state<HTMLElement>()
  /** The balloons popped this visit, by their place on the floor. */
  const popped = new SvelteMap<string, 'bursting' | 'gone'>()
  const place = ({ x, y }: Balloon): string => `${x},${y}`

  // Drawn at once on a click, or a balloon would vanish before its burst arrived.
  $effect(() => {
    if (theme !== 'party_room') return
    const names = [
      ...BALLOON_COLOURS.map((colour) => `burst-${colour}`),
      ...LOOT.map((l) => l.name),
    ]
    whenIdle(() => {
      for (const name of names) new Image().src = partyArt(name)
    })
  })

  /** Whether nothing but see-through layout lies between `target` and the floor. */
  function bare(target: EventTarget | null): boolean {
    let node = target instanceof Element ? target : null
    if (node === null || node.closest('a, button, input, textarea, select, label, [role]'))
      return false
    for (
      ;
      node !== null && node.id !== 'app' && node !== document.body;
      node = node.parentElement
    ) {
      if (floor?.contains(node)) return true
      const { backgroundColor, backgroundImage } = getComputedStyle(node)
      if (backgroundImage !== 'none' && backgroundImage !== '') return false
      if (!['', 'transparent', 'rgba(0, 0, 0, 0)'].includes(backgroundColor)) return false
    }
    return true
  }

  /** The whole balloon under the pointer, if the floor shows there. */
  function under({ target, clientX, clientY }: MouseEvent): Balloon | null {
    if (theme !== 'party_room' || floor === undefined || !bare(target)) return null
    const { left, top } = floor.getBoundingClientRect()
    const balloon = balloonAt(FLOORS[theme], drops, clientX - left, clientY - top)
    return balloon && !popped.has(place(balloon)) ? balloon : null
  }

  function pop(event: MouseEvent): void {
    const balloon = under(event)
    if (balloon === null) return
    const at = place(balloon)
    popped.set(at, 'bursting')
    setTimeout(() => popped.set(at, 'gone'), BURST_MS)
  }

  /** Popping a few in a row neither selects the page's text nor takes the focus from an answer. */
  function hold(event: MouseEvent): void {
    if (under(event) !== null) event.preventDefault()
  }

  onMount(() => {
    const root = document.documentElement
    const look = (): void => {
      const name = root.dataset.theme
      theme = hasFloor(name) ? name : null
    }
    look()
    const watcher = new MutationObserver(look)
    watcher.observe(root, { attributes: true, attributeFilter: ['data-theme'] })
    return () => watcher.disconnect()
  })
</script>

<svelte:window onmousedown={hold} onclick={pop} />

{#snippet piece(
  name: string,
  art: { width: number; height: number },
  mirrored: boolean,
  kind: string,
)}
  <image
    class={kind}
    href={partyArt(name)}
    x={-art.width / 2}
    y={-art.height / 2}
    width={art.width}
    height={art.height}
    transform={mirrored ? 'scale(-1 1)' : null}
    data-drop={kind}
    data-piece={name}
  />
{/snippet}

{#if theme !== null}
  <div
    class="floor"
    aria-hidden="true"
    bind:this={floor}
    bind:clientWidth={width}
    bind:clientHeight={height}
  >
    <svg {width} {height} focusable="false">
      {#each rugs as { x, y, colours }, index (index)}
        <g transform="translate({x} {y})" shape-rendering="crispEdges" data-rug={colours.field}>
          {#each [[0, colours.border], [5, colours.edge], [9, colours.field]] as const as [inset, colour] (inset)}
            <rect
              x={inset - RUG.width / 2}
              y={inset - RUG.height / 2}
              width={RUG.width - 2 * inset}
              height={RUG.height - 2 * inset}
              fill={colour}
            />
          {/each}
          <path
            d="M-43 0l14-18 14 18-14 18zM-14 0L0-18 14 0 0 18zM15 0l14-18 14 18-14 18z"
            fill={colours.diamond}
          />
          <path
            d="M-35 0l6-10 6 10-6 10zM-6 0L0-10 6 0 0 10zM23 0l6-10 6 10-6 10z"
            fill={colours.heart}
          />
        </g>
      {/each}
      {#each drops as drop, index (index)}
        {#if drop.kind === 'sprite'}
          {@const art = SPRITES[drop.sprite]}
          <!-- Whole pixels either way round, so the sprite stays as sharp as in game. -->
          <image
            href={art.url}
            x={-Math.floor(art.width / 2)}
            y={-Math.floor(art.height / 2)}
            width={art.width}
            height={art.height}
            transform="translate({drop.x} {drop.y}){drop.mirrored ? ' scale(-1 1)' : ''}"
            data-drop={drop.sprite}
          />
        {:else}
          <!-- Placed by a group, so that a piece's own movement starts from its middle. -->
          <g transform="translate({drop.x} {drop.y})">
            {#if drop.kind === 'loot'}
              {@render piece(drop.loot.name, drop.loot, false, 'loot')}
            {:else if popped.get(place(drop)) === 'gone'}
              <g class="fallen">
                {@render piece(drop.loot.name, drop.loot, false, 'loot')}
              </g>
            {:else if popped.has(place(drop))}
              <g class="bursting">
                {@render piece(`burst-${drop.colour}`, BURST, drop.mirrored, 'burst')}
              </g>
            {:else}
              {@const name = `balloon-${drop.colour}-${drop.pose + 1}`}
              {@render piece(name, BALLOON_POSES[drop.pose], drop.mirrored, 'balloon')}
            {/if}
          </g>
        {/if}
      {/each}
    </svg>
    {#if looming}
      <img
        class={[
          'lurker',
          { right: looming.right, corner, 'beside-room': $roomShown !== null, tv: $tvFit !== null },
        ]}
        src={looming.lurker.url}
        alt=""
        width={Math.round(looming.lurker.width * size)}
        height={Math.round(looming.lurker.height * size)}
        draggable="false"
        data-lurker={looming.lurker.name}
      />
    {/if}
  </div>
{/if}

<style>
  /* Under #app's content, which is its own stacking context so that -1 stops above the
     floor texture on <body> rather than beneath it. */
  .floor {
    position: absolute;
    inset: 0;
    z-index: -1;
    overflow: hidden;
    pointer-events: none;
  }

  svg {
    display: block;
  }

  .balloon {
    pointer-events: auto;
    cursor: pointer;
  }

  .bursting {
    animation: burst 180ms ease-out both;
  }

  .fallen {
    animation: fall 260ms ease-in both;
  }

  @keyframes burst {
    to {
      transform: scale(1.35);
      opacity: 0.2;
    }
  }

  @keyframes fall {
    0% {
      transform: translateY(-10px);
    }
    55% {
      transform: none;
    }
    75% {
      transform: translateY(-3px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .bursting,
    .fallen {
      animation: none;
    }
  }

  /* Held to the window rather than the page, so its edges always hide where the picture is cut.
     It keeps below the lever, and shrinks to the gap beside the page's column so that its face
     is never behind a panel. */
  .lurker {
    --beside-stage: calc((100vw - var(--page-width)) / 2);
    position: fixed;
    bottom: 0;
    left: 0;
    max-width: calc(var(--beside-stage) - 0.5rem);
    max-height: calc(100vh - 29.5rem);
    object-fit: contain;
    object-position: left bottom;
  }

  .right {
    left: auto;
    right: 0;
    transform: scaleX(-1);
  }

  :global(body:has(main .home)) .lurker {
    --beside-stage: calc((100vw - var(--home-width)) / 2);
  }

  /* A room leaves the wall under its panels free. */
  .lurker.beside-room {
    max-width: none;
  }

  /* The gap beside a TV's stage (`tvFit`). */
  .lurker.tv {
    max-width: 10vw;
  }

  @media (width < 67rem) {
    .lurker:not(.beside-room, .tv) {
      display: none;
    }
  }

  @media (max-width: 49.99rem) {
    .lurker.corner {
      display: block;
      max-width: 60vw;
      max-height: 36vh;
    }
  }
</style>

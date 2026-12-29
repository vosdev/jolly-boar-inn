<script lang="ts" module>
  import { MODES, MODE_GROUPS, hostOf, type Mode, type ModeTag } from '../lib/modes'
  import { STRANGER } from '../lib/randomEvents'
  import { COMING_SOON } from '../lib/roster'
  import { SAMPLES } from '../lib/samples'
  import { NOT_SHOWN_MODES } from '../lib/seo'

  /** The modes Home shows. */
  export const SHOWN: readonly Mode[] = Object.values(MODES).filter(
    (mode) => !NOT_SHOWN_MODES.has(mode.id),
  )

  /** What the featured host shows: a mode, or the random events under their stranger. */
  interface Slide {
    /** A mode's id, or `events`, as `howToPath` knows the views. */
    id: string
    label: string
    host: { id: string; name: string }
    /** Under the name: who hosts it, or for the random events who they are. */
    byline: string
    greeting: string
    blurb: string
    /** Its tags, or for the random events what stands in their place. */
    tags: readonly string[]
    /** Coming soon: its face greyed, shown only when picked, with nothing to try or read. */
    soon: boolean
  }

  /** The Mysterious Old Man's face stands for every random event; he hosts none of them. */
  const EVENTS: Slide = {
    id: 'events',
    label: 'Random events',
    host: { id: STRANGER, name: 'Mysterious Old Man' },
    byline: 'Surprise visitors from across Gielinor',
    greeting: MODES.random_event?.greeting ?? '',
    blurb:
      'Every now and then, an unexpected visitor interrupts a round with a question of their own. Answer it, and they’ll be on their way.',
    tags: ['Any'],
    soon: false,
  }

  function slideOf(mode: Mode): Slide {
    const tags: readonly ModeTag[] = mode.tags ?? []
    return {
      ...mode,
      byline: `Hosted by ${mode.host.name}`,
      greeting: mode.greeting ?? '',
      tags,
      soon: false,
    }
  }

  /** A mode coming soon has no greeting or blurb yet: its hint stands in for both. */
  function soonOf(id: string, label: string, hint: string): Slide {
    const host = hostOf(id).host
    return {
      id,
      label,
      host,
      byline: `Hosted by ${host.name}`,
      greeting: '',
      blurb: hint,
      tags: [],
      soon: true,
    }
  }

  /** The roster's groups: each with its modes in the registry's order, then those coming. */
  export const ROSTER = MODE_GROUPS.map((group) => ({
    ...group,
    slides: [
      ...SHOWN.filter((mode) => mode.group === group.id && mode.soon !== true).map(slideOf),
      ...COMING_SOON.filter((mode) => mode.group === group.id).map((mode) =>
        soonOf(mode.id, mode.label, mode.hint),
      ),
    ],
  }))

  /** Every slide, in the roster's order and the random events last. */
  export const SLIDES: readonly Slide[] = [...ROSTER.flatMap((group) => group.slides), EVENTS]

  /** The slides it walks, in order: every one but those coming soon. */
  export const WALK: readonly Slide[] = SLIDES.filter((slide) => !slide.soon)

  /** The slide `by` steps from slide `i` along the walk, coming-soon slides skipped. */
  function along(i: number, by: number): number {
    let next = i
    do next = (next + by + SLIDES.length) % SLIDES.length
    while (SLIDES[next]?.soon === true)
    return next
  }

  /** How long a host stays featured before the next. */
  export const ADVANCE_MS = 6000

  /** How often the bar moves on. */
  const TICK_MS = 100

  /** A face's button, and the space between two, as the roster's styles draw them. */
  const PICK_PX = 48
  const PICK_GAP_PX = 4
</script>

<script lang="ts">
  /**
   * Home's sheet (section 8 of ideas/design.md): one mode featured at a time, its host's
   * chathead, name, greeting, blurb and tags, beside every host's face in its group. The first is drawn at random each visit; the next follow the roster.
   * Modes coming soon stand greyed at the end of their group and show only when picked.
   *
   * Every slide is drawn in the same cell and only the current one shows, so the tallest
   * sets the height and nothing under the sheet moves as they change. The region is not
   * live: a screen reader announcing every few seconds would talk over the rest of the page.
   *
   * Hovering or keyboard focus holds it until the player takes charge: a face stops on its
   * host and the bar's button stops or restarts it, and after that only they decide. Focus on
   * the featured host's own buttons always holds it, or they would turn inert under the focus.
   */
  import { onMount } from 'svelte'

  import { fitting, perRow } from '../lib/evenRows'
  import { reducedMotion } from '../lib/interlude'
  import { npcArt } from '../lib/npcs'

  let {
    onpick,
    ontry,
  }: {
    /** A mode's How to play. */
    onpick: (view: string) => void
    /** A mode's Try a question, for one with a sample. */
    ontry: (mode: string) => void
  } = $props()

  let index = $state(SLIDES.indexOf(WALK[Math.floor(Math.random() * WALK.length)] as Slide))
  let elapsed = $state(0)
  let stopped = $state(reducedMotion())
  let taken = $state(false)
  let focused = $state(false)
  let inSlide = $state(false)
  let hidden = $state(false)

  const held = $derived(stopped || hidden || inSlide || (!taken && focused))

  let fit = $state<number | null>(null)
  let roster = $state<HTMLElement | null>(null)

  $effect(() => {
    if (roster === null) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) fit = fitting(entry.contentRect.width, PICK_PX, PICK_GAP_PX)
    })
    observer.observe(roster)
    return () => observer.disconnect()
  })

  /** A group's faces at most as wide as an even share of them, so no face sits alone. */
  function rowWidth(count: number): string | null {
    if (fit === null) return null
    const across = perRow(count, fit)
    return `${across * PICK_PX + (across - 1) * PICK_GAP_PX}px`
  }

  onMount(() => {
    const onVisibility = (): void => {
      hidden = document.visibilityState === 'hidden'
    }
    onVisibility()
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  })

  $effect(() => {
    if (held) return
    const timer = setInterval(() => {
      if (elapsed + TICK_MS < ADVANCE_MS) {
        elapsed += TICK_MS
        return
      }
      elapsed = 0
      index = along(index, 1)
    }, TICK_MS)
    return () => clearInterval(timer)
  })

  function pick(i: number): void {
    taken = true
    stopped = true
    elapsed = 0
    index = i
  }

  /** One host back or on; playing or stopped stays as it was. */
  function step(by: number): void {
    index = along(index, by)
    elapsed = 0
  }

  function toggle(): void {
    taken = true
    stopped = !stopped
    elapsed = 0
  }

  /** A click focuses its button too, and only keyboard focus should hold the walk. */
  function onFocusIn(event: FocusEvent): void {
    const target = event.target
    focused = target instanceof Element && keyboardFocused(target)
    inSlide = target instanceof Element && target.closest('.slide') !== null
  }

  function onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget
    if (!(next instanceof Node) || !(event.currentTarget as Element).contains(next)) {
      focused = false
      inSlide = false
    }
  }

  function keyboardFocused(element: Element): boolean {
    try {
      return element.matches(':focus-visible')
    } catch {
      return true
    }
  }
</script>

{#snippet face(slide: Slide)}
  {const art = $derived(npcArt(slide.host.id))}
  {const i = $derived(SLIDES.indexOf(slide))}
  <button
    type="button"
    class={['pick', { on: i === index, soon: slide.soon }]}
    aria-label={slide.soon ? `${slide.label}, coming soon` : slide.label}
    aria-pressed={i === index}
    title={slide.label}
    onclick={() => pick(i)}
  >
    <img class="face {art.cut}" src={art.url} alt="" draggable="false" />
  </button>
{/snippet}

<section
  class="showcase"
  aria-labelledby="showcase-title"
  onfocusin={onFocusIn}
  onfocusout={onFocusOut}
>
  <h2 class="sr" id="showcase-title">Game modes</h2>
  <div class="featured">
    <div class="stack">
      {#each SLIDES as slide, i (slide.id)}
        {const art = $derived(npcArt(slide.host.id))}
        <div class={['slide', { on: i === index }]} inert={i !== index} data-mode={slide.id}>
          <div class="who">
            <img class="face {art.cut}" src={art.url} alt="" draggable="false" />
            <div>
              <p class="name">{slide.label}</p>
              <p class="by">{slide.byline}</p>
            </div>
          </div>
          {#if slide.greeting}<p class="greeting">“{slide.greeting}”</p>{/if}
          <p class="blurb">{slide.blurb}</p>
          <ul class="tags">
            {#if slide.soon}<li class="soon">Soon</li>{/if}
            {#each slide.tags as tag (tag)}<li>{tag}</li>{/each}
          </ul>
          {#if !slide.soon}<div class="actions">
              {#if slide.id in SAMPLES}
                <button
                  type="button"
                  class="primary"
                  aria-label="Try a question from {slide.label}"
                  onclick={() => ontry(slide.id)}
                >
                  Try a question
                </button>
              {/if}
              <button
                type="button"
                aria-label="How to play {slide.label}"
                onclick={() => onpick(slide.id)}
              >
                How to play
              </button>
            </div>{/if}
        </div>
      {/each}
    </div>
    <div class="timer">
      <span class="track" aria-hidden="true">
        <span class="fill" style:width={stopped ? '0%' : `${(elapsed / ADVANCE_MS) * 100}%`}></span>
      </span>
      <button type="button" class="control" aria-label="Previous host" onclick={() => step(-1)}>
        <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
          <path d="M7 1 L2.5 5 L7 9" />
        </svg>
      </button>
      <button
        type="button"
        class="control toggle"
        aria-label={stopped ? 'Play the hosts in turn' : 'Stop on this host'}
        onclick={toggle}
      >
        <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
          {#if stopped}
            <path d="M2.5 1 L9 5 L2.5 9 Z" />
          {:else}
            <rect x="1.5" y="1" width="2.4" height="8" />
            <rect x="6.1" y="1" width="2.4" height="8" />
          {/if}
        </svg>
      </button>
      <button type="button" class="control" aria-label="Next host" onclick={() => step(1)}>
        <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
          <path d="M3 1 L7.5 5 L3 9" />
        </svg>
      </button>
    </div>
  </div>
  <span class="split" aria-hidden="true"></span>
  <div class="roster" bind:this={roster}>
    {#each ROSTER as group (group.id)}
      <div class="group">
        <h3>{group.label}</h3>
        <div class="faces" style:max-width={rowWidth(group.slides.length)}>
          {#each group.slides as slide (slide.id)}{@render face(slide)}{/each}
        </div>
      </div>
    {/each}
    <div class="group events">
      <h3>Random events</h3>
      <div class="event">
        {@render face(SLIDES[SLIDES.length - 1] as Slide)}
        <p>In any round, a random event can drop in with a surprise question.</p>
      </div>
    </div>
  </div>
</section>

<style>
  .showcase {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 2px 22.5rem;
    gap: 1.75rem;
    padding-block: 0.25rem;
    text-align: start;
    font-family: var(--font-body);
  }

  @media (max-width: 47.98rem) {
    .showcase {
      grid-template-columns: minmax(0, 1fr);
      gap: 1rem;
    }

    .split {
      display: none;
    }
  }

  .split {
    background: repeating-linear-gradient(var(--scroll-edge) 0 6px, transparent 6px 11px);
    opacity: 0.6;
  }

  .featured {
    display: grid;
    align-content: start;
    gap: 0.9rem;
  }

  .stack {
    display: grid;
  }

  .slide {
    grid-area: 1 / 1;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    opacity: 0;
    visibility: hidden;
    transition:
      opacity 0.6s ease,
      visibility 0s linear 0.6s;
  }

  /* In after the last one has mostly gone, so the two never read as one. */
  .slide.on {
    opacity: 1;
    visibility: visible;
    transition:
      opacity 0.6s ease 0.3s,
      visibility 0s;
  }

  .slide p {
    margin: 0;
  }

  .who {
    display: grid;
    grid-template-columns: 112px minmax(0, 1fr);
    align-items: center;
    gap: 1.1rem;
  }

  .who .face {
    width: 112px;
    height: 112px;
    object-fit: contain;
  }

  .face.render {
    object-fit: cover;
    object-position: top;
    transform: scaleX(-1);
  }

  .name {
    font-family: var(--font-display);
    font-size: 2rem;
    line-height: 1.1;
  }

  .slide .by {
    margin-top: 0.35rem;
    color: var(--scroll-muted);
    font-size: 0.9rem;
    font-weight: 600;
  }

  .greeting {
    font-family: var(--font-display);
    font-size: 1.25rem;
    line-height: 1.3;
  }

  .blurb {
    max-width: 60ch;
    line-height: 1.5;
  }

  /* Every slide fills the tallest one's cell; pushing the tags and buttons to its foot keeps them
     in one place whatever the length of the greeting and blurb. */
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin: auto 0 0;
    padding: 0;
    list-style: none;
  }

  .tags li {
    padding: 0.2rem 0.65rem;
    border: 1px solid var(--scroll-muted);
    border-radius: 999px;
    font-size: 0.8rem;
    font-weight: 600;
    background: var(--scroll-muted);
    color: var(--scroll-paper);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
  }

  .timer {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    max-width: 26rem;
  }

  .track {
    flex: 1;
    height: 3px;
    overflow: hidden;
    border-radius: 2px;
    background: color-mix(in srgb, var(--scroll-muted) 30%, transparent);
  }

  .fill {
    display: block;
    height: 100%;
    background: var(--sheet-accent, var(--accent));
    transition: width 100ms linear;
  }

  .control {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    fill: none;
    stroke: var(--sheet-accent, var(--accent));
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .toggle {
    background: var(--accent);
    fill: var(--accent-ink);
    stroke: none;
  }

  .roster {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .group h3 {
    margin: 0 0 0.25rem;
    color: var(--scroll-muted);
    font-family: var(--font-body);
    font-size: 0.8rem;
    font-weight: 700;
  }

  .faces {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .events {
    padding-top: 0.6rem;
    border-top: 1px solid color-mix(in srgb, var(--scroll-muted) 40%, transparent);
  }

  .event {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .event p {
    margin: 0;
    color: var(--scroll-muted);
    font-size: 0.8rem;
    line-height: 1.35;
  }

  .pick {
    display: grid;
    flex: none;
    place-items: center;
    width: 48px;
    height: 48px;
    min-height: 0;
    padding: 0;
    border: 2px solid transparent;
    border-radius: 6px;
    background: none;
    opacity: 0.7;
  }

  .pick:hover,
  .pick.on {
    opacity: 1;
  }

  .pick.soon {
    opacity: 0.45;
  }

  .pick.soon .face {
    filter: grayscale(0.4);
  }

  .pick.soon:hover,
  .pick.soon.on {
    opacity: 0.8;
  }

  /* Where the tags would be: dashed, since it is a state rather than a kind of round. */
  .tags .soon {
    border-style: dashed;
    background: none;
    color: var(--scroll-muted);
  }

  .pick.on {
    border-color: var(--scroll-ink);
  }

  .pick .face {
    width: 40px;
    height: 40px;
    object-fit: contain;
  }

  @media (max-width: 26rem) {
    .who {
      grid-template-columns: 72px minmax(0, 1fr);
      gap: 0.75rem;
    }

    .who .face {
      width: 72px;
      height: 72px;
    }

    .name {
      font-size: 1.5rem;
    }

    .greeting {
      font-size: 1rem;
    }

    /* Two rows even where there is no Try a question, so the tags above stay level. */
    .actions {
      display: grid;
      grid-template-rows: 1fr 1fr;
    }

    .actions > :last-child {
      grid-row: 2;
    }

    .timer {
      max-width: none;
    }

    .control {
      width: 44px;
      height: 44px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .slide,
    .slide.on,
    .fill {
      transition: none;
    }
  }
</style>

<script lang="ts">
  /**
   * Every host's face on the Rounds tab, in Home's groups, with its name under it. A tap
   * ticks a face or unticks it; nothing else about a round is set here, so picking never
   * moves a face under the host's finger. The light-up chips dim the faces without a tag,
   * which keeps every face where it was rather than filtering the rows.
   *
   * A face is a checkbox under the face's label, so a keyboard and a screen reader pick the
   * same way a pointer does. Modes still being built are a plain button: it shows their
   * host on the card beside the roster and ticks nothing.
   */
  import { hostOf, modeLabel } from '../lib/modes'
  import { npcArt } from '../lib/npcs'
  import { COMING_SOON, ROSTER_TAGS, rosterRows, tagsOf } from '../lib/roster'
  import type { ModeTag } from '../lib/modes'

  let {
    playable,
    picked,
    shown,
    aside = null,
    ontoggle,
    onshow,
  }: {
    /** The modes this server plays as a round, in its order. */
    playable: readonly string[]
    picked: readonly string[]
    /** The face on the host card, outlined here. */
    shown: string | null
    /** At the far end of the chips' row: what the game adds up to. */
    aside?: string | null
    ontoggle: (id: string, on: boolean) => void
    onshow: (id: string) => void
  } = $props()

  const id = $props.id()
  let lit = $state<ModeTag | null>(null)

  const rows = $derived(rosterRows(playable, COMING_SOON))
  const counts = $derived(
    Object.fromEntries(
      ROSTER_TAGS.map((tag) => [tag, playable.filter((mode) => tagsOf(mode).includes(tag)).length]),
    ),
  )

  function labelOf(face: { id: string; soon: boolean }): string {
    if (!face.soon) return modeLabel(face.id)
    return COMING_SOON.find((mode) => mode.id === face.id)?.label ?? face.id
  }

  function note(row: { id: string; faces: { id: string; soon: boolean }[] }): string {
    if (row.id === 'events') return 'a whole round of visitors'
    const live = row.faces.filter((face) => !face.soon)
    return `${live.filter((face) => picked.includes(face.id)).length} of ${live.length}`
  }
</script>

<div class="roster">
  <div class="light" role="group" aria-label="Light up a kind of round">
    {#each ROSTER_TAGS as tag (tag)}
      <button
        type="button"
        class="chip"
        aria-pressed={lit === tag}
        onclick={() => (lit = lit === tag ? null : tag)}
      >
        {tag} <span class="n">{counts[tag]}</span>
      </button>
    {/each}
    {#if aside !== null}<p class="sum">{aside}</p>{/if}
  </div>
  <div class="rows">
    {#each rows as row (row.id)}
      <section class="shelf" aria-labelledby="{id}-{row.id}">
        <h3 id="{id}-{row.id}">{row.label} <span class="count">· {note(row)}</span></h3>
        <ul class="faces">
          {#each row.faces as face (face.id)}
            {const art = $derived(npcArt(hostOf(face.id).host.id))}
            {const on = $derived(picked.includes(face.id))}
            <li
              class={{
                on,
                soon: face.soon,
                shown: face.id === shown,
                dim: lit !== null && !tagsOf(face.id).includes(lit),
              }}
              onmouseenter={() => onshow(face.id)}
            >
              {#if face.soon}
                <button
                  type="button"
                  class="face"
                  onclick={() => onshow(face.id)}
                  onfocus={() => onshow(face.id)}
                >
                  <span class="art">
                    <img class={art.cut} src={art.url} alt="" draggable="false" />
                    <span class="badge" aria-hidden="true">Soon</span>
                  </span>
                  <span class="label">{labelOf(face)}<span class="sr">, coming soon</span></span>
                </button>
              {:else}
                <label class="face">
                  <input
                    type="checkbox"
                    class="sr"
                    checked={on}
                    onchange={(event) => ontoggle(face.id, event.currentTarget.checked)}
                    onfocus={() => onshow(face.id)}
                  />
                  <span class="art">
                    <img class={art.cut} src={art.url} alt="" draggable="false" />
                    {#if on}
                      <svg class="tick" viewBox="0 0 16 16" aria-hidden="true">
                        <circle cx="8" cy="8" r="8" />
                        <path d="M4.5 8.2 L7 10.6 L11.5 5.6" />
                      </svg>
                    {/if}
                  </span>
                  <span class="label">{labelOf(face)}</span>
                </label>
              {/if}
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  </div>
</div>

<style>
  .roster {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .light {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
  }

  .sum {
    margin: 0 0 0 auto;
    color: var(--muted);
    font-size: 0.85rem;
  }

  .chip {
    min-height: 2rem;
    padding: 0 0.75rem;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--panel-raised);
    color: var(--ink);
    font: inherit;
    font-size: 0.85rem;
    font-weight: 600;
    cursor: pointer;
  }

  .chip[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--accent-ink);
  }

  /* On a phone the chips share one row, so their counts give way to the names. */
  @container (max-width: 36rem) {
    .light {
      gap: 0.3rem;
    }

    .chip {
      flex: 1 1 auto;
      padding: 0 0.3rem;
      font-size: 0.8rem;
      white-space: nowrap;
    }

    .n {
      display: none;
    }

    /* Wide enough for a name's longest word, "Unravelling". */
    .faces {
      grid-template-columns: repeat(auto-fill, minmax(4.75rem, 1fr));
    }
  }

  @media (pointer: coarse) {
    .chip {
      min-height: 2.5rem;
    }
  }

  .n {
    font-weight: 400;
    opacity: 0.8;
  }

  .rows {
    padding: 0.2rem 0.6rem;
    background: var(--panel-raised);
    border: var(--border-width) solid color-mix(in srgb, var(--line) 60%, transparent);
    border-radius: min(var(--radius), 8px);
  }

  .shelf {
    padding: 0.35rem 0 0.4rem;
  }

  .shelf + .shelf {
    border-top: 1px dashed color-mix(in srgb, var(--line) 60%, transparent);
  }

  h3 {
    margin: 0 0 0.15rem;
    font-size: 0.85rem;
  }

  .count {
    font-weight: 400;
    color: var(--muted);
  }

  /* Empty tracks keep their width, so a short row's faces stay the size of a full one's. */
  .faces {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(4rem, 1fr));
    gap: 0.25rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
  }

  /* Holds the face's hidden checkbox: one placed against the stage would stretch it past
     the pane that scrolls the roster. */
  .face {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.25rem;
    min-height: 0;
    padding: 0.3rem 0.15rem 0.4rem;
    border: 2px solid transparent;
    border-radius: 8px;
    background: none;
    color: var(--ink);
    font: inherit;
    cursor: pointer;
  }

  .shown .face {
    border-color: color-mix(in srgb, var(--line) 70%, transparent);
  }

  /* Drawn inside the border, so ticking a face never moves the grid around it. */
  .on .face {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, transparent);
  }

  .face:has(:focus-visible),
  .face:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .soon .face {
    cursor: default;
    opacity: 0.6;
  }

  .soon img {
    filter: grayscale(0.4);
  }

  .dim .face {
    opacity: 0.28;
  }

  .art {
    position: relative;
    display: block;
    width: 3rem;
    height: 3rem;
  }

  /* A box of its own rather than percentage maximums: iOS WebKit sometimes laid a chathead
     out at its natural size. */
  .art img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
    object-position: bottom;
    filter: drop-shadow(0 2px 0 rgb(0 0 0 / 0.25));
  }

  /* A wiki render is the whole NPC, facing left: only its head, cut square and turned
     the way chatheads face. */
  .art .render {
    object-fit: cover;
    object-position: top;
    transform: scaleX(-1);
  }

  .tick {
    position: absolute;
    right: -0.4rem;
    bottom: -0.15rem;
    width: 1.15rem;
    height: 1.15rem;
  }

  .tick circle {
    fill: var(--accent);
  }

  .tick path {
    fill: none;
    stroke: var(--accent-ink);
    stroke-width: 2;
  }

  .badge {
    position: absolute;
    left: 50%;
    bottom: -0.25rem;
    transform: translateX(-50%);
    padding: 0 0.3rem;
    border-radius: 3px;
    background: var(--muted);
    color: var(--panel);
    font-size: 0.65rem;
    font-weight: 700;
    line-height: 1.4;
  }

  .label {
    font-size: 0.72rem;
    font-weight: 600;
    line-height: 1.2;
    text-align: center;
    overflow-wrap: break-word;
    hyphens: auto;
  }
</style>

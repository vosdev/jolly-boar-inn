<script lang="ts">
  /**
   * On a phone, what the last tap on the roster did: the mode, added or removed, and its
   * hint, with Undo. It stays until closed or the next tap replaces it. Moved to the end
   * of the body, because a panel with a size container would otherwise hold it rather
   * than the screen.
   */
  import { MODES, hostOf, modeLabel } from '../lib/modes'
  import { npcArt } from '../lib/npcs'

  let {
    mode,
    added,
    onundo,
    onclose,
  }: {
    mode: string
    added: boolean
    onundo: () => void
    onclose: () => void
  } = $props()

  const art = $derived(npcArt(hostOf(mode).host.id))
  const hint = $derived(MODES[mode]?.hint ?? null)

  /** Moves the strip to the body and pads the page by its height, so it never hides the foot. */
  function toBody(node: HTMLElement): () => void {
    document.body.append(node)
    const before = document.body.style.paddingBottom
    const pad = (): void => {
      document.body.style.paddingBottom = `${node.offsetHeight + 16}px`
    }
    pad()
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(pad)
    watch?.observe(node)
    return () => {
      watch?.disconnect()
      document.body.style.paddingBottom = before
      node.remove()
    }
  }
</script>

<div class="toast" {@attach toBody}>
  <img class={art.cut} src={art.url} alt="" draggable="false" />
  <p class="what">
    {modeLabel(mode)} <span class={{ added }}>{added ? 'added' : 'removed'}</span>
  </p>
  {#if hint}<p class="hint">{hint}</p>{/if}
  <button type="button" class="link undo" onclick={onundo}>Undo</button>
  <button type="button" class="close" aria-label="Close" onclick={onclose}>
    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4 L12 12 M12 4 L4 12" /></svg>
  </button>
</div>

<style>
  .toast {
    position: fixed;
    z-index: 20;
    left: 0.5rem;
    right: 0.5rem;
    bottom: calc(0.6rem + env(safe-area-inset-bottom));
    display: grid;
    grid-template-columns: 2.75rem minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 0.1rem 0.5rem;
    padding: 0.5rem 0.25rem 0.5rem 0.6rem;
    background: var(--panel-raised);
    color: var(--ink);
    border: var(--border-width) solid var(--line);
    border-radius: min(var(--radius), 8px);
    box-shadow: 0 4px 16px rgb(0 0 0 / 0.45);
  }

  img {
    grid-column: 1;
    grid-row: 1 / 3;
    width: 2.75rem;
    height: 2.75rem;
    object-fit: contain;
    object-position: bottom;
  }

  img.render {
    object-fit: cover;
    object-position: top;
    transform: scaleX(-1);
  }

  p {
    margin: 0;
  }

  .what {
    grid-column: 2;
    font-weight: 700;
    font-size: 0.9rem;
  }

  .what span {
    font-weight: 600;
    color: var(--muted);
  }

  .what .added {
    color: var(--accent);
  }

  .hint {
    grid-column: 2;
    font-size: 0.8rem;
    line-height: 1.35;
  }

  .undo,
  .close {
    grid-row: 1 / 3;
    min-width: 2.75rem;
    min-height: 2.75rem;
  }

  .undo {
    grid-column: 3;
  }

  .close {
    grid-column: 4;
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }

  .close svg {
    width: 1rem;
    height: 1rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }
</style>

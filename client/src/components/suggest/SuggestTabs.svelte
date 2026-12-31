<script lang="ts">
  /**
   * A player's suggestion form in tabs: the question, its details, and sending it, one at a
   * time. Each says whether it is done, and turns red when Send was pressed without it. All
   * can be opened at any time, so nothing holds up writing in another order.
   */
  import type { SuggestTab } from '../../lib/suggestions'

  let {
    tabs,
    open,
    onopen,
  }: { tabs: readonly SuggestTab[]; open: number; onopen: (index: number) => void } = $props()

  const buttons: HTMLButtonElement[] = $state([])

  /** Puts the keyboard and the eye at the top of the tab just opened. */
  export function focus(index: number): void {
    buttons[index]?.focus({ preventScroll: true })
    buttons[index]?.scrollIntoView?.({ block: 'nearest' })
  }
</script>

<ol class="tabs" aria-label="Steps">
  {#each tabs as tab, index (tab.title)}
    <li>
      <button
        type="button"
        class={['tab', { done: tab.done, missing: tab.missing }]}
        aria-current={index === open ? 'step' : undefined}
        bind:this={buttons[index]}
        onclick={() => onopen(index)}
      >
        <span class="dot" aria-hidden="true">
          {tab.done ? '✓' : tab.missing ? '!' : index + 1}
        </span>
        {tab.title}
        {#if tab.done || tab.missing}
          <span class="sr">{tab.done ? '(done)' : '(not finished)'}</span>
        {/if}
      </button>
    </li>
  {/each}
</ol>

<style>
  /* Edge to edge along the top of the editor's box, whose padding it steps out of. */
  .tabs {
    display: flex;
    margin: -1rem -1rem 1rem;
    padding: 0;
    list-style: none;
    border-bottom: var(--border-width) solid var(--line);
  }

  li {
    flex: 1;
    min-width: 0;
  }

  .tab {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    width: 100%;
    min-height: 3.4rem;
    padding: 0.4rem;
    border: none;
    border-bottom: 4px solid transparent;
    border-radius: 0;
    background: var(--panel);
    box-shadow: none;
    color: var(--ink);
    font-weight: 700;
  }

  li:first-child .tab {
    border-top-left-radius: min(var(--radius), 6px);
  }

  li:last-child .tab {
    border-top-right-radius: min(var(--radius), 6px);
  }

  .tab[aria-current] {
    border-bottom-color: var(--accent);
    background: var(--panel-raised);
  }

  .tab:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -4px;
  }

  .dot {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.5rem;
    height: 1.5rem;
    border: 2px solid var(--line);
    border-radius: 50%;
    background: var(--panel-raised);
    color: var(--muted);
    font-size: 0.78rem;
  }

  .done .dot {
    background: var(--ok);
    border-color: var(--ok);
    color: var(--ok-ink);
  }

  .missing {
    color: var(--bad);
  }

  .missing .dot {
    background: var(--bad);
    border-color: var(--bad);
    color: var(--bad-ink);
  }

  @media (max-width: 30rem) {
    /* A longer title takes the room a shorter one leaves. */
    li {
      flex: 1 1 auto;
    }

    .tab {
      gap: 0.35rem;
      font-size: 0.85rem;
    }
  }
</style>

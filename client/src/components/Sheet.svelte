<script lang="ts">
  /**
   * A native modal `<dialog>` that rises from the bottom of a phone, or fills it with
   * `full`, and sits in the middle of a wider screen. Shown for as long as it is mounted,
   * like `ConfirmDialog`; Escape asks the caller to close it rather than closing it here,
   * and so does a tap outside it with `outside`.
   *
   * `footer` stays below the body, which scrolls on its own, so a long sheet's Close is in
   * sight without scrolling to it.
   */
  import { onMount, type Snippet } from 'svelte'

  let {
    labelledby = undefined,
    label = undefined,
    full = false,
    wide = false,
    outside = false,
    onclose,
    children,
    footer = undefined,
  }: {
    /** The id of the heading inside that names it, or else `label`. */
    labelledby?: string
    label?: string
    full?: boolean
    /** For a form with a preview beside it: wider on a wider screen. */
    wide?: boolean
    outside?: boolean
    onclose: () => void
    children: Snippet
    footer?: Snippet
  } = $props()

  let dialog = $state<HTMLDialogElement | null>(null)

  onMount(() => {
    dialog?.showModal()
    return () => dialog?.close()
  })

  function escape(event: Event): void {
    event.preventDefault()
    onclose()
  }

  // A tap on the backdrop lands on the dialog itself, as does one on its padding.
  function tap(event: MouseEvent): void {
    if (!outside || dialog === null || event.target !== dialog) return
    const box = dialog.getBoundingClientRect()
    const within =
      event.clientX >= box.left &&
      event.clientX <= box.right &&
      event.clientY >= box.top &&
      event.clientY <= box.bottom
    if (!within) onclose()
  }
</script>

<dialog
  bind:this={dialog}
  class="sheet"
  class:full
  class:wide
  class:footed={footer !== undefined}
  aria-labelledby={labelledby}
  aria-label={label}
  oncancel={escape}
  onclick={tap}
>
  {#if footer !== undefined}
    <div class="body">{@render children()}</div>
    <div class="foot">{@render footer()}</div>
  {:else}
    {@render children()}
  {/if}
</dialog>

<style>
  .sheet {
    width: min(30rem, 100% - 2rem);
    max-height: calc(100dvh - 2rem);
    padding: 1.25rem;
    color: var(--ink);
    background: var(--panel);
    border: var(--border-width) solid var(--line);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
  }

  /* Only while open: a dialog's own display is what hides it when closed. */
  .sheet.footed[open] {
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .body {
    flex: 1 1 auto;
    min-height: 0;
    margin: -0.5rem -0.5rem 0 0;
    padding: 0.5rem 0.5rem 0 0;
    overflow-x: hidden;
    overflow-y: auto;
    scrollbar-width: thin;
  }

  .foot {
    flex: none;
    padding-top: 1rem;
  }

  .sheet::backdrop {
    background: var(--scrim);
  }

  @media (min-width: 50rem) {
    .sheet.wide {
      width: min(56rem, 100% - 2rem);
    }
  }

  @media (max-width: 49.99rem) {
    .sheet {
      width: 100%;
      max-width: none;
      margin: auto 0 0;
      border-width: var(--border-width) 0 0;
      border-radius: 14px 14px 0 0;
      padding-bottom: calc(1.25rem + env(safe-area-inset-bottom));
    }

    .sheet.full {
      height: 100dvh;
      max-height: none;
      margin: 0;
      border: none;
      border-radius: 0;
    }
  }
</style>

<script lang="ts">
  /**
   * Where a suggester adds their screenshot: chosen from their files, dropped on the box, or
   * pasted anywhere on the page, which is quickest with one still on the clipboard. It is read
   * here, and a refused one says why and leaves the last one standing.
   *
   * A file dropped beside the box is swallowed: the browser would open it and lose the form.
   */
  import type { Snippet } from 'svelte'

  import { PICTURE_TYPES, readPicture, type ReadPicture } from '../../lib/suggestPicture'

  let {
    id,
    missing,
    refuse = () => null,
    onread,
    children,
  }: {
    id: string
    /** What to say while there is no screenshot, or null to say nothing. */
    missing: string | null
    /** Why a readable picture still will not do, or null. */
    refuse?: (read: ReadPicture) => string | null
    /** Given the picture, whose URL is then the caller's to revoke. */
    onread: (read: ReadPicture) => void
    /** What may be uploaded, under the box. */
    children: Snippet
  } = $props()

  const PASTE_KEYS = /Mac/.test(navigator.userAgent) ? '⌘V' : 'Ctrl+V'

  let zone = $state<HTMLElement | null>(null)
  let reading = $state(false)
  let over = $state(false)
  let error = $state<string | null>(null)
  let name = $state<string | null>(null)

  async function take(file: File | undefined): Promise<void> {
    if (file === undefined || reading) return
    reading = true
    const read = await readPicture(file)
    reading = false
    const problem = typeof read === 'string' ? read : refuse(read)
    if (typeof read === 'string' || problem !== null) {
      if (typeof read !== 'string') URL.revokeObjectURL(read.url)
      error = problem
      return
    }
    error = null
    name = file.name
    onread(read)
  }

  function choose(event: Event & { currentTarget: HTMLInputElement }): void {
    const input = event.currentTarget
    void take(input.files?.[0])
    // Or choosing the same file again, after a paste or a refusal, would change nothing.
    input.value = ''
  }

  const carriesFiles = (event: DragEvent): boolean =>
    event.dataTransfer?.types.includes('Files') ?? false

  function dragged(event: DragEvent): void {
    if (!carriesFiles(event)) return
    event.preventDefault()
    over = true
  }

  function left(event: DragEvent): void {
    if (!zone?.contains(event.relatedTarget as Node | null)) over = false
  }

  function dropped(event: DragEvent): void {
    if (!carriesFiles(event)) return
    event.preventDefault()
    over = false
    void take(event.dataTransfer?.files[0])
  }

  function strayed(event: DragEvent): void {
    if (event.defaultPrevented || !carriesFiles(event)) return
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'none'
  }

  function pasted(event: ClipboardEvent): void {
    const file = event.clipboardData?.files[0]
    // Another tab of the form hides the box, and a dialog over it has the player's attention.
    const away = zone?.closest('[hidden]') != null || document.querySelector('dialog[open]')
    if (file === undefined || away) return
    // Text copied from some apps brings a picture of itself, and a field wants the text.
    const typing = (event.target as Element | null)?.closest?.('input, textarea') != null
    if (typing && event.clipboardData?.types.includes('text/plain')) return
    event.preventDefault()
    void take(file)
  }
</script>

<svelte:window onpaste={pasted} ondragover={strayed} ondrop={strayed} />

<div class="field">
  <label for="{id}-picture">Screenshot</label>
  <div
    class={['zone', { over }]}
    role="presentation"
    bind:this={zone}
    ondragenter={dragged}
    ondragover={dragged}
    ondragleave={left}
    ondrop={dropped}
  >
    <input
      id="{id}-picture"
      class="sr"
      type="file"
      accept={PICTURE_TYPES.join(',')}
      disabled={reading}
      onchange={choose}
    />
    <label class="target" for="{id}-picture">
      {#if name !== null}<span class="name">✓ {name}</span>{/if}
      <span class="choose">{name === null ? 'Choose a file' : 'Choose another file'}</span>
      <span class="ways">or drop it here, or paste it with {PASTE_KEYS}</span>
    </label>
  </div>
  {@render children()}
  {#if (error ?? missing) !== null}<p class="error">{error ?? missing}</p>{/if}
</div>

<style>
  .zone {
    position: relative;
    margin-bottom: 0.5rem;
    border: 2px dashed var(--line);
    border-radius: min(var(--radius), 8px);
    background: var(--panel-raised);
  }

  .zone.over,
  .zone:has(:focus-visible) {
    border-color: var(--accent);
    border-style: solid;
  }

  .target {
    display: grid;
    justify-items: center;
    gap: 0.3rem;
    margin: 0;
    padding: 1.25rem 1rem;
    text-align: center;
    cursor: pointer;
  }

  .name {
    max-width: 100%;
    overflow-wrap: anywhere;
    color: var(--ink);
  }

  .choose {
    color: var(--ink);
    font-weight: 700;
    text-decoration: underline;
  }

  .ways {
    color: var(--muted);
    font-size: 0.9rem;
  }

  /* A phone has nothing to drop, and no keys to paste with. */
  @media (hover: none) and (pointer: coarse) {
    .ways {
      display: none;
    }
  }
</style>

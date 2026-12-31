<script lang="ts">
  /**
   * The screenshot a recon photo is cut from, in a dialog as large as the screen allows, since
   * a form's column is too small to crop in. The 16:9 part to keep is drawn over it: drag it to
   * move it, a corner or the slider for its size. The dossier label is drawn where
   * players will see it, so the game's orbs can be fitted under it, and stays put as it resizes.
   *
   * On the form stand the screenshot's size and a button back to the dialog, which the form opens
   * itself on a new screenshot.
   */
  import label from '../../assets/stage/recon-label.svg'
  import { fractionAt } from '../../lib/picturePins'
  import {
    centreOf,
    CORNERS,
    cropAt,
    LEAST_SCALE,
    pulled,
    WIDE_ENOUGH,
    type Corner,
    type Crop,
    type Screenshot,
  } from '../../lib/photoCrop'

  let {
    source,
    scale = $bindable(),
    centre = $bindable(),
    oncut,
  }: {
    source: Screenshot
    /** The share of the largest cut to keep, and the cut's middle in fractions of the picture. */
    scale: number
    centre: { x: number; y: number }
    /** Told once the player lets go, not on every move. */
    oncut: () => void
  } = $props()

  const id = $props.id()
  const crop: Crop = $derived(cropAt(source.width, source.height, scale, centre))
  let dialog = $state<HTMLDialogElement | null>(null)
  let shown = $state(false)
  let cropper = $state<HTMLElement | null>(null)
  /** What a press does as it moves: takes the crop along from where it was held, or resizes it. */
  let held: { x: number; y: number } | Corner | null = null

  export function open(): void {
    shown = true
    dialog?.showModal()
  }

  function at(event: PointerEvent): { x: number; y: number } {
    return fractionAt(
      event.clientX,
      event.clientY,
      (cropper as HTMLElement).getBoundingClientRect(),
    )
  }

  function down(event: PointerEvent): void {
    cropper?.setPointerCapture(event.pointerId)
    const corner = (event.target as Element).closest<HTMLElement>('.corner')?.dataset.corner
    if (corner !== undefined) {
      held = corner as Corner
      return
    }
    const spot = at(event)
    const middle = centreOf(crop, source.width, source.height)
    const inside =
      Math.abs(spot.x - middle.x) * source.width <= crop.width / 2 &&
      Math.abs(spot.y - middle.y) * source.height <= crop.height / 2
    // A press outside the crop brings its middle there.
    held = inside ? { x: spot.x - middle.x, y: spot.y - middle.y } : { x: 0, y: 0 }
    move(event)
  }

  function move(event: PointerEvent): void {
    if (held === null) return
    const spot = at(event)
    if (typeof held === 'string') {
      const next = pulled(crop, source.width, source.height, held, spot)
      scale = next.scale
      centre = next.centre
    } else {
      centre = { x: spot.x - held.x, y: spot.y - held.y }
    }
  }

  function up(): void {
    if (held === null) return
    held = null
    settle()
  }

  function settle(): void {
    // Where the cut actually stands, so the next zoom starts from it.
    centre = centreOf(crop, source.width, source.height)
    oncut()
  }

  const percent = (part: number, whole: number): string => `${(part / whole) * 100}%`
</script>

{#snippet size()}
  <p class={['size', { small: source.width < WIDE_ENOUGH }]}>
    Screenshot size: <strong>{source.width} × {source.height}</strong> px.
    {#if source.width < WIDE_ENOUGH}
      Screenshots look sharper at {WIDE_ENOUGH}px wide or larger — try widening your game window and
      retaking it.
    {/if}
  </p>
{/snippet}

{@render size()}
<button type="button" class="again" onclick={open}>Adjust crop</button>

<dialog bind:this={dialog} aria-labelledby="{id}-title" onclose={() => (shown = false)}>
  <div class="head">
    <h2 id="{id}-title">Crop your screenshot</h2>
    <button type="button" class="primary" onclick={() => dialog?.close()}>Done</button>
  </div>
  {#if shown}
    <div class="hints">
      {@render size()}
      <p class="note">
        Drag the box to reposition it, or drag a corner to resize. Line up the orbs under the label,
        and crop out the window borders, chat buttons, and interface icons.
      </p>
    </div>
    <div class="room">
      <div
        class="cropper"
        style:aspect-ratio="{source.width} / {source.height}"
        style:--ratio={source.width / source.height}
        bind:this={cropper}
        role="presentation"
        onpointerdown={down}
        onpointermove={move}
        onpointerup={up}
        onpointercancel={up}
      >
        <img src={source.url} alt="Your screenshot, whole" draggable="false" />
        <span
          class="window"
          style:left={percent(crop.x, source.width)}
          style:top={percent(crop.y, source.height)}
          style:width={percent(crop.width, source.width)}
          style:height={percent(crop.height, source.height)}
        >
          <img class="dossier" src={label} alt="" />
          {#each CORNERS as corner (corner)}
            <span class={['corner', corner]} data-corner={corner}></span>
          {/each}
        </span>
      </div>
    </div>
    <label class="zoom">
      Crop size
      <input
        type="range"
        min={LEAST_SCALE}
        max="1"
        step="0.01"
        bind:value={scale}
        onchange={settle}
      />
    </label>
  {/if}
</dialog>

<style>
  .size {
    margin: 0 0 0.25rem;
  }

  .size.small {
    color: var(--warn);
  }

  .again {
    margin: 0.25rem 0 0.75rem;
  }

  dialog {
    width: calc(100vw - 2rem);
    max-width: none;
    height: calc(100dvh - 2rem);
    max-height: none;
    padding: 0.75rem;
    background: var(--panel);
    border: var(--border-width) solid var(--line);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
  }

  dialog[open] {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  dialog::backdrop {
    background: var(--scrim);
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }

  .head h2,
  .hints p {
    margin: 0;
  }

  .room {
    flex: 1;
    min-height: 0;
    display: grid;
    place-items: center;
    container-type: size;
  }

  /* As large as the room left, in the screenshot's own shape. */
  .cropper {
    position: relative;
    width: min(100cqw, 100cqh * var(--ratio));
    overflow: hidden;
    cursor: move;
    touch-action: none;
    user-select: none;
  }

  .cropper img {
    display: block;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  /* The kept part stays bright; the rest dims under the window's wide shadow. An outline takes
     no room, so the label lands exactly where the photo has it. */
  .window {
    position: absolute;
    outline: 2px solid var(--accent);
    box-shadow: 0 0 0 100vmax rgb(0 0 0 / 0.55);
    pointer-events: none;
  }

  /* Inside the box, so a crop to the picture's edge keeps all of it in reach. On a phone the
     box can get small, and a share of it stays free to drag it by. */
  .corner {
    position: absolute;
    width: min(2.75rem, 33%);
    height: min(2.75rem, 33%);
    cursor: nesw-resize;
    pointer-events: auto;
  }

  .nw,
  .se {
    cursor: nwse-resize;
  }

  .nw,
  .nw::before,
  .ne,
  .ne::before {
    top: 0;
  }

  .sw,
  .sw::before,
  .se,
  .se::before {
    bottom: 0;
  }

  .nw,
  .nw::before,
  .sw,
  .sw::before {
    left: 0;
  }

  .ne,
  .ne::before,
  .se,
  .se::before {
    right: 0;
  }

  .corner::before {
    content: '';
    position: absolute;
    width: 1.1rem;
    height: 1.1rem;
    background: var(--accent);
    border: 2px solid var(--accent-ink);
  }

  .zoom {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .zoom input {
    flex: 1;
  }
</style>

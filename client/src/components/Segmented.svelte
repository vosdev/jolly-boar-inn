<script lang="ts" generics="T extends string | boolean">
  /**
   * One choice of a few, as joined buttons: radios underneath, so arrow keys move
   * between them. `heading` gives the legend the look of the settings sheet's headings.
   */
  let {
    legend,
    hideLegend = false,
    heading = false,
    options,
    value = $bindable(),
    disabled = false,
  }: {
    legend: string
    hideLegend?: boolean
    heading?: boolean
    /** `why` says on hover what an option waits for. */
    options: { value: T; label: string; disabled?: boolean; why?: string | undefined }[]
    value: T | undefined
    disabled?: boolean
  } = $props()

  const name = $props.id()
</script>

<fieldset
  class={['segmented', { left: hideLegend }]}
  {disabled}
  aria-label={hideLegend ? legend : undefined}
>
  {#if !hideLegend}
    <legend class={{ 'section-title': heading }}>{legend}</legend>
  {/if}
  <span class="segments">
    {#each options as option (option.value)}
      <label title={option.why}>
        <input
          type="radio"
          {name}
          value={option.value}
          disabled={option.disabled}
          bind:group={value}
        />
        {option.label}
      </label>
    {/each}
  </span>
</fieldset>

<style>
  .segmented {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem 0.75rem;
    margin: 0;
    padding: 0;
    border: none;
    min-width: 0;
  }

  legend {
    float: left;
    padding: 0;
    color: var(--muted);
    font-size: 0.95rem;
  }

  .left {
    justify-content: flex-start;
  }

  /* Wraps rather than running off a narrow screen when a game offers many choices. */
  .segments {
    display: flex;
    flex-wrap: wrap;
    border: var(--border-width) solid var(--line);
    border-radius: min(var(--radius), 8px);
    overflow: hidden;
  }

  label {
    margin: 0;
    padding: calc(0.45rem - var(--border-give)) 0.9rem;
    color: var(--ink);
    font-size: 0.95rem;
    white-space: nowrap;
    cursor: pointer;
  }

  .segmented:disabled label,
  label:has(:disabled) {
    opacity: 0.55;
    cursor: not-allowed;
  }

  label:has(:checked) {
    background: var(--accent);
    color: var(--accent-ink);
  }

  label:has(:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: -4px;
  }

  input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }
</style>

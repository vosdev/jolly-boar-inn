<script lang="ts">
  /**
   * What's new, as a sheet opened from the footer's version: parsed from `/CHANGELOG.md`,
   * each minor or milestone with its date and markdown body, patches nested above their minor.
   */
  import {
    CHANGELOG,
    groupByMinor,
    parseChangelogDate,
    type ChangelogBlock,
    type ChangelogEntry,
    type InlineSpan,
  } from '../lib/changelog'
  import { BUILD_LABEL, RELEASES_URL, versionLabel } from '../lib/links'
  import Sheet from './Sheet.svelte'
  import SheetHead from './SheetHead.svelte'

  let { onclose }: { onclose: () => void } = $props()

  const id = $props.id()
  const groups = groupByMinor(CHANGELOG)
</script>

{#snippet head(entry: ChangelogEntry)}
  {const iso = $derived(parseChangelogDate(entry.date))}
  <span class="version">{versionLabel(entry.version)}</span>
  {#if iso !== null}
    <time datetime={iso}>{entry.date}</time>
  {:else}
    <span class="when">{entry.date}</span>
  {/if}
{/snippet}

{#snippet inline(spans: InlineSpan[])}
  {#each spans as span, i (i)}
    {#if span.kind === 'strong'}
      <strong>{span.text}</strong>
    {:else if span.kind === 'em'}
      <em>{span.text}</em>
    {:else if span.kind === 'code'}
      <code>{span.text}</code>
    {:else}
      {span.text}
    {/if}
  {/each}
{/snippet}

{#snippet body(blocks: ChangelogBlock[])}
  <div class="entry-body">
    {#each blocks as block, i (i)}
      {#if block.kind === 'heading'}
        <h3 class="subheading">{block.text}</h3>
      {:else if block.kind === 'paragraph'}
        <p class="text">{@render inline(block.spans)}</p>
      {:else}
        <ul class="bullets">
          {#each block.items as item, j (j)}
            <li>{@render inline(item)}</li>
          {/each}
        </ul>
      {/if}
    {/each}
  </div>
{/snippet}

<Sheet labelledby="{id}-title" wide full {onclose}>
  <SheetHead id="{id}-title" {onclose}>What's new</SheetHead>
  <p class="build">{BUILD_LABEL}</p>
  <ol class="groups">
    {#each groups as group (group.key)}
      <li class="group">
        {#if group.patches.length > 0}
          <ol class="patches">
            {#each group.patches as patch (patch.version)}
              <li>
                <p class="head">{@render head(patch)}</p>
                {@render body(patch.blocks)}
              </li>
            {/each}
          </ol>
        {/if}
        {#if group.minor !== null}
          <p class="head">{@render head(group.minor)}</p>
          {@render body(group.minor.blocks)}
        {/if}
      </li>
    {/each}
  </ol>
  {#snippet footer()}
    <div class="actions">
      <a class="link" href={RELEASES_URL} target="_blank" rel="noopener">All releases on GitHub</a>
      <button type="button" class="primary done" onclick={onclose}>Got it</button>
    </div>
  {/snippet}
</Sheet>

<style>
  .groups,
  .patches {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .groups {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .group + .group {
    padding-top: 1.25rem;
    border-top: 1px solid var(--line);
  }

  .patches {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin-bottom: 0.6rem;
    padding-left: 0.85rem;
    border-left: 2px solid var(--line);
  }

  p {
    margin: 0;
  }

  .build {
    margin-bottom: 1rem;
    color: var(--muted);
    font-size: 0.85rem;
    overflow-wrap: anywhere;
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.5rem;
  }

  .version {
    font-size: 1.05rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .patches .version {
    font-size: 0.95rem;
  }

  time,
  .when {
    color: var(--muted);
    font-size: 0.85rem;
  }

  .entry-body {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    margin-top: 0.3rem;
    line-height: 1.5;
  }

  .patches .entry-body {
    font-size: 0.9rem;
  }

  .subheading {
    margin: 0.55rem 0 0;
    font-size: 0.95rem;
    font-weight: 700;
  }

  .bullets {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    margin: 0;
    padding-left: 1.25rem;
    list-style: disc;
  }

  .bullets li::marker {
    color: var(--muted);
  }

  code {
    font-size: 0.9em;
    padding: 0.05rem 0.25rem;
    border-radius: 4px;
    background: var(--well);
  }

  .actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--line);
  }

  .done {
    min-width: 8rem;
  }

  @media (max-width: 49.99rem) {
    .actions {
      flex-direction: column;
      align-items: stretch;
    }

    .done {
      width: 100%;
    }
  }
</style>

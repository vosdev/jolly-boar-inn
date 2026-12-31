<script lang="ts">
  /**
   * How much the inn is played, as a sheet from the footer: games by kind and questions, in
   * total and, once there are enough to show (`shownToday`), today.
   */
  import type { PlayCounts, Plays } from '../lib/api'
  import { monthYear } from '../lib/dates'
  import { allGames, shownToday } from '../lib/plays.svelte'
  import { formatCount } from '../lib/questionCounts.svelte'
  import Sheet from './Sheet.svelte'
  import SheetHead from './SheetHead.svelte'

  let { counts, onclose }: { counts: Plays; onclose: () => void } = $props()

  const id = $props.id()

  const ROWS: { label: string; of: (counts: PlayCounts) => number; sum?: true }[] = [
    { label: 'Party games', of: (c) => c.party },
    { label: 'Solo games', of: (c) => c.solo },
    { label: 'Daily challenges', of: (c) => c.dailies },
    { label: 'All games', of: allGames, sum: true },
    { label: 'Questions played', of: (c) => c.questions },
  ]
  const games = $derived(allGames(counts.total))
  const showToday = $derived(shownToday(allGames(counts.today)) !== null)
</script>

<Sheet labelledby="{id}-title" {onclose}>
  <SheetHead id="{id}-title" {onclose}>
    {formatCount(games)}
    {games === 1 ? 'game' : 'games'} played
  </SheetHead>
  <table>
    <thead>
      <tr>
        <th scope="col" class="name">Played</th>
        {#if showToday}<th scope="col">Today</th>{/if}
        <th scope="col">In total</th>
      </tr>
    </thead>
    <tbody>
      {#each ROWS as row (row.label)}
        <tr class={{ sum: row.sum }}>
          <td class="name">{row.label}</td>
          {#if showToday}<td>{formatCount(row.of(counts.today))}</td>{/if}
          <td>{formatCount(row.of(counts.total))}</td>
        </tr>
      {/each}
    </tbody>
  </table>
  {#if counts.since !== null}
    <p class="note">Counted since {monthYear(counts.since)}.</p>
  {/if}
  {#snippet footer()}
    <button type="button" class="primary done" onclick={onclose}>Close</button>
  {/snippet}
</Sheet>

<style>
  table {
    width: 100%;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }

  th,
  td {
    width: 5.5rem;
    text-align: right;
  }

  th {
    padding: 0 0.25rem 0.3rem;
    font-weight: normal;
    color: var(--muted);
    border-bottom: 2px solid var(--line);
  }

  td {
    padding: 0.3rem 0.25rem;
    border-top: 1px solid color-mix(in srgb, var(--line) 40%, transparent);
  }

  tbody tr:first-child td {
    border-top: none;
  }

  .name {
    width: auto;
    text-align: left;
  }

  .sum {
    font-weight: 700;
  }

  .note {
    margin: 0.875rem 0 0;
  }

  .done {
    width: 100%;
  }
</style>

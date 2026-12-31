<script lang="ts">
  /**
   * Shows a round's places beside the one being marked. A round without any still has the box,
   * greyed out, so a player who looks for it learns that nothing is taken yet.
   */
  let {
    what,
    none,
    checked = $bindable(),
  }: { what: 'places' | 'spots'; none: boolean; checked: boolean } = $props()
</script>

<label class={['check', { none }]}>
  <input type="checkbox" bind:checked disabled={none} />
  Show {what} already in the game{none ? ' (none yet)' : ''}
</label>

<style>
  .none {
    color: var(--muted);
  }
</style>

<script lang="ts">
  /**
   * The table panel through a question and its reveal (section 9 of ideas/design.md):
   * Answered over Still thinking, then over No answer once it closes. Stacked on a phone
   * it is a strip at the foot, "2 of 9 answered" and the first faces, which opens the
   * panel as a sheet; a new question closes it.
   *
   * In a reveal with its results the panel is the `outcome` instead (section 10), and the
   * strip says "5 of 9 got it right" with the faces of who did.
   *
   * The item you found heads the panel, and on a phone is a square at the strip's right
   * end that opens it as a sheet, so nothing lies over the answers. An item you use has its
   * button under it, no confirm, since no item hurts when used by mistake. The button shows
   * only while the item can be used (`canUse`), from the moment the question takes answers,
   * and the phone's square is lit as long.
   *
   * `emotes` is the Emotes button, under the panel, or at the strip's left end on a phone.
   */
  import type { Snippet } from 'svelte'
  import { canUse, GONE_THIS_ROUND, itemName, shownItems, useButton } from '../lib/heldItems'

  import { petOf } from '../lib/pets'
  import type { OpenQuestion, PlayerResult, PlayerView } from '../lib/protocol'
  import { Seating } from '../lib/tableGroups'
  import type { TeamId } from '../lib/teams'
  import { Until } from '../lib/typing.svelte'
  import Icon from './Icon.svelte'
  import ItemIcon from './ItemIcon.svelte'
  import ItemSlot from './ItemSlot.svelte'
  import Emoting from './Emoting.svelte'
  import Pet from './Pet.svelte'
  import Sheet from './Sheet.svelte'
  import TablePanel from './TablePanel.svelte'

  let {
    players,
    youId,
    questionId,
    waiting,
    results = null,
    hostOnly = false,
    teams = [],
    stacked = false,
    unanswered = [],
    outcome,
    openQuestion = null,
    answered = false,
    used = null,
    onUse = () => {},
    emotes,
  }: {
    players: PlayerView[]
    youId: string | null
    questionId: string
    /** Who is still to answer, from the live count; null before one arrives. */
    waiting: string[] | null
    /** `question_closed.results`, whose keys are who answered; null while open. */
    results?: Record<string, PlayerResult> | null
    /** Nobody answers this one, so the table is one list. */
    hostOnly?: boolean
    teams?: readonly TeamId[]
    stacked?: boolean
    /** `question_closed.unanswered`, who could have answered and did not. */
    unanswered?: string[]
    /** The reveal's results, which take the panel's place. */
    outcome?: Snippet
    /** The question while it is open, for the item's button; null in its reveal. */
    openQuestion?: OpenQuestion | null
    /** We have answered it. */
    answered?: boolean
    /** The item we used on it, through its reveal. */
    used?: string | null
    onUse?: () => void
    /** The Emotes button, while we may send one. */
    emotes?: Snippet<[boolean]>
  } = $props()

  const FACES = 4

  const isUp = $derived(
    results !== null
      ? (p: PlayerView) => Object.hasOwn(results, p.id)
      : (p: PlayerView) => waiting !== null && !waiting.includes(p.id),
  )
  const seating = new Seating()
  const groups = $derived(seating.seat(players, youId, isUp, questionId, teams))
  const labels = $derived(
    results === null
      ? (['Answered', 'Still thinking'] as const)
      : (['Answered', 'No answer'] as const),
  )
  const single = $derived(hostOnly ? 'At the table' : null)
  const seated = $derived(groups.upper.length + groups.lower.length)
  const faces = $derived(
    [
      ...groups.upper.map((player) => ({ player, dim: false })),
      ...groups.lower.map((player) => ({ player, dim: true })),
    ].slice(0, FACES),
  )
  const revealing = $derived(outcome !== undefined && results !== null)
  const rightIds = $derived(
    results === null ? [] : Object.keys(results).filter((id) => results[id]?.correct === true),
  )
  const everyone = $derived(results === null ? 0 : Object.keys(results).length + unanswered.length)
  const rightFaces = $derived(
    rightIds
      .map((id) => players.find((player) => player.id === id))
      .filter((player) => player !== undefined)
      .slice(0, FACES)
      .map((player) => ({ player, dim: false })),
  )
  const summary = $derived(
    revealing
      ? `${rightIds.length} of ${everyone} got it right`
      : hostOnly
        ? `${seated} at the table`
        : `${groups.upper.length} of ${seated} answered`,
  )
  const title = $derived(revealing ? 'Results' : 'At the table')

  const held = $derived(
    youId === null
      ? null
      : ($shownItems.get(youId) ??
          players.find((player) => player.id === youId)?.item ??
          (used === null ? null : { id: used, charges: null })),
  )
  let itemOpen = $state(false)

  const answerable = new Until(() =>
    openQuestion === null ? NaN : Date.parse(openQuestion.answerable_at ?? openQuestion.opened_at),
  )
  /** The question a tap went out on, so a second tap before the reply sends nothing. */
  let sentOn = $state<string | null>(null)
  const sent = $derived(openQuestion !== null && sentOn === openQuestion.question_id)
  const useLabel = $derived(
    held !== null &&
      answerable.passed &&
      !sent &&
      canUse(held, openQuestion, answered, used !== null)
      ? useButton(held.id)
      : null,
  )

  function use(): void {
    if (openQuestion === null) return
    sentOn = openQuestion.question_id
    itemOpen = false
    onUse()
  }

  /** The question the sheet was opened on: a new one closes it. */
  let openedOn = $state<string | null>(null)
  const open = $derived(openedOn === questionId)
</script>

{#snippet panel()}
  {#if revealing}
    {@render outcome?.()}
  {:else}
    <TablePanel {groups} {youId} {labels} {single} />
  {/if}
{/snippet}

{#snippet useIt()}
  {#if useLabel !== null}
    <button type="button" class="primary use" onclick={use}>{useLabel}</button>
  {/if}
{/snippet}

{#if !stacked}
  {#if held !== null}
    <div class="slot">
      <ItemSlot {held} last={GONE_THIS_ROUND} used={used === held.id} />
      {@render useIt()}
    </div>
  {/if}
  {@render panel()}
  {@render emotes?.(false)}
{:else}
  {#if held !== null}
    <button
      type="button"
      class="item-square"
      class:ready={useLabel !== null}
      class:spent={used === held.id}
      aria-haspopup="dialog"
      aria-expanded={itemOpen}
      aria-label="{itemName(held.id, held.charges)}: {useLabel === null
        ? 'what it does'
        : 'ready to use'}"
      onclick={() => (itemOpen = true)}
    >
      <ItemIcon id={held.id} charges={held.charges} size={36} label="" />
    </button>
    {#if itemOpen}
      <Sheet label="Your item" outside onclose={() => (itemOpen = false)}>
        <div class="sheet-head">
          <h2>Your item</h2>
          <button type="button" class="glyph" aria-label="Close" onclick={() => (itemOpen = false)}>
            <Icon name="close" />
          </button>
        </div>
        <ItemSlot {held} last={GONE_THIS_ROUND} used={used === held.id} bare />
        {@render useIt()}
      </Sheet>
    {/if}
  {/if}
  {@render emotes?.(true)}
  <button
    type="button"
    class="strip"
    class:beside={held !== null}
    class:after={emotes !== undefined}
    aria-haspopup="dialog"
    aria-expanded={open}
    onclick={() => (openedOn = questionId)}
  >
    <span class="faces" aria-hidden="true">
      {#each revealing ? rightFaces : faces as { player, dim } (player.id)}
        <span class="face" class:dim>
          <Emoting playerId={player.id}><Pet pet={petOf(player)} size={30} label="" /></Emoting>
        </span>
      {/each}
    </span>
    <span class="summary">{summary}</span>
    <span class="up"><Icon name="chevron-up" /></span>
  </button>
  {#if open}
    <Sheet label={title} outside onclose={() => (openedOn = null)}>
      <div class="sheet-head">
        <h2>{title}</h2>
        <button type="button" class="glyph" aria-label="Close" onclick={() => (openedOn = null)}>
          <Icon name="close" />
        </button>
      </div>
      {@render panel()}
    </Sheet>
  {/if}
{/if}

<style>
  .slot {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .use {
    width: 100%;
    min-height: 44px;
  }

  :global(.item-slot) + .use {
    margin-top: 0.75rem;
  }

  .slot > .use {
    margin-top: 0;
  }

  .strip {
    container-type: inline-size;
    position: fixed;
    right: 0.75rem;
    bottom: calc(0.75rem + env(safe-area-inset-bottom));
    left: 0.75rem;
    z-index: 5;
    display: flex;
    align-items: center;
    gap: 0.6rem;
    min-height: 52px;
    padding: 0.35rem 0.75rem;
    background: var(--panel);
    color: var(--ink);
    border: var(--border-width) solid var(--line);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
    font-size: 0.95rem;
    text-align: left;
  }

  .strip.beside {
    right: calc(0.75rem + 52px + 0.5rem);
  }

  .strip.after {
    left: calc(0.75rem + 52px + 0.5rem);
  }

  .item-square {
    position: fixed;
    right: 0.75rem;
    bottom: calc(0.75rem + env(safe-area-inset-bottom));
    z-index: 5;
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    padding: 0;
    background: var(--panel-raised);
    border: var(--border-width) solid var(--line);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
  }

  /* Lit in the button's own colour while the item can be used. */
  .item-square.ready {
    border-color: var(--accent);
    box-shadow:
      0 0 0 2px var(--accent),
      0 0 14px 4px color-mix(in srgb, var(--warn) 65%, transparent);
  }

  .item-square.spent > :global(*) {
    opacity: 0.45;
  }

  .faces {
    display: flex;
  }

  .face {
    display: inline-flex;
    margin-right: -0.4rem;
  }

  .face.dim {
    opacity: 0.4;
    filter: grayscale(0.6);
  }

  .summary {
    flex: 1;
    padding-left: 0.5rem;
    white-space: nowrap;
  }

  /* The count is the news: between the emote and item buttons the faces make way for it. */
  @container (max-width: 18rem) {
    .face:nth-child(n + 3) {
      display: none;
    }
  }

  @container (max-width: 15rem) {
    .faces {
      display: none;
    }

    .summary {
      padding-left: 0;
    }
  }

  .up {
    display: inline-flex;
  }

  .sheet-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 0.5rem;
  }

  .sheet-head h2 {
    margin: 0;
    font-size: 1.05rem;
  }

  /* The sheet is the panel already; the panel inside it draws no second frame. */
  .sheet-head + :global(.table-panel) {
    padding: 0;
    border: none;
    background: none;
    box-shadow: none;
  }
</style>

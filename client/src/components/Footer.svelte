<script lang="ts">
  /**
   * A quiet band under every screen, the top bar's twin: links into the public pages, which
   * crawlers follow too, about the inn (what's new, the credits, Discord, the source and its
   * licence, a bond for its maker), how much it is played, and where the data comes from and how much there is. Under them Jagex's Fan
   * Content Policy notice, whose wording is Jagex's own, and what is and is not collected.
   *
   * It sits in the page's flow, never fixed, so on a long screen it is below the last
   * answer rather than over it, and on a short one the shell pushes it to the bottom.
   */
  import { tick } from 'svelte'

  import BondIcon from './BondIcon.svelte'
  import Credits from './Credits.svelte'
  import GamesPlayed from './GamesPlayed.svelte'
  import Icon from './Icon.svelte'
  import QuestionCounts from './QuestionCounts.svelte'
  import { asOfDate } from '../lib/dates'
  import { faroUrl } from '../lib/faro'
  import {
    DISCORD_URL,
    DONATE_URL,
    LICENSE_URL,
    REPO_URL,
    VERSION_LABEL,
    WIKI_URL,
  } from '../lib/links'
  import { loadPlays, playedLines, plays } from '../lib/plays.svelte'
  import { HOW_TO_PATH } from '../lib/seo'
  import { loadPricesAsOf, newestAsOf, pricesAsOf } from '../lib/pricesAsOf.svelte'
  import {
    formatCount,
    loadQuestionCounts,
    questionCounts,
    totalQuestions,
  } from '../lib/questionCounts.svelte'

  let {
    wide = false,
    navigate,
  }: {
    /** The screen above uses the wide page, so the footer's text follows it. */
    wide?: boolean
    /** The app's router; without it a link loads its page. */
    navigate?: (to: string) => void
  } = $props()

  const MODES_ANCHOR = 'how-modes'
  const PLAY = [
    { href: '/daily', label: 'Daily challenge' },
    { href: '/create', label: 'Create a room' },
    { href: HOW_TO_PATH, label: 'How to play' },
    { href: `${HOW_TO_PATH}#${MODES_ANCHOR}`, label: 'All game modes' },
  ]

  async function go(event: MouseEvent, href: string): Promise<void> {
    if (navigate === undefined) return
    // A modified click is somebody asking for a new tab; let the browser have it.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return
    }
    event.preventDefault()
    navigate(href)
    await tick()
    // A screen that swaps in its view later scrolls to the anchor itself (Home).
    const anchor = href.split('#')[1]
    if (anchor === undefined) scrollTo(0, 0)
    else document.getElementById(anchor)?.scrollIntoView()
  }

  let Changelog = $state<(typeof import('./Changelog.svelte'))['default'] | null>(null)
  let changelogFailed = $state(false)
  let showCredits = $state(false)
  let showCounts = $state(false)
  let showPlays = $state(false)

  /** Fetched on every tap until one succeeds, so the 2,000 lines of releases load on demand. */
  async function openChangelog(): Promise<void> {
    changelogFailed = false
    try {
      Changelog = (await import('./Changelog.svelte')).default
    } catch {
      changelogFailed = true
    }
  }

  const asOf = $derived(newestAsOf(pricesAsOf.byMode))
  const played = $derived(plays.counts === null ? [] : playedLines(plays.counts))
  const faroEnabled = faroUrl() !== null

  $effect(() => {
    void loadPricesAsOf()
    void loadQuestionCounts()
    void loadPlays()
  })
</script>

<footer class="footer">
  <div class={['inner', { wide }]}>
    <nav aria-label="Footer">
      <div>
        <h2>Play</h2>
        <ul>
          {#each PLAY as link (link.href)}
            <li>
              <a href={link.href} onclick={(event) => void go(event, link.href)}>{link.label}</a>
            </li>
          {/each}
        </ul>
      </div>
      <div>
        <h2>About</h2>
        <ul>
          <li>
            <button type="button" class="plain" onclick={() => void openChangelog()}>
              What's new in v{VERSION_LABEL}
            </button>
            {#if changelogFailed}<span>Couldn't load the changelog.</span>{/if}
          </li>
          <li>
            <button type="button" class="plain" onclick={() => (showCredits = true)}>
              Credits
            </button>
          </li>
          <li><a href={DISCORD_URL} target="_blank" rel="noopener noreferrer">Discord</a></li>
          <li>
            <a class="marked" href={REPO_URL} target="_blank" rel="noopener">
              <Icon name="github" />
              Source on GitHub
            </a>
            (<a href={LICENSE_URL} target="_blank" rel="noopener">AGPL-3.0</a>)
          </li>
          {#if DONATE_URL !== null}
            <li>
              <a class="marked bond" href={DONATE_URL} target="_blank" rel="noopener noreferrer">
                <BondIcon size={16} />
                Donate a bond
              </a>
            </li>
          {/if}
        </ul>
      </div>
      {#if played.length > 0}
        <div>
          <h2>Played</h2>
          <ul>
            {#each played as line (line)}
              <li>
                <button type="button" class="plain" onclick={() => (showPlays = true)}>
                  {line}
                </button>
              </li>
            {/each}
          </ul>
        </div>
      {/if}
      <div class={{ alone: played.length === 0 }}>
        <h2>Data</h2>
        <ul>
          {#if questionCounts.counts !== null}
            <li>
              <button type="button" class="plain" onclick={() => (showCounts = true)}>
                {formatCount(totalQuestions(questionCounts.counts))} questions and counting
              </button>
            </li>
          {/if}
          <li>
            <a href={WIKI_URL} target="_blank" rel="noopener">OSRS Wiki</a> (CC BY-NC-SA)
          </li>
          {#if asOf !== null}<li>GE prices as of {asOfDate(asOf)}</li>{/if}
        </ul>
      </div>
    </nav>
    <div class="small-print">
      <p>
        Created using intellectual property belonging to Jagex Limited under the terms of Jagex's
        Fan Content Policy. This content is not endorsed by or affiliated with Jagex.
      </p>
      <p>
        {#if faroEnabled}
          We measure performance and count games, rounds and questions played. No cookies, no
          personal data.
        {:else}
          We only count games, rounds and questions played. No cookies, no personal data.
        {/if}
      </p>
    </div>
  </div>
</footer>

{#if Changelog !== null}
  <Changelog onclose={() => (Changelog = null)} />
{/if}
{#if showCounts && questionCounts.counts !== null}
  <QuestionCounts counts={questionCounts.counts} onclose={() => (showCounts = false)} />
{/if}
{#if showPlays && plays.counts !== null}
  <GamesPlayed counts={plays.counts} onclose={() => (showPlays = false)} />
{/if}
{#if showCredits}
  <Credits onclose={() => (showCredits = false)} />
{/if}

<style>
  /* The bar's edge, drawn the same way: a shadow, mirrored onto the top. */
  .footer {
    background: var(--panel);
    box-shadow: 0 calc(-1 * var(--border-width)) 0 var(--line);
    color: var(--muted);
    font-size: 0.8rem;
    line-height: 1.4;
  }

  /* The screens' column, so the text lines up with the panels above it. */
  .inner.wide {
    width: min(var(--page-wide), 100% - 2rem);
  }

  .inner {
    container-type: inline-size;
    width: min(var(--page-width), 100% - 2rem);
    margin-inline: auto;
    padding: 1.25rem 0 1.5rem;
  }

  nav {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
  }

  h2 {
    margin: 0 0 0.375rem;
    color: var(--ink);
    font: 700 0.8125rem/1.4 var(--font-body);
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .small-print {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin-top: 1.125rem;
    padding-top: 0.875rem;
    border-top: 1px solid var(--line);
    text-wrap: balance;
  }

  p {
    margin: 0;
  }

  a,
  .plain {
    color: inherit;
    text-decoration: none;
    text-underline-offset: 2px;
  }

  a:hover,
  .plain:hover {
    text-decoration: underline;
  }

  .plain {
    padding: 0;
    background: none;
    border: none;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .marked {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    vertical-align: top;
  }

  .bond {
    color: var(--ink);
    font-weight: 600;
  }

  /* Four columns do not fit a phone or a narrow page, so they go two a row, spaced for a
     thumb, and Data takes a row of its own when nothing has been played. */
  @container (max-width: 43.9375rem) {
    nav {
      display: grid;
      grid-template-columns: minmax(0, 0.66fr) minmax(0, 1fr);
      gap: 1.375rem 0.875rem;
    }

    .alone {
      grid-column: 1 / -1;
    }

    h2 {
      margin-bottom: 0.625rem;
    }

    ul {
      gap: 0.75rem;
    }

    .small-print {
      margin-top: 1.375rem;
    }
  }
</style>

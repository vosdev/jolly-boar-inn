/**
 * For the component tests: Suggest as the router mounts it, its `navigate` moving it to
 * the card the address names as `App.svelte` would. `spy` sees every address it goes to.
 * A player's form is in tabs, so what a test clicks may need its tab opened first.
 */
import { fireEvent, render, screen, within } from '@testing-library/svelte'

import { cardInPath } from './lib/suggestPath'
import Suggest from './routes/Suggest.svelte'

export function renderSuggest(
  card: string | null = null,
  spy: (to: string) => void = () => {},
): ReturnType<typeof render<typeof Suggest>> {
  const view = render(Suggest, {
    card,
    navigate: (to: string) => {
      spy(to)
      const next = cardInPath(to)
      if (next !== undefined) void view.rerender({ card: next })
    },
  })
  return view
}

/** Opens a tab of the form: Question (Screenshot or Item), Details or Send. */
export async function openTab(title: string): Promise<void> {
  const steps = screen.getByRole('list', { name: 'Steps' })
  await fireEvent.click(within(steps).getByRole('button', { name: new RegExp(`^${title}`) }))
}

export async function pickDifficulty(name: 'Easy' | 'Medium' | 'Hard'): Promise<void> {
  await openTab('Details')
  await fireEvent.click(screen.getByRole('radio', { name }))
}

/** Presses Send on the last tab. */
export async function sendIt(): Promise<void> {
  await openTab('Send')
  await fireEvent.click(screen.getByRole('button', { name: 'Send to Reldo' }))
}

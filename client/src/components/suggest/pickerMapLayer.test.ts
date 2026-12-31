/** Where the suggestion form's map stands in the page. jsdom has no layout, so the rule is read. */

import { expect, it } from 'vitest'

import picker from './PickerMap.svelte?raw'

it('keeps the map and its button under the top bar as the page scrolls', () => {
  expect(/\n {2}\.map \{([^}]*)\}/.exec(picker)?.[1]).toContain('isolation: isolate;')
})

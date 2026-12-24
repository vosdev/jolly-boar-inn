/** What the full-screen map opens on once the spot picked on the small one has moved. */

import { fireEvent, render, screen, waitFor } from '@testing-library/svelte'
import L from 'leaflet'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import PlaceField from './PlaceField.svelte'
import { boxAt, middleOf, START_BOX } from '../../lib/mapBox'

vi.mock('../../lib/mapIcons', async (original) => ({
  ...(await original<typeof import('../../lib/mapIcons')>()),
  loadIcons: () => Promise.resolve(null),
}))

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
})
afterEach(() => vi.restoreAllMocks())

it('opens the full-screen map on the box where it stands now', async () => {
  const maps: L.Map[] = []
  const set = L.Map.prototype.setMaxBounds
  vi.spyOn(L.Map.prototype, 'setMaxBounds').mockImplementation(function (this: L.Map, ...args) {
    maps.push(this)
    return set.apply(this, args)
  })
  let box = null as ReturnType<typeof boxAt> | null
  const props = { reach: 100, name: 'Rellekka', onreach: () => {} }
  const onbox = (next: ReturnType<typeof boxAt>) => (box = next)
  const view = render(PlaceField, { ...props, box, onbox })
  const canvas = await waitFor(() => {
    const found = view.container.querySelector<HTMLElement>('.leaflet-container')
    expect(found).not.toBeNull()
    return found!
  })
  await waitFor(() => expect(maps).toHaveLength(1))
  // The first tap puts the box down where the finger slipped.
  await fireEvent.click(canvas, { clientX: 100, clientY: 500 })
  await waitFor(() => expect(box).not.toBeNull())
  await view.rerender({ ...props, box, onbox })
  // Then it is moved to where it belongs.
  const rellekka = boxAt({ x: 2660, y: 3660 }, START_BOX, START_BOX)
  await view.rerender({ ...props, box: rellekka, onbox })
  await fireEvent.click(screen.getByRole('button', { name: 'Full screen map' }))
  await waitFor(() => expect(maps).toHaveLength(2))
  await new Promise((done) => setTimeout(done, 50))
  const shown = maps[1]!.getBounds()
  const { x, y } = middleOf(rellekka)
  expect(shown.contains([y, x])).toBe(true)
})

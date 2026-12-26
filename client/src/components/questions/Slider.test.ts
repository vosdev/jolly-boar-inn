/** The slider by pointer, as every phone uses it. */

import { fireEvent, render, screen } from '@testing-library/svelte'
import { expect, it, vi } from 'vitest'

import Slider from './Slider.svelte'

it('follows the pointer from the press until it lifts', async () => {
  render(Slider, { low: 0, high: 100, scale: 'linear', value: 50, label: 'x', valueText: String })
  const track = screen.getByRole('slider')
  vi.spyOn(track, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 20))
  const now = () => Number(track.getAttribute('aria-valuenow'))
  await fireEvent.pointerDown(track, { clientX: 40 })
  expect(now()).toBe(20)
  await fireEvent.pointerMove(track, { clientX: 180 })
  expect(now()).toBe(90)
  await fireEvent.pointerUp(track)
  await fireEvent.pointerMove(track, { clientX: 20 })
  expect(now()).toBe(90)
})

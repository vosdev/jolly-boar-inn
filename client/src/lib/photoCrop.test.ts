import { describe, expect, it } from 'vitest'

import {
  centreOf,
  CORNERS,
  croppable,
  cropAt,
  placedAt,
  previewSize,
  pulled,
  shareOf,
} from './photoCrop'

describe('a 16:9 cut of a screenshot', () => {
  it('is the largest one, in the middle, to start with', () => {
    expect(cropAt(1920, 1080, 1)).toEqual({ x: 0, y: 0, width: 1920, height: 1080 })
    expect(cropAt(1000, 1000, 1)).toEqual({ x: 4, y: 221, width: 992, height: 558 })
    expect(cropAt(2560, 1080, 1)).toEqual({ x: 320, y: 0, width: 1920, height: 1080 })
  })

  it('is always whole steps of 16 by 9', () => {
    for (const [w, h, scale] of [
      [1366, 768, 1],
      [1000, 1000, 0.55],
      [3440, 1440, 0.7],
    ] as const) {
      const crop = cropAt(w, h, scale)
      expect(crop.width / 16).toBe(crop.height / 9)
      expect(Number.isInteger(crop.width / 16)).toBe(true)
    }
  })

  it('moves to the middle asked for and stays on the picture', () => {
    const crop = cropAt(1920, 1080, 0.5, { x: 0.25, y: 0.5 })
    expect(crop).toEqual({ x: 0, y: 270, width: 960, height: 540 })
    expect(cropAt(1920, 1080, 0.5, { x: 1, y: 1 })).toEqual({
      x: 960,
      y: 540,
      width: 960,
      height: 540,
    })
    expect(centreOf(cropAt(1920, 1080, 0.5), 1920, 1080)).toEqual({ x: 0.5, y: 0.5 })
  })

  it('never gets shorter than the server takes', () => {
    expect(cropAt(1920, 1080, 0.01).height).toBeGreaterThanOrEqual(200)
    expect(croppable(400, 400)).toBe(true)
    expect(croppable(300, 1000)).toBe(false)
  })

  it('comes back the same from the shares the server keeps', () => {
    for (const [w, h] of [
      [1637, 981],
      [998, 644],
      [3440, 1440],
    ] as const) {
      for (const scale of [0.4, 0.57, 0.83, 1]) {
        const crop = cropAt(w, h, scale, { x: 0.62, y: 0.31 })
        const placed = placedAt(shareOf(crop, w, h), w, h)
        expect(cropAt(w, h, placed.scale, placed.centre)).toEqual(crop)
      }
    }
  })

  it('is resized by its bottom left corner, the top right one staying put', () => {
    const [w, h] = [1600, 1000]
    const crop = cropAt(w, h, 0.8, { x: 0.55, y: 0.45 })
    for (const corner of [
      { x: 0.4, y: 0.5 },
      { x: 0.1, y: 0.8 },
      { x: 0, y: 1 },
    ]) {
      const { scale, centre } = pulled(crop, w, h, 'sw', corner)
      const next = cropAt(w, h, scale, centre)
      expect(next.width).not.toBe(crop.width)
      expect(next.width / 16).toBe(next.height / 9)
      expect(Math.abs(next.x + next.width - (crop.x + crop.width))).toBeLessThanOrEqual(1)
      expect(Math.abs(next.y - crop.y)).toBeLessThanOrEqual(1)
    }
    expect(pulled(crop, w, h, 'sw', { x: 0.9, y: 0.1 }).scale).toBe(0.4)
  })

  it('is resized by any corner, the opposite one staying put, and never leaves the picture', () => {
    const [w, h] = [1600, 1000]
    const crop = cropAt(w, h, 0.6, { x: 0.5, y: 0.5 })
    const fixed = (one: typeof crop, corner: string) => ({
      x: corner.endsWith('w') ? one.x + one.width : one.x,
      y: corner.startsWith('n') ? one.y + one.height : one.y,
    })
    for (const corner of CORNERS) {
      const x = corner.endsWith('w') ? -1 : 1
      const y = corner.startsWith('n') ? -1 : 1
      const sizes = [0.22, 0.38, 2].map((far) => {
        const to = { x: 0.5 + x * far, y: 0.5 + y * far }
        const { scale, centre } = pulled(crop, w, h, corner, to)
        const next = cropAt(w, h, scale, centre)
        expect(Math.abs(fixed(next, corner).x - fixed(crop, corner).x)).toBeLessThanOrEqual(1)
        expect(Math.abs(fixed(next, corner).y - fixed(crop, corner).y)).toBeLessThanOrEqual(1)
        return next.width
      })
      expect(sizes[0]).toBeLessThan(crop.width)
      expect(sizes[1]).toBeGreaterThan(crop.width)
      expect(sizes[2]).toBeGreaterThan(sizes[1]!)
    }
  })

  it('is previewed at most 1920 across, still 16:9', () => {
    expect(previewSize({ x: 0, y: 0, width: 3840, height: 2160 })).toEqual({
      width: 1920,
      height: 1080,
    })
    expect(previewSize({ x: 0, y: 0, width: 992, height: 558 })).toEqual({
      width: 992,
      height: 558,
    })
  })
})

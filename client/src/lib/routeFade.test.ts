import { describe, expect, it } from 'vitest'

import { IN_MS, OUT_MS, routeIn, routeOut } from './routeFade'
import { stubAnimations } from '../test-animate'

describe('routeFade', () => {
  it('cuts with no CSS where there are no Web Animations, so nothing calls animate', () => {
    const node = document.createElement('div')
    expect(routeOut(node)).toEqual({ duration: 0 })
    expect(routeIn(node)).toEqual({ duration: 0 })
  })

  it('fades out, then in after the old screen is gone, where Web Animations run', () => {
    const unstub = stubAnimations()
    try {
      const node = document.createElement('div')
      const out = routeOut(node)
      const into = routeIn(node)
      expect(out.duration).toBe(OUT_MS)
      expect(out.css).toBeTypeOf('function')
      expect(into.duration).toBe(IN_MS)
      expect(into.delay).toBe(OUT_MS)
    } finally {
      unstub()
    }
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'

import * as api from './api'
import { clearConfigCache, publicRooms, roomHours } from './config'

vi.mock('./api', async (importOriginal) => {
  const real = await importOriginal<typeof import('./api')>()
  return { ...real, getConfig: vi.fn() }
})

afterEach(() => {
  vi.clearAllMocks()
  clearConfigCache()
})

describe('roomHours', () => {
  it('asks the server once for every caller on the page', async () => {
    vi.mocked(api.getConfig).mockResolvedValue({ room_ttl_hours: 48, public_rooms: false })
    expect(await Promise.all([roomHours(), roomHours()])).toEqual([48, 48])
    expect(api.getConfig).toHaveBeenCalledTimes(1)
  })

  it('is null on a failure, and asks again next time', async () => {
    vi.mocked(api.getConfig).mockRejectedValueOnce(new api.ApiFailure(503, 'unavailable', 'down'))
    expect(await roomHours()).toBeNull()
    vi.mocked(api.getConfig).mockResolvedValue({ room_ttl_hours: 72, public_rooms: false })
    expect(await roomHours()).toBe(72)
  })
})

describe('publicRooms', () => {
  it('follows the server, and is false when it cannot say', async () => {
    vi.mocked(api.getConfig).mockRejectedValueOnce(new api.ApiFailure(503, 'unavailable', 'down'))
    expect(await publicRooms()).toBe(false)
    vi.mocked(api.getConfig).mockResolvedValue({ room_ttl_hours: 48, public_rooms: true })
    expect(await publicRooms()).toBe(true)
  })
})

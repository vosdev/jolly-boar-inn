<script lang="ts">
  /**
   * `map_pin`: place one pin per target on the world map, then lock them in.
   *
   * `data` arrives in the two shapes `questions/types/map_pin.py` sends: while open the prompt,
   * `pins`, `bounds` and `view`; after close the same plus `targets` and the `reach` that scored them.
   *
   * Your pet is your pin from the first tap. Once all are down, Lock in stands over the last one
   * you placed or moved. Until it is pressed the pins are this browser's alone,
   * and whatever is down when the question nearly ends goes then, the last pin repeated if some
   * were never placed: the server takes a full set or none.
   *
   * The reveal opens close on the targets for `CLOSE_MS`, where the near pins can be read, then
   * pulls back to fit everyone, so the furthest pin lands last. Labels go to the far pins first
   * (`lib/mapLabels.ts`), which keeps the wrong answers named however the near ones pile up.
   * With several pins and a crowd the map keeps to your own, and the table has the rest.
   *
   * The game's map icons and place names show at the reveal, and while open only for a mode
   * that wants them (`mapIcons`, `mapLabels`): where they help too much, the round leaves them off.
   *
   * A view without `results` is a phone beside the room's TV, which only shows your own pins.
   *
   * The map is kept from one screen to the next (`keep`): open to reveal, and on into the next
   * map question, which clears it and glides to its own opening.
   */
  import { fromStore } from 'svelte/store'

  import { reducedMotion } from '../../../lib/interlude'
  import {
    around,
    clampTile,
    type MapBounds,
    SURFACE,
    within,
    type WorldPoint,
  } from '../../../lib/map'
  import { avatarArt } from '../../../lib/pets'
  import {
    boundsOf,
    CROWD,
    filledPins,
    nearestPin,
    pinRows,
    pinsOf,
    placed as against,
    type PinRow,
    type PinTarget,
    type WireBounds,
  } from '../../../lib/pins'
  import { profile } from '../../../lib/profile'
  import { petAt, yourId } from '../../../lib/resultRows'
  import { players, you } from '../../../lib/stores'
  import { Until } from '../../../lib/typing.svelte'
  import MapView, { type MapArea, type MapLine, type MapMarker } from '../../map/MapView.svelte'
  import { sendBeforeEnd } from '../drag.svelte'
  import type { TypeViewProps } from '../props'

  interface Data {
    pins: number
    /** The photo of the place on the sheet, for a round that asks where it was taken. */
    width?: number
    /** A photo's or a minimap's file, which stands on a card over the map. */
    picture?: string
    /** A minimap's spot, in `/suggest`'s preview only. */
    minimap?: unknown
    bounds?: WireBounds
    view?: WireBounds
    /** Reveal only. */
    targets?: PinTarget[]
    /** Reveal only. */
    reach?: number
  }

  /** How long the reveal stays close, in ms. */
  const CLOSE_MS = 4000
  /** Tiles round the targets in the close view: a town and what stands round it. */
  const CLOSE_MARGIN = 150
  /** Tiles round the pins in the wide view, for their pets and labels. */
  const WIDE_MARGIN = 40
  /** What the host's bubble and the sheet cover, kept clear of the pins a reveal frames. */
  const INSET = { top: 150, right: 24, bottom: 190, left: 24 }
  /**
   * The same with a picture's card on the map (`PhotoStem`, `MinimapStem`), which stands beside the sheet on a
   * wide map and over it where the sheet spans the map (`StageView`'s stacked layout).
   */
  const PHOTO_BESIDE = { top: 150, right: 24, bottom: 300, left: 24 }
  const PHOTO_ABOVE = { top: 150, right: 24, bottom: 400, left: 24 }
  /** The TV's sheet is at the top, with any photo on it, and nobody's bubble is on the map. */
  const TV_INSET = { top: 110, right: 24, bottom: 70, left: 24 }
  const TV_PHOTO = { top: 300, right: 24, bottom: 70, left: 24 }
  const STACKED_BELOW = 1024

  let {
    data,
    revealed,
    yourValue,
    canAnswer,
    results,
    timing,
    mapIcons = false,
    mapLabels = false,
    onAnswer,
  }: TypeViewProps<WorldPoint[]> = $props()

  const q = $derived(data as unknown as Data)
  const count = $derived(q.pins)
  const bounds: MapBounds | undefined = $derived(
    q.bounds === undefined ? undefined : boundsOf(q.bounds),
  )
  const opening: MapBounds | undefined = $derived(
    q.view === undefined ? undefined : boundsOf(q.view),
  )
  const reach = $derived(q.reach ?? 1)
  let windowWidth = $state(STACKED_BELOW)
  const targets = $derived(q.targets ?? [])

  const me = fromStore(you)
  const room = fromStore(players)
  const tv = $derived(me.current?.role === 'tv')
  const inset = $derived.by(() => {
    const photo = q.width !== undefined || q.picture !== undefined || q.minimap !== undefined
    if (tv) return photo ? TV_PHOTO : TV_INSET
    if (!photo) return INSET
    return windowWidth < STACKED_BELOW ? PHOTO_ABOVE : PHOTO_BESIDE
  })

  const saved = fromStore(profile)
  /** Your row's id: your seat, or the preview's on `/suggest`, where nobody sits. */
  const myId = $derived(yourId(me.current))

  function art(id: string): string {
    return avatarArt(petAt(id, room.current, me.current, saved.current)).url
  }

  /**
   * Yours as a value of its own: whoever else connects or drops changes `players`, and a pin
   * drawn again for that would leave the finger dragging it, or the press on Lock in.
   */
  const myArt = $derived(art(myId))

  const nameOf = (id: string): string =>
    room.current.find((player) => player.id === id)?.display_name ?? '?'

  let pins = $state<WorldPoint[]>([])
  /** The pin placed or moved last, which Lock in stands over. */
  let last = $state(0)
  const sent = $derived(pinsOf(yourValue))
  const movable = $derived(canAnswer && !revealed && sent.length === 0)
  const full = $derived(pins.length === count)
  const mine = $derived(sent.length > 0 ? sent : pins)

  function pick(tile: WorldPoint): void {
    if (!movable) return
    const at = clampTile(tile, bounds ?? SURFACE)
    if (count === 1) {
      pins = [at]
      last = 0
    } else if (!full) {
      pins = [...pins, at]
      last = pins.length - 1
    } else {
      last = nearestPin(pins, at)
      pins = pins.with(last, at)
    }
  }

  const pinId = (index: number): string => `pin-${index}`

  function move(id: string, tile: WorldPoint): void {
    const index = Number(id.slice('pin-'.length))
    pins = pins.with(index, clampTile(tile, bounds ?? SURFACE))
    last = index
  }

  function tap(id: string): void {
    if (!movable || count === 1) return
    const index = Number(id.slice('pin-'.length))
    pins = pins.filter((_, at) => at !== index)
    last = pins.length - 1
  }

  sendBeforeEnd(
    () => movable && pins.length > 0,
    () => timing,
    () => filledPins(pins, count),
    (value) => onAnswer(value as WorldPoint[]),
  )

  const rows: PinRow[] = $derived(
    revealed && results != null ? pinRows(results, targets, reach) : [],
  )
  /** A phone beside the TV sees no results, and tells the story of its own pins. */
  const myPins = $derived(revealed ? against(pinsOf(yourValue), targets, reach) : [])
  const crowded = $derived(count > 1 && rows.length > CROWD)
  const shownRows: PinRow[] = $derived.by(() => {
    if (!crowded) return rows
    return rows.filter((row) => row.id === myId)
  })
  /** Furthest first, so far pins get first go at a label and near ones draw over them. */
  const farFirst = $derived([...shownRows].reverse())
  const furthest = $derived(shownRows.length > 1 ? farFirst[0]?.id : undefined)

  function tiles(off: number): string {
    const whole = Math.round(off)
    return `${whole.toLocaleString('en-GB')} ${whole === 1 ? 'tile' : 'tiles'}`
  }

  const revealMarkers: MapMarker[] = $derived.by(() => {
    if (rows.length === 0) {
      return myPins.map((pin, index) => ({
        id: pinId(index),
        at: pin.at,
        art: art(myId),
        title: 'You',
        detail: tiles(pin.off),
        tone: 'you' as const,
      }))
    }
    const youFirst = [...farFirst].sort((a, b) => Number(b.id === myId) - Number(a.id === myId))
    return youFirst.flatMap((row) => {
      const yours = row.id === myId
      const worst = Math.max(...row.pins.map((pin) => pin.off))
      return row.pins.map((pin, index) => ({
        id: `${row.id}-${index}`,
        at: pin.at,
        art: art(row.id),
        // A player is named once, on the pin that went furthest.
        title:
          pin.off === worst && row.pins.indexOf(pin) === row.pins.findIndex((p) => p.off === worst)
            ? yours
              ? 'You'
              : nameOf(row.id)
            : undefined,
        detail: tiles(pin.off),
        tone: yours ? ('you' as const) : row.id === furthest ? ('far' as const) : undefined,
        size:
          count > 1 && !yours
            ? ('small' as const)
            : row.id === furthest
              ? ('big' as const)
              : undefined,
      }))
    })
  })

  const markers: MapMarker[] = $derived(
    revealed
      ? revealMarkers
      : mine.map((at, index) => ({
          id: pinId(index),
          at,
          art: myArt,
          tone: 'you' as const,
          movable,
          action: movable && full && index === last ? 'Lock in' : undefined,
        })),
  )

  const lines: MapLine[] = $derived.by(() => {
    if (!revealed) return []
    const pinned = rows.length > 0 ? shownRows.flatMap((row) => row.pins) : myPins
    return pinned
      .filter((pin) => pin.off > 0)
      .map((pin) => ({ from: pin.at, to: pin.to, faint: count > 1 && !isMine(pin.at) }))
  })

  function isMine(at: WorldPoint): boolean {
    return pinsOf(yourValue).some((pin) => pin.x === at.x && pin.y === at.y)
  }

  const areas: MapArea[] = $derived(
    targets.map((target) => ({
      box: boundsOf(target),
      name: target.name,
      round: target.round === true,
    })),
  )

  const corners = $derived(
    targets.flatMap((target) => [
      { x: target.min_x, y: target.min_y },
      { x: target.max_x, y: target.max_y },
    ]),
  )
  const close: MapBounds | null = $derived(
    revealed && corners.length > 0 ? around(corners, CLOSE_MARGIN) : null,
  )
  const wide: MapBounds | null = $derived(
    close === null
      ? null
      : around([...corners, ...markers.map((marker) => marker.at)], WIDE_MARGIN),
  )

  const reduced = reducedMotion()
  const shownAt = Date.now()
  const pulled = new Until(() => shownAt + CLOSE_MS)

  const frame: MapBounds | null = $derived.by(() => {
    if (close === null || wide === null) return null
    if (tv || reduced || pulled.passed || within(wide, close)) return wide
    return close
  })
</script>

<svelte:window bind:innerWidth={windowWidth} />

<div class="pin-map" role="group" aria-label="World map">
  <MapView
    {bounds}
    {opening}
    keep
    fresh={!revealed}
    icons={mapIcons || revealed}
    labels={mapLabels || revealed}
    {markers}
    {lines}
    {areas}
    {frame}
    {inset}
    onpick={movable ? pick : undefined}
    onmove={move}
    ontap={tap}
    onaction={() => onAnswer(pins)}
  />
</div>

<style>
  .pin-map {
    position: relative;
    height: 100%;
    min-height: 16rem;
    overflow: hidden;
    border: 2px solid var(--line);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
  }
</style>

<script lang="ts">
  /**
   * The world map, on tiles this server holds. Leaflet loads with the first map, so a game
   * without one never fetches it. `bounds` keeps the map to a rectangle of game tiles: nothing
   * outside is requested, the view cannot leave, and a tile that straddles the edge is masked.
   *
   * A `keep` view hands its map on to a `keep` view mounting in the same turn, which takes it
   * over as it stands rather than building one and loading its tiles again: a question's map
   * stays up into its reveal and into the next map question. What stood on it fades with the
   * old words, and the view glides to the new `frame`, or for a `fresh` view, a new question,
   * to the opening.
   *
   * What stands on the map comes in as data: `markers`, `lines` and `areas`. Each change redraws
   * its whole layer, since a reveal sets them once and a player moves one pin at a time. `grips`
   * are the exception: they follow a box while one of them is dragged, and redrawing a marker
   * would drop it from under the finger, so they keep their markers and only move. Marker
   * labels are found a place after every zoom (`lib/mapLabels.ts`), in `markers`' order. `frame`
   * moves the view to a rectangle, leaving `inset` pixels clear of what lies over the map.
   * `icons` draws the game's map icons over the tiles (`lib/mapIcons.ts`) and `labels` its place
   * names (`lib/placeNames.ts`), each loaded the first time a view asks for it.
   */
  import type {
    CircleMarker,
    Coords,
    GridLayer,
    GridLayerOptions,
    LatLngBounds,
    Layer,
    LayerGroup,
    LeafletMouseEvent,
    Map as LeafletMap,
    Marker,
  } from 'leaflet'
  import { onMount, untrack } from 'svelte'

  import {
    flipRow,
    HIGHEST_ZOOM,
    LOWEST_ZOOM,
    type MapBounds,
    NATIVE_ZOOM,
    PLAY_AREA,
    RENDERED,
    SURFACE,
    TILE_SIZE,
    tileUrl,
    toLatLng,
    toWorld,
    type WorldPoint,
  } from '../../lib/map'
  import { reducedMotion } from '../../lib/interlude'
  import { ICONS_FROM_ZOOM, iconsOnTile, type IconLayer, loadIcons } from '../../lib/mapIcons'
  import { onlyCurrentLevel } from '../../lib/mapOverlay'
  import { reachLine } from '../../lib/mapBox'
  import { placeLabels, type PinLabel } from '../../lib/mapLabels'
  import { LABELS_FROM_ZOOM, labelsOnTile, type LabelLayer, loadLabels } from '../../lib/placeNames'
  import { canvasIn, handOn, type Held, takeOver } from '../../lib/keptMap'
  import { WORDS_OUT_MS } from '../../lib/stageMoves'

  export interface MapMarker {
    id: string
    at: WorldPoint
    /** The pet that stands on the pin. */
    art: string
    title?: string
    detail?: string
    tone?: 'you' | 'far'
    size?: 'small' | 'big'
    /** Can be dragged, which `onmove` hears. */
    movable?: boolean
    /** A button over the pet, which `onaction` hears. */
    action?: string
  }

  export interface MapLine {
    from: WorldPoint
    to: WorldPoint
    faint?: boolean
  }

  export interface MapArea {
    /** A box of tiles, both edges inside it. Too small to see, a ring marks it instead. */
    box: MapBounds
    name: string
    /** Draws the line this many tiles out from the box. */
    reach?: number
    /** The circle inside the square box, not the box. */
    round?: boolean
    /** Drawn quieter, for places beside the one that matters, such as those already asked. */
    faint?: boolean
  }

  export interface MapGrip {
    id: string
    at: WorldPoint
    /** The middle of what it moves, not a corner. */
    middle?: boolean
    title: string
  }

  const SMALLEST_RING = 13
  /** The most of the map's height `inset` takes: Leaflet cannot fit a frame to no height. */
  const INSET_MOST = 0.8
  /** How long a taken-over map glides to a new question's opening, in seconds. */
  const GLIDE_S = 1

  let {
    bounds,
    opening: opensOn,
    keep = false,
    fresh = false,
    icons = false,
    labels = false,
    markers = [],
    lines = [],
    areas = [],
    grips = [],
    frame = null,
    inset = { top: 24, right: 24, bottom: 24, left: 24 },
    onpick,
    onmove,
    ontap,
    onaction,
    ongrip,
  }: {
    bounds?: MapBounds
    /** Where the map opens, whole, without keeping the player there. */
    opening?: MapBounds
    /** Hands the map on, and takes one over, rather than building it each time. */
    keep?: boolean
    /** A new question on a map taken over: glide to the opening. */
    fresh?: boolean
    /** Draw the game's map icons over the tiles. */
    icons?: boolean
    /** Write the game's place names over the tiles. */
    labels?: boolean
    markers?: readonly MapMarker[]
    lines?: readonly MapLine[]
    areas?: readonly MapArea[]
    grips?: readonly MapGrip[]
    /** Where the view should be; null leaves it to the player. */
    frame?: MapBounds | null
    inset?: { top: number; right: number; bottom: number; left: number }
    /** A tap on the map, or Enter on its middle. */
    onpick?: (tile: WorldPoint) => void
    onmove?: (id: string, tile: WorldPoint) => void
    /** A tap on a marker. */
    ontap?: (id: string) => void
    /** A press on a marker's `action`. */
    onaction?: (id: string) => void
    /** A grip dragged, as it goes. */
    ongrip?: (id: string, tile: WorldPoint) => void
  } = $props()

  let host: HTMLDivElement
  /** The Leaflet module and map, once they have loaded and the frame has a size. */
  let live = $state.raw<{
    L: typeof import('leaflet')
    kept: Held
    map: LeafletMap
    pins: LayerGroup
    drawing: LayerGroup
    handles: LayerGroup
  } | null>(null)
  let marks: { box: MapBounds; ring: CircleMarker; tag: HTMLElement }[] = []
  const held = new Map<string, Marker>()
  let dragged: string | null = null
  let framed = false
  /** A map taken over glides into its first frame, rather than jumping to it. */
  let gliding = false

  function tagFor(marker: MapMarker): HTMLElement | null {
    if (marker.title === undefined) return null
    const tag = document.createElement('span')
    tag.className = 'pin-tag'
    const title = document.createElement('b')
    title.textContent = marker.title
    tag.append(title, marker.detail ?? '')
    return tag
  }

  function actionButton(
    L: typeof import('leaflet'),
    marker: MapMarker,
    label: string,
  ): HTMLElement {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'primary pin-action'
    button.textContent = label
    // A press would otherwise reach the marker as a tap, which takes a pin away, or a drag.
    L.DomEvent.disableClickPropagation(button)
    button.addEventListener('click', () => onaction?.(marker.id))
    return button
  }

  function pinElement(L: typeof import('leaflet'), marker: MapMarker): HTMLElement {
    const pin = document.createElement('div')
    pin.className = ['pin', marker.tone, marker.size].filter(Boolean).join(' ')
    pin.dataset.id = marker.id
    const art = document.createElement('img')
    art.src = marker.art
    art.alt = ''
    art.draggable = false
    const dot = document.createElement('i')
    pin.append(art, dot)
    const tag = tagFor(marker)
    if (tag !== null) pin.append(tag)
    if (marker.action !== undefined) pin.append(actionButton(L, marker, marker.action))
    return pin
  }

  function gripElement(grip: MapGrip): HTMLElement {
    const shape = document.createElement('div')
    shape.className = grip.middle === true ? 'grip middle' : 'grip'
    return shape
  }

  /** Back on its place in the box, which a drag past an edge leaves behind. */
  function settleGrip(id: string, marker: Marker): void {
    const grip = grips.find((one) => one.id === id)
    if (grip !== undefined) marker.setLatLng(toLatLng(grip.at))
  }

  /** Hides each area's name that would cover an earlier one, so a map of many stays readable. */
  function hideClashingNames(): void {
    // Measured all at once after every name is back, so the page lays out once, not per name.
    const rects = marks.map(({ tag }) => tag.getBoundingClientRect())
    const kept: DOMRect[] = []
    marks.forEach(({ tag }, index) => {
      const rect = rects[index]!
      const clash = kept.some(
        (other) =>
          rect.left < other.right &&
          other.left < rect.right &&
          rect.top < other.bottom &&
          other.top < rect.bottom,
      )
      tag.hidden = clash
      if (!clash) kept.push(rect)
    })
  }

  /** The labels' sides for this zoom, and the rings' sizes, which a zoom changes. */
  function settle(): void {
    if (live === null) return
    const { map } = live
    host.dataset.zoom = String(map.getZoom())
    const scale = 2 ** map.getZoom()
    for (const { box, ring, tag } of marks) {
      const tall = (box.maxY - box.minY + 1) * scale
      const wide = (box.maxX - box.minX + 1) * scale
      const shown = Math.max(tall, wide) >= SMALLEST_RING * 2
      ring.getElement()?.classList.toggle('gone', shown)
      tag.style.setProperty('--ring', `${shown ? tall / 2 : SMALLEST_RING}px`)
      tag.hidden = false
    }
    hideClashingNames()
    const pins = [...host.querySelectorAll<HTMLElement>('.pin')]
    const tagged = new Map(pins.map((pin) => [pin.dataset.id ?? '', pin]))
    const size = map.getSize()
    const labels: PinLabel[] = markers.flatMap((marker) => {
      const pin = tagged.get(marker.id)
      const tag = pin?.querySelector<HTMLElement>('.pin-tag')
      if (pin === undefined || tag === undefined || tag === null) return []
      const at = map.latLngToContainerPoint(toLatLng(marker.at))
      const art = pin.querySelector('img')
      return [
        {
          id: marker.id,
          x: at.x,
          y: at.y,
          width: tag.offsetWidth,
          height: tag.offsetHeight,
          pet: art?.offsetWidth ?? 0,
        },
      ]
    })
    const spots = placeLabels(labels, { width: size.x, height: size.y })
    for (const [id, spot] of spots) {
      const tag = tagged.get(id)?.querySelector<HTMLElement>('.pin-tag')
      if (tag === undefined || tag === null) continue
      tag.hidden = spot === null
      tag.dataset.spot = spot ?? ''
    }
  }

  $effect(() => {
    if (live === null) return
    const { L, pins } = live
    const shown = markers
    pins.clearLayers()
    const count = shown.length
    shown.forEach((marker, index) => {
      const pin: Marker = L.marker(toLatLng(marker.at), {
        icon: L.divIcon({ className: 'pin-host', html: pinElement(L, marker), iconSize: [0, 0] }),
        draggable: marker.movable === true,
        keyboard: marker.movable === true,
        // Dealt furthest first, so the nearest stand on top, and yours over them all.
        zIndexOffset: (marker.tone === 'you' ? count : index) * 1000,
      })
      pin.on('click', () => ontap?.(marker.id))
      pin.on('dragend', () => onmove?.(marker.id, toWorld(pin.getLatLng())))
      pin.addTo(pins)
    })
    untrack(settle)
  })

  $effect(() => {
    if (live === null) return
    const { L, drawing } = live
    drawing.clearLayers()
    for (const { from, to, faint } of lines) {
      const ends = [toLatLng(from), toLatLng(to)]
      if (faint !== true) {
        L.polyline(ends, { className: 'map-line-case', interactive: false }).addTo(drawing)
      }
      L.polyline(ends, {
        className: faint === true ? 'map-line faint' : 'map-line',
        interactive: false,
      }).addTo(drawing)
    }
    marks = areas.map(({ box, name, reach, round, faint }) => {
      const ringClass = faint === true ? 'map-ring faint' : 'map-ring'
      const whole = { ...box, maxX: box.maxX + 1, maxY: box.maxY + 1 }
      const edges = corners(whole)
      const middle = L.latLngBounds(edges).getCenter()
      // Half a tile out, so a tile whose middle is on the edge is drawn inside.
      const radius = (whole.maxX - whole.minX) / 2
      if (reach !== undefined && round === true) {
        L.circle(middle, {
          radius: radius + reach,
          className: 'map-reach',
          interactive: false,
        }).addTo(drawing)
      } else if (reach !== undefined) {
        const line = reachLine(whole, reach).map(({ x, y }): [number, number] => [y, x])
        L.polygon(line, { className: 'map-reach', interactive: false }).addTo(drawing)
      }
      if (round === true) {
        L.circle(middle, { radius, className: ringClass, interactive: false }).addTo(drawing)
      } else {
        L.rectangle(edges, { className: ringClass, interactive: false }).addTo(drawing)
      }
      const ring = L.circleMarker(middle, {
        className: ringClass,
        radius: SMALLEST_RING,
        interactive: false,
      }).addTo(drawing)
      const tag = document.createElement('span')
      tag.className = faint === true ? 'map-name faint' : 'map-name'
      tag.textContent = name
      L.marker(middle, {
        icon: L.divIcon({ className: 'pin-host', html: tag, iconSize: [0, 0] }),
        interactive: false,
        keyboard: false,
        zIndexOffset: (markers.length + 1) * 1000,
      }).addTo(drawing)
      return { box, ring, tag }
    })
    untrack(settle)
  })

  $effect(() => {
    if (live === null) return
    const { L, handles } = live
    const wanted = new Set(grips.map((grip) => grip.id))
    for (const [id, marker] of held) {
      if (wanted.has(id)) continue
      handles.removeLayer(marker)
      held.delete(id)
    }
    for (const grip of grips) {
      const standing = held.get(grip.id)
      if (standing !== undefined) {
        if (dragged !== grip.id) standing.setLatLng(toLatLng(grip.at))
        continue
      }
      const marker = L.marker(toLatLng(grip.at), {
        icon: L.divIcon({ className: 'pin-host', html: gripElement(grip), iconSize: [0, 0] }),
        draggable: true,
        keyboard: false,
        title: grip.title,
      })
      marker.on('dragstart', () => (dragged = grip.id))
      marker.on('drag', () => ongrip?.(grip.id, toWorld(marker.getLatLng())))
      marker.on('dragend', () => {
        dragged = null
        ongrip?.(grip.id, toWorld(marker.getLatLng()))
        settleGrip(grip.id, marker)
      })
      marker.addTo(handles)
      held.set(grip.id, marker)
    }
  })

  $effect(() => {
    if (live === null) return
    const { L, kept, map } = live
    if (!icons) {
      kept.icons?.remove()
      return
    }
    let stale = false
    void loadIcons().then((layer) => {
      if (stale || layer === null) return
      kept.icons ??= iconGrid(L, layer)
      if (!map.hasLayer(kept.icons)) kept.icons.addTo(map)
    })
    return () => {
      stale = true
    }
  })

  $effect(() => {
    if (live === null) return
    const { L, kept, map } = live
    if (!labels) {
      kept.labels?.remove()
      return
    }
    let stale = false
    void loadLabels().then((layer) => {
      if (stale || layer === null) return
      kept.labels ??= labelGrid(L, layer)
      if (!map.hasLayer(kept.labels)) kept.labels.addTo(map)
    })
    return () => {
      stale = true
    }
  })

  /** A tile's canvas, sized for the pixel ratio and drawn on without smoothing. */
  function tileCanvas(): { tile: HTMLCanvasElement; context: CanvasRenderingContext2D | null } {
    const tile = document.createElement('canvas')
    const ratio = window.devicePixelRatio || 1
    tile.width = tile.height = TILE_SIZE * ratio
    const context = tile.getContext('2d')
    context?.scale(ratio, ratio)
    if (context !== null) context.imageSmoothingEnabled = false
    return { tile, context }
  }

  /** A layer that writes each tile's place names onto a canvas, its glyphs tinted per colour. */
  function labelGrid(L: typeof import('leaflet'), layer: LabelLayer): GridLayer {
    const tinted = new Map<number, HTMLCanvasElement>()
    const inColour = (colour: number): HTMLCanvasElement => {
      const ready = tinted.get(colour)
      if (ready !== undefined) return ready
      const sheet = document.createElement('canvas')
      const source = layer.glyphs as HTMLImageElement
      sheet.width = source.width
      sheet.height = source.height
      const context = sheet.getContext('2d')
      if (context !== null) {
        context.drawImage(source, 0, 0)
        context.globalCompositeOperation = 'source-in'
        context.fillStyle = `#${colour.toString(16).padStart(6, '0')}`
        context.fillRect(0, 0, sheet.width, sheet.height)
      }
      tinted.set(colour, sheet)
      return sheet
    }
    const Grid = L.GridLayer.extend({
      createTile(coords: Coords): HTMLCanvasElement {
        const { tile, context } = tileCanvas()
        if (context === null) return tile
        const written = labelsOnTile(layer, coords.z, coords.x, coords.y)
        // Every shadow first, so no shadow falls over a neighbouring glyph.
        for (const [shift, colourOf] of [
          [1, () => 0],
          [0, (colour: number) => colour],
        ] as const) {
          for (const { glyph, colour, left, top } of written) {
            const [x, y, width, height] = glyph
            const sheet = inColour(colourOf(colour))
            context.drawImage(sheet, x, y, width, height, left + shift, top + shift, width, height)
          }
        }
        return tile
      },
    }) as new (options: GridLayerOptions) => GridLayer
    return onlyCurrentLevel(
      new Grid({
        tileSize: TILE_SIZE,
        minZoom: Math.min(...LABELS_FROM_ZOOM),
        maxZoom: HIGHEST_ZOOM,
        noWrap: true,
        className: 'map-labels',
        zIndex: 3,
      }),
    )
  }

  /** A layer that paints each tile's icons onto a canvas, crisp at any pixel ratio. */
  function iconGrid(L: typeof import('leaflet'), layer: IconLayer): GridLayer {
    const Grid = L.GridLayer.extend({
      createTile(coords: Coords): HTMLCanvasElement {
        const { tile, context } = tileCanvas()
        if (context === null) return tile
        for (const { sprite, left, top } of iconsOnTile(layer, coords.z, coords.x, coords.y)) {
          const cell = layer.sprites[sprite]
          if (cell === undefined) continue
          const [x, y, width, height] = cell
          context.drawImage(layer.sheet, x, y, width, height, left, top, width, height)
        }
        return tile
      },
    }) as new (options: GridLayerOptions) => GridLayer
    return onlyCurrentLevel(
      new Grid({
        tileSize: TILE_SIZE,
        minZoom: ICONS_FROM_ZOOM,
        maxZoom: HIGHEST_ZOOM,
        noWrap: true,
        className: 'map-icons',
        // Over the tiles, under the mask outside `bounds`, which is an overlay.
        zIndex: 2,
      }),
    )
  }

  $effect(() => {
    if (live === null || frame === null) return
    const { top, right, bottom, left } = inset
    const give = Math.min(1, (INSET_MOST * live.map.getSize().y) / (top + bottom))
    const fitting = {
      paddingTopLeft: [left, top * give] as [number, number],
      paddingBottomRight: [right, bottom * give] as [number, number],
    }
    // Leaflet's animated fit jumps on a big change of zoom, which a map taken over makes.
    if (gliding && !reducedMotion()) {
      live.map.flyToBounds(corners(frame), { ...fitting, duration: GLIDE_S })
    } else {
      const animate = framed && !reducedMotion()
      live.map.fitBounds(corners(frame), { ...fitting, animate, duration: 1 })
    }
    framed = true
    gliding = false
  })

  function corners(area: MapBounds): [[number, number], [number, number]] {
    return [
      [area.minY, area.minX],
      [area.maxY, area.maxX],
    ]
  }

  function ring(area: MapBounds): [number, number][] {
    return [
      [area.minY, area.minX],
      [area.minY, area.maxX],
      [area.maxY, area.maxX],
      [area.maxY, area.minX],
    ]
  }

  const pickAt = (event: LeafletMouseEvent): void => onpick?.(toWorld(event.latlng))

  /** The player has dragged or zoomed the view, which a resize then leaves alone. */
  let moved = false
  let ours = false

  function playerMoved(): void {
    if (!ours) moved = true
  }

  function ourMove(move: () => void): void {
    ours = true
    try {
      move()
    } finally {
      ours = false
    }
  }

  function pickMiddle(event: KeyboardEvent): void {
    if (live === null) return
    const container = live.map.getContainer()
    if (event.key !== 'Enter' || event.target !== container) return
    onpick?.(toWorld(live.map.getCenter()))
  }

  function build(L: typeof import('leaflet'), limit: LatLngBounds): Held {
    const canvas = canvasIn(host)
    const map = L.map(canvas, {
      crs: L.CRS.Simple,
      minZoom: LOWEST_ZOOM,
      maxZoom: HIGHEST_ZOOM,
      // Fractional zoom puts every tile on a non-integer scale, which Safari crawls at.
      zoomSnap: 1,
      maxBoundsViscosity: 1,
      attributionControl: false,
      zoomControl: false,
    })
    L.control.zoom({ position: 'topright' }).addTo(map)
    const tiles = new L.TileLayer('', {
      tileSize: TILE_SIZE,
      minNativeZoom: LOWEST_ZOOM,
      maxNativeZoom: NATIVE_ZOOM,
      minZoom: LOWEST_ZOOM,
      maxZoom: HIGHEST_ZOOM,
      noWrap: true,
      bounds: limit,
    })
    tiles.getTileUrl = (coords: Coords) => tileUrl(coords.z, coords.x, flipRow(coords.y))
    // A tile across the surface's edge brings dungeons with it, in view once zoomed out.
    L.polygon([ring(RENDERED), ring(SURFACE)], {
      className: 'map-edge',
      stroke: false,
      fillOpacity: 1,
      interactive: false,
    }).addTo(map)
    return {
      L,
      map,
      canvas,
      tiles,
      icons: null,
      labels: null,
      outside: null,
      limits: '',
      groups: [],
    }
  }

  /** Keeps the map to `bounds`, masking what lies outside, unless it already is. */
  function restrict(held: Held, limit: LatLngBounds): void {
    const { L, map, tiles } = held
    const limits = JSON.stringify(bounds ?? null)
    map.setMaxBounds(limit)
    if (held.limits === limits) return
    held.limits = limits
    tiles.options.bounds = limit
    if (map.hasLayer(tiles)) tiles.redraw()
    else tiles.addTo(map)
    held.outside?.remove()
    held.outside =
      bounds === undefined
        ? null
        : L.polygon([ring(RENDERED), ring(bounds)], {
            className: 'map-outside',
            stroke: false,
            fillOpacity: 1,
            interactive: false,
          }).addTo(map)
  }

  /** What an earlier view left on the map: gone at once, or fading with the old words. */
  function clearAway(held: Held, groups: LayerGroup[], fade: boolean): void {
    if (!fade) {
      groups.forEach((group) => group.remove())
      return
    }
    for (const group of groups) {
      group.eachLayer((layer) => {
        const element = (layer as Layer & { getElement?: () => Element | undefined }).getElement?.()
        element?.classList.add('leaving')
      })
    }
    setTimeout(() => groups.forEach((group) => held.map.removeLayer(group)), WORDS_OUT_MS)
  }

  onMount(() => {
    let held: Held | null = keep ? takeOver(host) : null
    const taken = held
    let observer: ResizeObserver | undefined
    let gone = false

    const loaded =
      taken !== null
        ? Promise.resolve(taken.L)
        : Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]).then(
            ([{ default: L }]) => L,
          )

    // A question's map is built in a hidden part of the page and moved onto the stage, and
    // Leaflet fits its view to a frame it can measure. The stage can be wide before it is
    // tall, and an opening fitted to no height is the whole world.
    const measured = () => host.clientWidth > 0 && host.clientHeight > 0
    let waiting: ResizeObserver | undefined
    const sized = new Promise<void>((done) => {
      if (measured()) return done()
      waiting = new ResizeObserver(() => {
        if (!measured()) return
        waiting?.disconnect()
        done()
      })
      waiting.observe(host)
    })

    void Promise.all([loaded, sized]).then(([L]) => {
      if (gone) return
      const limit: LatLngBounds = L.latLngBounds(corners(bounds ?? SURFACE))
      const opening = L.latLngBounds(corners(opensOn ?? bounds ?? PLAY_AREA))
      const kept = held ?? build(L, limit)
      held = kept
      const { map } = kept
      restrict(kept, limit)

      const fit = () => map.setMinZoom(map.getBoundsZoom(limit))
      fit()
      // A region or an opening shows whole. The surface fills the frame, cropping ocean instead.
      const filled = () => map.getBoundsZoom(opening, bounds === undefined && opensOn === undefined)
      if (taken === null || (fresh && reducedMotion())) {
        map.setView(opening.getCenter(), filled(), { animate: false })
      } else if (fresh) {
        map.flyTo(opening.getCenter(), filled(), { duration: GLIDE_S })
      }
      clearAway(kept, kept.groups, !reducedMotion())
      gliding = taken !== null

      map.on('click', pickAt)
      map.on('zoomend', settle)
      map.on('dragstart zoomstart', playerMoved)
      kept.canvas.addEventListener('keydown', pickMiddle)

      observer = new ResizeObserver(() => {
        // It reports once as it starts, with nothing resized, which would cut the glide short.
        // In a tab that is not open it has no size, and would come back zoomed out.
        if (!measured()) return
        const before = map.getSize()
        map.invalidateSize()
        const resized = !map.getSize().equals(before)
        // A round's first map is built while the stage still has the splash's shape, and
        // would keep the zoom it got for that until the player moved it.
        ourMove(() => {
          fit()
          if (resized && frame === null && !moved)
            map.setView(opening.getCenter(), filled(), { animate: false })
        })
        settle()
      })
      observer.observe(host)

      live = {
        L,
        kept,
        map,
        pins: L.layerGroup().addTo(map),
        drawing: L.layerGroup().addTo(map),
        handles: L.layerGroup().addTo(map),
      }
      kept.groups = [live.pins, live.drawing, live.handles]
    })

    return () => {
      gone = true
      waiting?.disconnect()
      observer?.disconnect()
      if (held === null) return
      held.map.off('click', pickAt)
      held.map.off('zoomend', settle)
      held.map.off('dragstart zoomstart', playerMoved)
      held.canvas.removeEventListener('keydown', pickMiddle)
      if (keep) handOn(held)
      else held.map.remove()
    }
  })
</script>

<div class="map" bind:this={host}></div>

<style>
  /* What stands on the map sits on panels, not on the floor `main` sets the inks for. */
  .map {
    --ink: var(--surface-ink);
    --muted: var(--surface-muted);
    width: 100%;
    height: 100%;
  }

  .map :global(.map-canvas) {
    width: 100%;
    height: 100%;
  }

  /* A tile that would be all black is not on disk, and everything outside `bounds` is black too. */
  .map :global(.leaflet-container) {
    background: var(--map-void);
  }

  .map :global(.leaving) {
    animation: -global-map-leave 150ms ease-in forwards;
    pointer-events: none;
  }

  @keyframes -global-map-leave {
    to {
      opacity: 0;
    }
  }

  .map :global(.map-outside),
  .map :global(.map-edge) {
    fill: var(--map-void);
  }

  .map :global(.leaflet-tile) {
    image-rendering: pixelated;
  }

  .map :global(.leaflet-bar a) {
    background: var(--panel);
    color: var(--ink);
    border-color: var(--line);
  }

  /* A phone pinches. */
  @media (pointer: coarse) {
    .map :global(.leaflet-control-zoom) {
      display: none;
    }
  }

  .map :global(.pin-host) {
    width: 0;
    height: 0;
  }

  .map :global(.pin) {
    --pet: 40px;
    position: absolute;
    width: 0;
    height: 0;
  }

  .map :global(.pin.small) {
    --pet: 28px;
  }

  .map :global(.pin.big) {
    --pet: 54px;
  }

  .map :global(.pin img) {
    position: absolute;
    left: calc(var(--pet) / -2);
    bottom: 3px;
    width: var(--pet);
    height: var(--pet);
    max-width: none;
    object-fit: contain;
    filter: drop-shadow(0 2px 0 rgb(0 0 0 / 0.65));
    pointer-events: auto;
  }

  /* The exact tile, which the pet would otherwise hide. */
  .map :global(.pin i) {
    position: absolute;
    left: -4px;
    top: -4px;
    width: 8px;
    height: 8px;
    border: 2px solid var(--ink);
    border-radius: 50%;
    background: var(--panel);
    box-sizing: border-box;
  }

  .map :global(.pin.you i) {
    background: var(--accent);
    border-color: var(--accent-ink);
  }

  /* Dressed like the pin tags rather than in the accent fill: most accents are greens and
     browns, the colours of the map underneath. */
  .map :global(.pin-action) {
    position: absolute;
    left: 0;
    bottom: calc(var(--pet) + 10px);
    min-height: 44px;
    transform: translateX(-50%);
    white-space: nowrap;
    pointer-events: auto;
    background: var(--panel);
    border-color: var(--accent);
    color: var(--ink);
    box-shadow:
      0 2px 0 rgb(0 0 0 / 0.6),
      0 3px 10px rgb(0 0 0 / 0.35);
  }

  .map :global(.pin-tag) {
    position: absolute;
    left: 0;
    top: 0;
    z-index: 1;
    padding: 1px 7px 2px;
    border-radius: 4px;
    background: var(--panel);
    color: var(--ink);
    font-size: 12px;
    line-height: 1.2;
    white-space: nowrap;
    text-align: center;
    box-shadow: 0 1px 0 rgb(0 0 0 / 0.55);
  }

  .map :global(.pin-tag b) {
    display: block;
    font-size: 13px;
    font-weight: 650;
  }

  .map :global(.pin.you .pin-tag) {
    background: var(--accent);
    color: var(--accent-ink);
  }

  .map :global(.pin.far .pin-tag) {
    background: var(--bad);
    color: var(--bad-ink);
  }

  .map :global(.pin-tag[data-spot='below']) {
    transform: translate(-50%, 5px);
  }

  .map :global(.pin-tag[data-spot='above']) {
    transform: translate(-50%, calc(-100% - var(--pet) - 5px));
  }

  .map :global(.pin-tag[data-spot='right']) {
    transform: translate(calc(var(--pet) / 2), calc(var(--pet) / -2 - 50%));
  }

  .map :global(.pin-tag[data-spot='left']) {
    transform: translate(calc(-100% - var(--pet) / 2), calc(var(--pet) / -2 - 50%));
  }

  .map :global(.map-ring) {
    fill: var(--panel);
    fill-opacity: 0.24;
    stroke: var(--panel);
    stroke-width: 2.5;
  }

  .map :global(.map-ring.faint) {
    fill-opacity: 0.12;
    stroke-width: 1.5;
    stroke-opacity: 0.8;
  }

  .map :global(.map-ring.gone) {
    display: none;
  }

  .map :global(.map-reach) {
    fill: none;
    stroke: var(--panel);
    stroke-width: 2;
    stroke-dasharray: 3 6;
  }

  /* Wider than it looks: Leaflet drags by the element, and a finger needs the room. */
  .map :global(.grip) {
    position: absolute;
    left: -16px;
    top: -16px;
    width: 32px;
    height: 32px;
    cursor: nwse-resize;
  }

  .map :global(.grip::after) {
    content: '';
    position: absolute;
    inset: 9px;
    background: var(--panel);
    border: 2px solid var(--ink);
    box-sizing: border-box;
  }

  .map :global(.grip.middle) {
    cursor: move;
  }

  .map :global(.grip.middle::after) {
    inset: 6px;
    border-radius: 50%;
    background: var(--accent);
    border-color: var(--accent-ink);
  }

  .map :global(.map-line) {
    fill: none;
    stroke: var(--panel);
    stroke-width: 2;
    stroke-dasharray: 7 5;
  }

  .map :global(.map-line.faint) {
    stroke-width: 1.5;
    stroke-dasharray: 4 5;
    opacity: 0.7;
  }

  .map :global(.map-line-case) {
    fill: none;
    stroke: rgb(0 0 0 / 0.45);
    stroke-width: 4.5;
  }

  .map :global(.map-name) {
    position: absolute;
    left: 0;
    top: 0;
    transform: translate(-50%, calc(-100% - var(--ring, 13px) - 4px));
    padding: 0 8px 2px;
    border: 2px solid var(--scroll-edge);
    border-radius: 4px;
    background: var(--scroll-paper);
    color: var(--scroll-ink);
    font-family: var(--font-display, serif);
    font-size: 1.1rem;
    font-weight: 700;
    white-space: nowrap;
  }

  .map :global(.map-name.faint) {
    padding: 0 5px 1px;
    border-width: 1px;
    font-size: 0.85rem;
    opacity: 0.85;
  }
</style>

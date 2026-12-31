/**
 * KGP Recon's photos are all 16:9, so every card and dialog draws them alike. A suggester's
 * screenshot is cut to that shape: they pick how much of it and which part. The screenshot goes
 * up whole with that crop, so the operator can cut it again, and the server makes the photo
 * (`app/suggestion_pictures.py`); the cut made here is only for the preview.
 *
 * A cut is whole multiples of 16 by 9 pixels, so it is exactly the shape, and at least
 * `PICTURE_MIN_SIDE` tall, as the server holds any picture.
 */

import { PICTURE_MIN_SIDE } from './suggestPicture'

export const ACROSS = 16
export const DOWN = 9
/** The widest photo previewed: the server shrinks a screenshot to this. */
export const PREVIEW_WIDTH = 1920
/** From this width a screenshot stays sharp and its orbs fit under the dossier label. */
export const WIDE_ENOUGH = 1300
/** The smallest share of the largest cut the player may zoom in to. */
export const LEAST_SCALE = 0.4

const LEAST_STEPS = Math.ceil(PICTURE_MIN_SIDE / DOWN)

export const CORNERS = ['nw', 'ne', 'sw', 'se'] as const
export type Corner = (typeof CORNERS)[number]

export interface Crop {
  x: number
  y: number
  width: number
  height: number
}

/** A crop as fractions of its picture, as the server takes it; 16:9, so it has no height. */
export interface CropShare {
  x: number
  y: number
  width: number
}

/** A whole screenshot to cut, at the URL it is drawn by. */
export interface Screenshot {
  url: string
  width: number
  height: number
}

/** Whether a `width` by `height` picture holds a 16:9 cut no smaller than the server takes. */
export function croppable(width: number, height: number): boolean {
  return Math.min(Math.floor(width / ACROSS), Math.floor(height / DOWN)) >= LEAST_STEPS
}

/**
 * The 16:9 cut of a `width` by `height` picture at `scale` of the largest, its middle as near
 * `centre` (fractions of the picture) as the picture allows.
 */
export function cropAt(
  width: number,
  height: number,
  scale: number,
  centre: { x: number; y: number } = { x: 0.5, y: 0.5 },
): Crop {
  const most = Math.min(Math.floor(width / ACROSS), Math.floor(height / DOWN))
  // A scale worked out from a crop can fall a hair short of the whole step it came from.
  const steps = Math.min(most, Math.max(LEAST_STEPS, Math.floor(most * scale + 1e-6)))
  const wide = steps * ACROSS
  const tall = steps * DOWN
  const clamp = (value: number, room: number) => Math.min(room, Math.max(0, Math.round(value)))
  return {
    x: clamp(centre.x * width - wide / 2, width - wide),
    y: clamp(centre.y * height - tall / 2, height - tall),
    width: wide,
    height: tall,
  }
}

/** The middle of `crop`, in fractions of the picture it was cut from. */
export function centreOf(crop: Crop, width: number, height: number): { x: number; y: number } {
  return { x: (crop.x + crop.width / 2) / width, y: (crop.y + crop.height / 2) / height }
}

/**
 * The scale and middle of `crop` with its `corner` pulled to `to`, a fraction of the `width` by
 * `height` picture, and the corner opposite left where it stands.
 */
export function pulled(
  crop: Crop,
  width: number,
  height: number,
  corner: Corner,
  to: { x: number; y: number },
): { scale: number; centre: { x: number; y: number } } {
  const west = corner.endsWith('w')
  const north = corner.startsWith('n')
  const fixedX = west ? crop.x + crop.width : crop.x
  const fixedY = north ? crop.y + crop.height : crop.y
  const wide = west ? fixedX - to.x * width : to.x * width - fixedX
  const tall = north ? fixedY - to.y * height : to.y * height - fixedY
  const roomX = west ? fixedX : width - fixedX
  const roomY = north ? fixedY : height - fixedY
  const wanted = Math.max(wide, (tall * ACROSS) / DOWN)
  const room = Math.min(roomX, (roomY * ACROSS) / DOWN)
  const most = Math.min(Math.floor(width / ACROSS), Math.floor(height / DOWN)) * ACROSS
  const scale = Math.max(LEAST_SCALE, Math.min(wanted, room) / most)
  const next = cropAt(width, height, scale)
  return {
    scale,
    centre: {
      x: (fixedX + ((west ? -1 : 1) * next.width) / 2) / width,
      y: (fixedY + ((north ? -1 : 1) * next.height) / 2) / height,
    },
  }
}

/** `crop` of a `width` by `height` picture, as the server takes it. */
export function shareOf(crop: Crop, width: number, height: number): CropShare {
  return { x: crop.x / width, y: crop.y / height, width: crop.width / width }
}

/** The scale and middle `cropAt` gives `share` back for. */
export function placedAt(
  share: CropShare,
  width: number,
  height: number,
): { scale: number; centre: { x: number; y: number } } {
  const wide = share.width * width
  const most = Math.min(Math.floor(width / ACROSS), Math.floor(height / DOWN))
  return {
    scale: wide / ACROSS / most,
    centre: { x: share.x + share.width / 2, y: share.y + (wide * DOWN) / ACROSS / 2 / height },
  }
}

/** The size `crop` is previewed at: itself, or `PREVIEW_WIDTH` across, still whole steps. */
export function previewSize(crop: Crop): { width: number; height: number } {
  const steps = Math.min(crop.width, PREVIEW_WIDTH) / ACROSS
  const whole = Math.floor(steps)
  return { width: whole * ACROSS, height: whole * DOWN }
}

function loaded(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('unreadable'))
    image.src = url
  })
}

/** The picture at `url` with its size, to cut. */
export async function screenshotAt(url: string): Promise<Screenshot> {
  const image = await loaded(url)
  return { url, width: image.naturalWidth, height: image.naturalHeight }
}

/** `crop` of the picture at `url`, drawn out as a JPEG to preview. */
export async function cut(url: string, crop: Crop): Promise<Screenshot> {
  const image = await loaded(url)
  const { width, height } = previewSize(crop)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (context === null) throw new Error('no canvas')
  context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height)
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (made) => (made ? resolve(made) : reject(new Error('no blob'))),
      'image/jpeg',
      0.92,
    ),
  )
  return { url: URL.createObjectURL(blob), width, height }
}

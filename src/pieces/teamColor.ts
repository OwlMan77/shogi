import * as THREE from 'three'
import type { Side } from './data'

/**
 * Team colouring without separate models: the strongly saturated red and blue
 * areas of a character's texture (lacing, sashes, saddle cloths, a dragon's
 * hide) are shifted to the team's hue. Skin, gold, steel, wood and black
 * lacquer sit outside those hue bands and are left alone.
 */
const TEAM_HUE: Record<Side, number> = { sente: 6, gote: 216 }

const cache = new Map<string, THREE.Texture>()

function isAccent(h: number, s: number, l: number) {
  if (l < 0.07 || l > 0.92) return false
  // The wider band needs more saturation, so skin and brown hide stay out of it.
  const red = ((h >= 338 || h <= 10) && s > 0.5) || ((h >= 330 || h <= 18) && s > 0.62)
  const blue = h >= 195 && h <= 255 && s > 0.3
  return red || blue
}

function hueToRgb(p: number, q: number, t: number) {
  if (t < 0) t += 1
  if (t > 1) t -= 1
  if (t < 1 / 6) return p + (q - p) * 6 * t
  if (t < 1 / 2) return q
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
  return p
}

export function teamTexture(src: THREE.Texture, side: Side): THREE.Texture {
  const key = `${src.uuid}:${side}`
  const hit = cache.get(key)
  if (hit) return hit

  const image = src.image as CanvasImageSource & { width: number; height: number }
  const canvas = document.createElement('canvas')
  // Capped at 1024px: a full board would otherwise hold a lot of canvas memory.
  const shrink = Math.min(1, 1024 / Math.max(image.width, image.height))
  canvas.width = Math.round(image.width * shrink)
  canvas.height = Math.round(image.height * shrink)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = pixels.data
  const target = TEAM_HUE[side] / 360

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255
    const max = Math.max(r, g, b), min = Math.min(r, g, b)
    const delta = max - min
    if (delta < 0.08) continue // grey: nothing to shift
    const l = (max + min) / 2
    const s = delta / (1 - Math.abs(2 * l - 1))
    let h = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4
    h = (h * 60 + 360) % 360
    if (!isAccent(h, s, l)) continue
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s
    const p = 2 * l - q
    d[i] = Math.round(hueToRgb(p, q, target + 1 / 3) * 255)
    d[i + 1] = Math.round(hueToRgb(p, q, target) * 255)
    d[i + 2] = Math.round(hueToRgb(p, q, target - 1 / 3) * 255)
  }
  ctx.putImageData(pixels, 0, 0)

  const out = new THREE.CanvasTexture(canvas)
  out.flipY = src.flipY
  out.colorSpace = src.colorSpace
  out.wrapS = src.wrapS
  out.wrapT = src.wrapT
  out.channel = src.channel
  out.anisotropy = src.anisotropy
  out.offset.copy(src.offset)
  out.repeat.copy(src.repeat)
  cache.set(key, out)
  return out
}

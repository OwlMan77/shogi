import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { atFullRate } from './pace'

/** Canvas pixels per CSS pixel: never sharper than MAX or than the screen itself, never coarser than MIN. */
const MAX = 1.75
const MIN = 0.75
const STEP = 0.15
/** A window of frames slower than this on average (about 48 a second) costs a step of resolution. */
const SLOW_MS = 21
/** Frames longer than this are a hidden tab or a stall, not the machine's pace: they are not counted. */
const IGNORE_MS = 120
const WINDOW = 90
/** Seconds after the canvas appears before frames are judged: models are still being handed to the GPU. */
const SETTLE = 5

const sharpest = () => Math.min(MAX, window.devicePixelRatio || 1)
/** Start at the screen's own sharpness, up to 1.5, and let the pacer find the rest. */
export const startingDpr = () => Math.min(1.5, sharpest())

/**
 * Trades resolution for frame rate. When frames run slow the canvas is drawn a step coarser;
 * after a long smooth stretch it tries a step sharper, and remembers a level that proved
 * too much so it does not keep going back to it.
 */
export function ResolutionPacer({ dpr, onChange }: { dpr: number; onChange: (dpr: number) => void }) {
  const s = useRef({ sum: 0, n: 0, smooth: 0, ceiling: Infinity, age: 0 })
  useFrame((_, dt) => {
    const ms = dt * 1000
    const m = s.current
    if ((m.age += Math.min(dt, 0.1)) < SETTLE) return
    // Frames held to the idle rate say nothing about what the machine can do.
    if (ms > IGNORE_MS || document.hidden || !atFullRate()) { m.sum = 0; m.n = 0; return }
    m.sum += ms
    if (++m.n < WINDOW) return
    const mean = m.sum / m.n
    m.sum = 0
    m.n = 0
    if (mean > SLOW_MS) {
      m.smooth = 0
      if (dpr > MIN) { m.ceiling = dpr; onChange(Math.max(MIN, +(dpr - STEP).toFixed(2))) }
    } else if (++m.smooth >= 6) {
      // Six smooth windows in a row: there may be room to spare.
      m.smooth = 0
      const up = Math.min(sharpest(), +(dpr + STEP).toFixed(2))
      if (up > dpr && up < m.ceiling) onChange(up)
    }
  })
  return null
}

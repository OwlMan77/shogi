import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { now } from '../pieces/data'

/**
 * A standing army only sways, and thirty frames a second shows that as well as sixty at
 * half the work. So the canvas draws at IDLE_FPS while the board is at rest, and at the
 * full rate of the screen while a move is playing or the camera is being turned.
 * The canvas must be on frameloop="demand": this component is what asks for each frame.
 */
const IDLE_FPS = 30
let fullUntil = 0

/** Ask for the full frame rate of the screen for the next few seconds. */
export function keepFullRate(seconds: number) {
  fullUntil = Math.max(fullUntil, now() + seconds)
}

export const atFullRate = () => now() < fullUntil

/** `active` holds the full rate while it is true, and for a moment after so the motion settles. */
export function FramePacer({ active }: { active: boolean }) {
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    if (!active) return
    // Renew the hold for as long as the board stays active; it lapses 2.5 seconds after.
    keepFullRate(2.5)
    const id = window.setInterval(() => keepFullRate(2.5), 500)
    return () => clearInterval(id)
  }, [active])
  useEffect(() => {
    let id = 0
    let last = 0
    const tick = (t: number) => {
      id = requestAnimationFrame(tick)
      // Two milliseconds of slack, so a 60 Hz screen lands on every second frame and not every third.
      if (atFullRate() || t - last >= 1000 / IDLE_FPS - 2) { last = t; invalidate() }
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [invalidate])
  return null
}

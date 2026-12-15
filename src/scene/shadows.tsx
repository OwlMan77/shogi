import { useEffect } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { now } from '../pieces/data'

/**
 * Drawing the shadow map means drawing every piece a second time, so it is only redone
 * while something on the field is changing. A standing army keeps the shadows it has:
 * the idle sway of a soldier is too small to show in them.
 */
let liveUntil = 0

/** Ask for fresh shadows on every frame for the next few seconds. */
export function keepShadowsLive(seconds: number) {
  liveUntil = Math.max(liveUntil, now() + seconds)
}

export const shadowsLive = () => now() < liveUntil

/**
 * Put one inside the canvas. `live` holds the shadows fresh while it is true, and for a
 * moment after, so whatever was moving has settled. Changing `watch` does the same once:
 * pass whatever identifies the position on the board.
 */
export function ShadowPacer({ live, watch }: { live: boolean; watch: unknown }) {
  const gl = useThree((s) => s.gl)
  useEffect(() => {
    const before = gl.shadowMap.autoUpdate
    gl.shadowMap.autoUpdate = false
    return () => { gl.shadowMap.autoUpdate = before }
  }, [gl])
  useEffect(() => { keepShadowsLive(3) }, [watch])
  // Runs before the frame is drawn; whoever draws it redoes the shadows when this is set.
  useFrame(() => {
    if (live) keepShadowsLive(2.5)
    gl.shadowMap.needsUpdate = shadowsLive()
  })
  return null
}

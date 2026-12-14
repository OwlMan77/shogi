import { useMemo } from 'react'
import type { ReactNode } from 'react'
import * as THREE from 'three'
import { COLORS, PALETTE } from './data'
import type { Side } from './data'

type V3 = [number, number, number]
const UP = new THREE.Vector3(0, 1, 0)

export function Mat({ c, metal = false, flat = false, rough }: { c: string; metal?: boolean; flat?: boolean; rough?: number }) {
  return (
    <meshStandardMaterial
      color={c}
      metalness={metal ? 0.45 : 0}
      roughness={rough ?? (metal ? 0.38 : 0.78)}
      flatShading={flat}
      side={THREE.DoubleSide}
    />
  )
}

/** Tapered capsule between two local points: r0 at `from`, r1 at `to`. */
export function Seg({ from, to, r0, r1, c, metal, flat }: { from: V3; to: V3; r0: number; r1?: number; c: string; metal?: boolean; flat?: boolean }) {
  const rEnd = r1 ?? r0
  const { pos, quat, len } = useMemo(() => {
    const a = new THREE.Vector3(...from)
    const b = new THREE.Vector3(...to)
    const d = b.clone().sub(a)
    const len = d.length()
    return {
      pos: a.clone().addScaledVector(d, 0.5),
      quat: new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()),
      len,
    }
  }, [from[0], from[1], from[2], to[0], to[1], to[2]]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group>
      <mesh position={pos} quaternion={quat} castShadow receiveShadow>
        <cylinderGeometry args={[rEnd, r0, len, 14]} />
        <Mat c={c} metal={metal} flat={flat} />
      </mesh>
      <mesh position={from} castShadow>
        <sphereGeometry args={[r0, 14, 10]} />
        <Mat c={c} metal={metal} flat={flat} />
      </mesh>
      <mesh position={to} castShadow>
        <sphereGeometry args={[rEnd, 14, 10]} />
        <Mat c={c} metal={metal} flat={flat} />
      </mesh>
    </group>
  )
}

export function Ball({ p = [0, 0, 0], r, c, scale, metal, flat }: { p?: V3; r: number; c: string; scale?: V3; metal?: boolean; flat?: boolean }) {
  return (
    <mesh position={p} scale={scale} castShadow receiveShadow>
      <sphereGeometry args={[r, 16, 12]} />
      <Mat c={c} metal={metal} flat={flat} />
    </mesh>
  )
}

export function Box({ p = [0, 0, 0], size, rot, c, metal }: { p?: V3; size: V3; rot?: V3; c: string; metal?: boolean }) {
  return (
    <mesh position={p} rotation={rot} castShadow receiveShadow>
      <boxGeometry args={size} />
      <Mat c={c} metal={metal} />
    </mesh>
  )
}

export function Cone({ p = [0, 0, 0], r, h, seg = 10, rot, scale, c, metal, flat }: { p?: V3; r: number; h: number; seg?: number; rot?: V3; scale?: V3; c: string; metal?: boolean; flat?: boolean }) {
  return (
    <mesh position={p} rotation={rot} scale={scale} castShadow>
      <coneGeometry args={[r, h, seg]} />
      <Mat c={c} metal={metal} flat={flat} />
    </mesh>
  )
}

/** Flat ring lying in the XZ plane. */
export function Hoop({ p = [0, 0, 0], r, tube, c, metal, squash = 1 }: { p?: V3; r: number; tube: number; c: string; metal?: boolean; squash?: number }) {
  return (
    <mesh position={p} rotation={[Math.PI / 2, 0, 0]} scale={[1, squash, 1]} castShadow>
      <torusGeometry args={[r, tube, 8, 24]} />
      <Mat c={c} metal={metal} />
    </mesh>
  )
}

/** Small crown, used by the Dragon King. Sits with its band on y = 0. */
export function Crown({ accent }: { accent: string }) {
  return (
    <group>
      <mesh position={[0, 0.035, 0]} castShadow>
        <cylinderGeometry args={[0.12, 0.105, 0.07, 12]} />
        <Mat c={COLORS.gold} metal />
      </mesh>
      {[0, 1, 2, 3, 4].map((i) => {
        const a = (i / 5) * Math.PI * 2
        return <Cone key={i} p={[Math.sin(a) * 0.1, 0.11, Math.cos(a) * 0.1]} r={0.03} h={0.09} seg={4} c={COLORS.gold} metal />
      })}
      <Ball p={[0, 0.075, 0]} r={0.04} c={accent} />
    </group>
  )
}

function bannerTexture(kanji: string, accent: string, promoted: boolean) {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 216
  const x = c.getContext('2d')!
  x.fillStyle = '#f3ecdc'
  x.fillRect(0, 0, 128, 216)
  x.fillStyle = accent
  x.fillRect(0, 0, 128, 30)
  x.fillStyle = promoted ? '#c22a1a' : '#1c1a18'
  x.font = '700 96px "Yu Mincho", "Hiragino Mincho ProN", "Noto Serif JP", "MS Mincho", serif'
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  x.fillText(kanji, 64, 128)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/**
 * The name emblem: a back banner (sashimono) carrying the piece's kanji.
 * Origin is the foot of the pole; the flag hangs from the top.
 */
export function Banner({ kanji, side, promoted, height, children }: { kanji: string; side: Side; promoted: boolean; height: number; children?: ReactNode }) {
  const accent = PALETTE[side].accent
  const tex = useMemo(() => bannerTexture(kanji, accent, promoted), [kanji, accent, promoted])
  const w = 0.19
  const h = w * (216 / 128)
  const y = height - 0.02 - h / 2
  return (
    <group>
      <Seg from={[0, 0, 0]} to={[0, height, 0]} r0={0.009} c={COLORS.wood} />
      <Seg from={[-0.11, height - 0.012, 0]} to={[0.11, height - 0.012, 0]} r0={0.007} c={COLORS.wood} />
      <mesh position={[0, y, 0.011]} castShadow>
        <planeGeometry args={[w, h]} />
        <meshStandardMaterial map={tex} roughness={0.9} />
      </mesh>
      <mesh position={[0, y, -0.011]} rotation={[0, Math.PI, 0]} castShadow>
        <planeGeometry args={[w, h]} />
        <meshStandardMaterial map={tex} roughness={0.9} />
      </mesh>
      {children}
    </group>
  )
}

/** Frame-rate independent approach of a joint angle towards its target. */
export function approach(current: number, target: number, dt: number, speed = 16) {
  return current + (target - current) * (1 - Math.exp(-dt * speed))
}

import { useMemo } from 'react'
import type { ReactNode } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { COLORS, PALETTE } from './data'
import type { Side } from './data'

type V3 = [number, number, number]
const UP = new THREE.Vector3(0, 1, 0)

// Forty pieces carry hundreds of small parts between them. Each mesh is a draw call, and draw
// calls, not triangles, are what a frame costs here: so parts that look alike share one
// material, and a part made of several shapes is one mesh.
const materials = new Map<string, THREE.MeshStandardMaterial>()
function sharedMaterial(c: string, metal: boolean, flat: boolean, rough?: number) {
  const key = `${c}|${metal}|${flat}|${rough ?? ''}`
  let m = materials.get(key)
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: c, metalness: metal ? 0.45 : 0, roughness: rough ?? (metal ? 0.38 : 0.78), flatShading: flat, side: THREE.DoubleSide })
    materials.set(key, m)
  }
  return m
}

/** The material of a part. One is made per distinct look and shared by every part that uses it. */
export function Mat({ c, metal = false, flat = false, rough }: { c: string; metal?: boolean; flat?: boolean; rough?: number }) {
  return <primitive object={sharedMaterial(c, metal, flat, rough)} attach="material" />
}

/** A tapered capsule between two points as a single geometry: a shaft with a rounded cap at each end. */
function capsuleGeometry(from: V3, to: V3, r0: number, r1: number) {
  const a = new THREE.Vector3(...from)
  const b = new THREE.Vector3(...to)
  const d = b.clone().sub(a)
  const len = d.length()
  // Thin rods (banner poles, hafts) get fewer sides: nobody can count them.
  const sides = Math.max(r0, r1) < 0.016 ? 8 : 14
  const shaft = new THREE.CylinderGeometry(r1, r0, len, sides)
  shaft.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()))
  shaft.translate(...a.clone().addScaledVector(d, 0.5).toArray())
  const cap = (at: V3, r: number) => new THREE.SphereGeometry(r, sides, Math.max(4, sides - 4)).translate(...at)
  const parts = [shaft, cap(from, r0), cap(to, r1)]
  const merged = mergeGeometries(parts)!
  parts.forEach((p) => p.dispose())
  return merged
}

/** Tapered capsule between two local points: r0 at `from`, r1 at `to`. */
export function Seg({ from, to, r0, r1, c, metal, flat }: { from: V3; to: V3; r0: number; r1?: number; c: string; metal?: boolean; flat?: boolean }) {
  const rEnd = r1 ?? r0
  const geometry = useMemo(() => capsuleGeometry(from, to, r0, rEnd), [from[0], from[1], from[2], to[0], to[1], to[2], r0, rEnd]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <Mat c={c} metal={metal} flat={flat} />
    </mesh>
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

const bannerTextures = new Map<string, THREE.CanvasTexture>()
/** The cloth of a banner; every banner with the same character, army and rank shares one. */
function bannerTexture(kanji: string, accent: string, promoted: boolean) {
  const key = `${kanji}|${accent}|${promoted}`
  const cached = bannerTextures.get(key)
  if (cached) return cached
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
  bannerTextures.set(key, tex)
  return tex
}

const BANNER_W = 0.19
const BANNER_H = BANNER_W * (216 / 128)
/** Both faces of the cloth in one geometry, back to back, so the character reads the right way from either side. */
const bannerCloth = mergeGeometries([
  new THREE.PlaneGeometry(BANNER_W, BANNER_H).translate(0, 0, 0.011),
  new THREE.PlaneGeometry(BANNER_W, BANNER_H).rotateY(Math.PI).translate(0, 0, -0.011),
])!
const clothMaterials = new Map<THREE.Texture, THREE.MeshStandardMaterial>()
function clothMaterial(map: THREE.Texture) {
  let m = clothMaterials.get(map)
  if (!m) { m = new THREE.MeshStandardMaterial({ map, roughness: 0.9 }); clothMaterials.set(map, m) }
  return m
}
const bannerFrames = new Map<number, THREE.BufferGeometry>()
/** The pole and the crossbar the cloth hangs from, as one geometry per banner height. */
function bannerFrame(height: number) {
  let g = bannerFrames.get(height)
  if (!g) {
    g = mergeGeometries([
      capsuleGeometry([0, 0, 0], [0, height, 0], 0.009, 0.009),
      capsuleGeometry([-0.11, height - 0.012, 0], [0.11, height - 0.012, 0], 0.007, 0.007),
    ])!
    bannerFrames.set(height, g)
  }
  return g
}

/**
 * The name emblem: a back banner (sashimono) carrying the piece's kanji.
 * Origin is the foot of the pole; the flag hangs from the top. Two meshes in all,
 * whose geometry and materials are shared between banners: see the note on materials above.
 */
export function Banner({ kanji, side, promoted, height, children }: { kanji: string; side: Side; promoted: boolean; height: number; children?: ReactNode }) {
  const accent = PALETTE[side].accent
  const cloth = clothMaterial(bannerTexture(kanji, accent, promoted))
  return (
    <group>
      <mesh geometry={bannerFrame(height)} dispose={null} castShadow receiveShadow>
        <Mat c={COLORS.wood} />
      </mesh>
      <mesh geometry={bannerCloth} material={cloth} position={[0, height - 0.02 - BANNER_H / 2, 0]} dispose={null} castShadow />
      {children}
    </group>
  )
}

/** Frame-rate independent approach of a joint angle towards its target. */
export function approach(current: number, target: number, dt: number, speed = 16) {
  return current + (target - current) * (1 - Math.exp(-dt * speed))
}

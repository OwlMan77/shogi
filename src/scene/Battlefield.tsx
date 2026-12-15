import { useLayoutEffect, useMemo, useRef } from 'react'
import { Environment, Lightformer, Sky } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { approach } from '../pieces/parts'
import { PALETTE } from '../pieces/data'
import type { Side } from '../pieces/data'
import { SIZE, ZONE } from '../game/rules'

const HALF = SIZE / 2

function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Rolling ground: flat where the armies stand, rising into hills further out. */
function groundHeight(x: number, z: number) {
  const d = Math.max(Math.abs(x), Math.abs(z))
  const rise = THREE.MathUtils.smoothstep(d, HALF + 2.5, 30)
  const hills = Math.sin(x * 0.21 + 1.3) + Math.sin(z * 0.17 + 0.5) + Math.sin((x + z) * 0.11) + Math.sin((x - z) * 0.33) * 0.4
  return rise * (1.2 + hills * 1.5)
}

function grassTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 1024
  const x = c.getContext('2d')!
  const r = rng(7)
  x.fillStyle = '#566b33'
  x.fillRect(0, 0, 1024, 1024)
  for (let i = 0; i < 260; i++) {
    const g = x.createRadialGradient(r() * 1024, r() * 1024, 0, r() * 1024, r() * 1024, 60 + r() * 140)
    const dirt = r() < 0.35
    g.addColorStop(0, dirt ? 'rgba(122,100,64,0.34)' : 'rgba(84,112,48,0.4)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    x.fillStyle = g
    x.fillRect(0, 0, 1024, 1024)
  }
  const greens = ['#6f8a3d', '#4a5f2b', '#7d9347', '#3f5226', '#8b9a52', '#5a6f36']
  for (let i = 0; i < 90000; i++) {
    x.strokeStyle = greens[(r() * greens.length) | 0]
    x.globalAlpha = 0.35 + r() * 0.5
    const px = r() * 1024, py = r() * 1024
    x.beginPath()
    x.moveTo(px, py)
    x.lineTo(px + (r() - 0.5) * 5, py - 3 - r() * 6)
    x.stroke()
  }
  x.globalAlpha = 1
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(14, 14)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** Trampled earth under the armies, fading into the grass at its edges. */
function fieldTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 1024
  const x = c.getContext('2d')!
  const r = rng(21)
  x.fillStyle = '#84714d'
  x.fillRect(0, 0, 1024, 1024)
  for (let i = 0; i < 400; i++) {
    const cx = r() * 1024, cy = r() * 1024
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, 20 + r() * 90)
    const tone = r()
    g.addColorStop(0, tone < 0.4 ? 'rgba(96,110,58,0.42)' : tone < 0.7 ? 'rgba(104,86,56,0.5)' : 'rgba(150,132,96,0.4)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    x.fillStyle = g
    x.fillRect(0, 0, 1024, 1024)
  }
  for (let i = 0; i < 26000; i++) {
    x.fillStyle = r() < 0.5 ? 'rgba(60,48,30,0.35)' : 'rgba(170,152,112,0.3)'
    x.fillRect(r() * 1024, r() * 1024, 1 + r() * 2, 1 + r() * 2)
  }
  // feathered edge
  x.globalCompositeOperation = 'destination-in'
  x.filter = 'blur(26px)'
  x.fillStyle = '#000'
  x.fillRect(52, 52, 920, 920)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

function Ground() {
  const grass = useMemo(grassTexture, [])
  const field = useMemo(fieldTexture, [])
  const terrain = useMemo(() => {
    const g = new THREE.PlaneGeometry(140, 140, 140, 140)
    g.rotateX(-Math.PI / 2)
    const p = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) p.setY(i, groundHeight(p.getX(i), p.getZ(i)))
    g.computeVertexNormals()
    return g
  }, [])
  return (
    <group>
      <mesh geometry={terrain} receiveShadow>
        <meshStandardMaterial map={grass} roughness={1} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} receiveShadow>
        <planeGeometry args={[SIZE + 1.6, SIZE + 1.6]} />
        <meshStandardMaterial map={field} roughness={1} transparent depthWrite={false} />
      </mesh>
    </group>
  )
}

/** The grid, scored into the earth, and each army's camp: the rows where the enemy promotes. */
function Markings({ flying }: { flying?: Side }) {
  const lines = useMemo(() => {
    const pts: number[] = []
    for (let i = 0; i <= SIZE; i++) {
      pts.push(-HALF + i, 0.008, -HALF, -HALF + i, 0.008, HALF)
      pts.push(-HALF, 0.008, -HALF + i, HALF, 0.008, -HALF + i)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    return g
  }, [])
  return (
    <group>
      <lineSegments geometry={lines} renderOrder={2}>
        <lineBasicMaterial color="#2c2416" transparent opacity={0.55} />
      </lineSegments>
      <Camp side="sente" raised={!flying || flying === 'sente'} />
      <Camp side="gote" raised={!flying || flying === 'gote'} />
    </group>
  )
}

/** One army's camp: tinted ground, a line of stakes at its edge, a curtain wall and banners behind. */
function Camp({ side, raised }: { side: Side; raised: boolean }) {
  const { accent } = PALETTE[side]
  const dir = side === 'sente' ? -1 : 1 // sente camps at low z
  const zEdge = dir * (HALF - ZONE)
  const zBack = dir * (HALF + 0.9)
  const zMid = dir * (HALF - ZONE / 2)
  const stakes = useRef<THREE.InstancedMesh>(null!)
  useLayoutEffect(() => {
    const m = new THREE.Matrix4()
    for (let i = 0; i <= SIZE; i++) {
      m.makeRotationZ((i % 2 ? 1 : -1) * 0.12).setPosition(-HALF + i, 0.16, zEdge)
      stakes.current.setMatrixAt(i, m)
    }
    stakes.current.instanceMatrix.needsUpdate = true
  }, [zEdge])
  const curtain = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 1024
    c.height = 128
    const x = c.getContext('2d')!
    x.fillStyle = '#efe8d8'
    x.fillRect(0, 0, 1024, 128)
    x.fillStyle = accent
    x.fillRect(0, 0, 1024, 26)
    x.fillRect(0, 108, 1024, 20)
    for (let i = 0; i < 9; i++) {
      x.beginPath()
      x.arc(57 + i * 114, 66, 22, 0, Math.PI * 2)
      x.fill()
    }
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [accent])
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, zMid]} renderOrder={1}>
        <planeGeometry args={[SIZE, ZONE]} />
        <meshBasicMaterial color={side === 'sente' ? '#d2452c' : '#3f8fd6'} transparent opacity={0.26} depthWrite={false} />
      </mesh>
      <instancedMesh ref={stakes} args={[undefined, undefined, SIZE + 1]} castShadow>
        <cylinderGeometry args={[0.022, 0.03, 0.34, 6]} />
        <meshStandardMaterial color="#5a4128" roughness={0.9} />
      </instancedMesh>
      <mesh position={[0, 0.3, zEdge]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.008, 0.008, SIZE, 5]} />
        <meshStandardMaterial color={accent} roughness={0.8} />
      </mesh>
      {/* jinmaku: the camp curtain behind the back rank */}
      <mesh position={[0, 0.5, zBack]} castShadow>
        <planeGeometry args={[SIZE + 1.5, 0.8]} />
        <meshStandardMaterial map={curtain} roughness={0.95} side={THREE.DoubleSide} />
      </mesh>
      {[-1, -0.5, 0, 0.5, 1].map((k) => (
        <mesh key={k} position={[k * (HALF + 0.75), 0.5, zBack]} castShadow>
          <cylinderGeometry args={[0.03, 0.035, 1.0, 6]} />
          <meshStandardMaterial color="#4f3a24" roughness={0.9} />
        </mesh>
      ))}
      {/* Turn banners stand at the two ends of the camp's front line, where both armies' are in view. */}
      {[-1, 1].map((k) => (
        <group key={k} position={[k * (HALF + 0.7), 0, zEdge]}>
          <mesh position={[0, 1.5, 0]} castShadow>
            <cylinderGeometry args={[0.025, 0.03, 3, 6]} />
            <meshStandardMaterial color="#4f3a24" roughness={0.9} />
          </mesh>
          <Flag color={accent} raised={raised} outward={k} />
        </group>
      ))}
    </group>
  )
}

const FLAG_HEIGHT = 1.5
const FLAG_TOP = 2.95 // just under the tip of the 3-unit pole

/** A banner hoisted to the top of its pole while raised, and run down to nothing at the foot otherwise. */
function Flag({ color, raised, outward }: { color: string; raised: boolean; outward: number }) {
  const cloth = useRef<THREE.Mesh>(null!)
  const hoist = useRef(raised ? 1 : 0)
  useFrame((_, dt) => {
    hoist.current = approach(hoist.current, raised ? 1 : 0, dt, 4)
    const h = hoist.current
    // The top edge travels up the pole and the cloth unfurls beneath it.
    const top = 0.1 + (FLAG_TOP - 0.1) * h
    cloth.current.scale.y = Math.max(h, 0.001)
    cloth.current.position.y = top - (FLAG_HEIGHT * h) / 2
    cloth.current.visible = h > 0.01
  })
  return (
    <mesh ref={cloth} position={[outward * 0.24, FLAG_TOP - FLAG_HEIGHT / 2, 0]} castShadow>
      <planeGeometry args={[0.44, FLAG_HEIGHT]} />
      <meshStandardMaterial color={color} roughness={0.9} side={THREE.DoubleSide} />
    </mesh>
  )
}

/** Smooth lumps for breaking up a regular shape; the same point always gets the same value. */
function lumps(x: number, y: number, z: number) {
  return Math.sin(x * 2.3 + 1.1) * Math.sin(y * 1.9 + 0.4) * Math.sin(z * 2.7 + 2.2)
    + 0.5 * Math.sin(x * 5.1 + 0.3) * Math.sin(y * 4.3 + 1.7) * Math.sin(z * 4.7 + 0.9)
}

/** Paints each vertex with a brightness; the instance colour multiplies it. */
function shade(g: THREE.BufferGeometry, at: (x: number, y: number, z: number, normalY: number) => [number, number, number]) {
  const p = g.attributes.position, n = g.attributes.normal
  const colors = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) colors.set(at(p.getX(i), p.getY(i), p.getZ(i), n.getY(i)), i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return g
}

/** A pine crown one unit tall and one unit in radius: five ragged skirts of boughs, each drooping over the next. */
function pineGeometry() {
  const tiers: THREE.BufferGeometry[] = []
  const TIERS = 5
  for (let t = 0; t < TIERS; t++) {
    const k = t / (TIERS - 1) // 0 at the bottom skirt, 1 at the tip
    const radius = 1 - 0.72 * k
    const height = 0.4 - 0.08 * k
    const g = new THREE.ConeGeometry(radius, height, 9, 1)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
      if (y > 0) continue // leave the tip of each skirt alone
      // Uneven boughs: the rim wanders in and out and sags by different amounts around the tree.
      const a = Math.atan2(z, x)
      const reach = 1 + 0.16 * Math.sin(a * 3 + t * 1.9) + 0.1 * Math.sin(a * 5 + t * 0.7)
      p.setXYZ(i, x * reach, y - 0.05 * (1 + Math.sin(a * 2 + t)), z * reach)
    }
    g.rotateY(t * 0.7)
    g.translate(0, -0.5 + height / 2 + k * 0.62, 0)
    g.computeVertexNormals()
    // Dark in the shade under each skirt, lighter towards its tip and up the tree.
    const base = -0.5 + k * 0.62
    tiers.push(shade(g, (_x, y) => { const v = 0.62 + 0.7 * ((y - base) / height) + 0.25 * k; return [v, v, v] }))
  }
  return mergeGeometries(tiers)!
}

/** A broadleaf crown about one unit across: a few overlapping lumpy clumps of foliage. */
function canopyGeometry() {
  const clumps: [number, number, number, number][] = [[0, 0, 0, 0.62], [0.42, -0.08, 0.12, 0.44], [-0.38, -0.04, -0.2, 0.46], [0.05, 0.3, -0.12, 0.42], [-0.1, -0.06, 0.4, 0.4]]
  const parts = clumps.map(([cx, cy, cz, radius]) => {
    const g = new THREE.IcosahedronGeometry(radius, 1)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + cx, y = p.getY(i) + cy, z = p.getZ(i) + cz
      const swell = 1 + 0.16 * lumps(x * 2, y * 2, z * 2)
      p.setXYZ(i, cx + (x - cx) * swell, cy + (y - cy) * swell * 0.85, cz + (z - cz) * swell)
    }
    g.computeVertexNormals()
    return shade(g, (_x, y) => { const v = 0.7 + 0.75 * (y + 0.4); return [v, v, v] })
  })
  return mergeGeometries(parts)!
}

/** A boulder: a lumpy, slightly flattened stone with darker undersides and moss where it faces the sky. */
function boulderGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 2)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const swell = 1 + 0.2 * lumps(x, y, z) + 0.07 * lumps(x * 2.6, y * 2.6, z * 2.6)
    p.setXYZ(i, x * swell, Math.max(y * swell, -0.55) * 0.8, z * swell)
  }
  g.computeVertexNormals()
  return shade(g, (x, y, z, up) => {
    const grain = 0.86 + 0.14 * lumps(x * 3.1, y * 3.1, z * 3.1)
    const light = (0.62 + 0.38 * Math.min(1, y + 0.8)) * grain
    const moss = THREE.MathUtils.smoothstep(up + 0.25 * lumps(x * 2, y * 2, z * 2), 0.55, 0.9) * 0.7
    return [light * (1 - 0.42 * moss), light * (1 - 0.1 * moss), light * (1 - 0.6 * moss)]
  })
}

/** Pines, broadleaf trees and mossy boulders over the hills, kept clear of the field and the default camera. */
function Scenery() {
  const trunks = useRef<THREE.InstancedMesh>(null!)
  const pines = useRef<THREE.InstancedMesh>(null!)
  const canopies = useRef<THREE.InstancedMesh>(null!)
  const rocks = useRef<THREE.InstancedMesh>(null!)
  const PINES = 175
  const BROADLEAF = 45
  const ROCKS = 90
  const pine = useMemo(pineGeometry, [])
  const canopy = useMemo(canopyGeometry, [])
  const boulder = useMemo(boulderGeometry, [])
  useLayoutEffect(() => {
    const r = rng(99)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const s = new THREE.Vector3()
    const p = new THREE.Vector3()
    const tint = new THREE.Color()
    const spot = (min: number, max: number) => {
      for (;;) {
        const a = r() * Math.PI * 2
        const d = min + r() * (max - min)
        const x = Math.sin(a) * d, z = Math.cos(a) * d
        const inView = z < -HALF && Math.abs(x) < 11 && d < 26 // keep the player's view open
        if (!inView) return p.set(x, groundHeight(x, z), z)
      }
    }
    for (let i = 0; i < PINES; i++) {
      spot(HALF + 6.5, 62)
      const h = 1.8 + r() * 2.6
      const girth = 0.36 + r() * 0.12
      q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.08, r() * Math.PI * 2, (r() - 0.5) * 0.08))
      m.compose(p.clone().setY(p.y + h * 0.2), q, s.set(1, h * 0.44, 1))
      trunks.current.setMatrixAt(i, m)
      m.compose(p.clone().setY(p.y + h * 0.7), q, s.set(h * girth, h, h * girth))
      pines.current.setMatrixAt(i, m)
      pines.current.setColorAt(i, tint.setHSL(0.27 + r() * 0.09, 0.32 + r() * 0.2, 0.05 + r() * 0.045))
    }
    for (let i = 0; i < BROADLEAF; i++) {
      spot(HALF + 6.5, 55)
      const h = 1.5 + r() * 1.5
      q.setFromEuler(new THREE.Euler(0, r() * Math.PI * 2, 0))
      m.compose(p.clone().setY(p.y + h * 0.3), q, s.set(1.25, h * 0.62, 1.25))
      trunks.current.setMatrixAt(PINES + i, m)
      const w = h * (0.85 + r() * 0.35)
      m.compose(p.clone().setY(p.y + h * 0.82), q, s.set(w, w * (0.8 + r() * 0.25), w))
      canopies.current.setMatrixAt(i, m)
      // Mostly summer greens, with the odd maple already turned.
      const turned = r() < 0.22
      canopies.current.setColorAt(i, turned
        ? tint.setHSL(0.02 + r() * 0.07, 0.6 + r() * 0.2, 0.16 + r() * 0.06)
        : tint.setHSL(0.22 + r() * 0.08, 0.4 + r() * 0.2, 0.09 + r() * 0.06))
    }
    for (let i = 0; i < ROCKS; i++) {
      // Every third stone sits beside the one before it, so boulders gather in small outcrops.
      if (i % 3 === 0) spot(HALF + 2.6, 40)
      else { const x = p.x + (r() - 0.5) * 1.3, z = p.z + (r() - 0.5) * 1.3; p.set(x, groundHeight(x, z), z) }
      const k = (i % 3 === 0 ? 0.2 + r() * 0.34 : 0.07 + r() * 0.14)
      q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.5, r() * Math.PI * 2, (r() - 0.5) * 0.5))
      m.compose(p.clone().setY(p.y + k * 0.18), q, s.set(k * (0.8 + r() * 0.8), k * (0.6 + r() * 0.5), k * (0.8 + r() * 0.8)))
      rocks.current.setMatrixAt(i, m)
      rocks.current.setColorAt(i, tint.setHSL(0.08 + r() * 0.06, 0.04 + r() * 0.08, 0.2 + r() * 0.12))
    }
    for (const mesh of [trunks.current, pines.current, canopies.current, rocks.current]) mesh.instanceMatrix.needsUpdate = true
    for (const mesh of [pines.current, canopies.current, rocks.current]) mesh.instanceColor!.needsUpdate = true
  }, [])
  return (
    <group>
      <instancedMesh ref={trunks} args={[undefined, undefined, PINES + BROADLEAF]} castShadow>
        <cylinderGeometry args={[0.06, 0.13, 1, 6]} />
        <meshStandardMaterial color="#4a3622" roughness={1} />
      </instancedMesh>
      <instancedMesh ref={pines} args={[pine, undefined, PINES]} castShadow>
        <meshStandardMaterial roughness={1} flatShading vertexColors />
      </instancedMesh>
      <instancedMesh ref={canopies} args={[canopy, undefined, BROADLEAF]} castShadow>
        <meshStandardMaterial roughness={1} flatShading vertexColors />
      </instancedMesh>
      <instancedMesh ref={rocks} args={[boulder, undefined, ROCKS]} castShadow receiveShadow>
        <meshStandardMaterial roughness={1} flatShading vertexColors />
      </instancedMesh>
    </group>
  )
}

/** `flying` names the army whose banners are raised: the side to move. Without it both fly. */
export function Battlefield({ flying }: { flying?: Side }) {
  return (
    <group>
      <Sky distance={4500} sunPosition={[-40, 26, -45]} turbidity={7} rayleigh={1.6} mieCoefficient={0.006} mieDirectionalG={0.85} />
      <fog attach="fog" args={['#c3cfd4', 26, 95]} />
      <hemisphereLight args={['#e6eef7', '#6b6a48', 1.6]} />
      {/* Reflections for the armour: a plain sky-over-grass surround, so metal does not render black. */}
      <Environment resolution={64} frames={1} environmentIntensity={0.9}>
        <mesh scale={50}>
          <sphereGeometry args={[1, 24, 12]} />
          <meshBasicMaterial side={THREE.BackSide} color="#cfe0ee" />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -4, 0]}>
          <circleGeometry args={[49, 24]} />
          <meshBasicMaterial color="#6f7a48" />
        </mesh>
        <Lightformer form="circle" intensity={6} color="#fff0d0" position={[-16, 30, -18]} scale={14} target={[0, 0, 0]} />
      </Environment>
      <directionalLight
        position={[-8, 15, -9]}
        intensity={3.0}
        color="#fff1d6"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
        shadow-camera-far={45}
        shadow-bias={-0.0004}
      />
      <Ground />
      <Markings flying={flying} />
      <Scenery />
    </group>
  )
}

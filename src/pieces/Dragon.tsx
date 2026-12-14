import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { ATTACK_DURATION, COLORS, PALETTE, attackPhases, now } from './data'
import { Ball, Banner, Cone, Crown, Mat, Seg, approach } from './parts'
import type { FigureProps } from './Humanoid'

const RINGS = 90
const RADIAL = 10

/** Body thickness along the spine: thin tail, thick middle, slimmer neck. */
function girth(u: number) {
  return 0.068 * (u < 0.3 ? 0.18 + 0.82 * (u / 0.3) : 1 - 0.28 * ((u - 0.3) / 0.7))
}

function buildBody() {
  const pts: THREE.Vector3[] = []
  for (let i = 0; i <= 10; i++) {
    const k = i / 10
    const a = Math.PI + k * Math.PI * 3 // one and a half coils, ending at the front
    const r = 0.24 - 0.12 * k
    pts.push(new THREE.Vector3(Math.sin(a) * r, 0.07 + 0.58 * k, Math.cos(a) * r))
  }
  pts.push(new THREE.Vector3(0, 0.8, 0.02), new THREE.Vector3(0, 0.92, 0.1))
  const curve = new THREE.CatmullRomCurve3(pts)
  const geo = new THREE.TubeGeometry(curve, RINGS, 1, RADIAL, false)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const p = new THREE.Vector3()
  const v = new THREE.Vector3()
  for (let i = 0; i <= RINGS; i++) {
    const u = i / RINGS
    curve.getPointAt(u, p)
    for (let j = 0; j <= RADIAL; j++) {
      const idx = i * (RADIAL + 1) + j
      v.fromBufferAttribute(pos, idx).sub(p).multiplyScalar(girth(u)).add(p)
      pos.setXYZ(idx, v.x, v.y, v.z)
    }
  }
  geo.computeVertexNormals()

  // dorsal spines: point up, perpendicular to the body
  const spines: { pos: THREE.Vector3; quat: THREE.Quaternion; size: number }[] = []
  const up = new THREE.Vector3(0, 1, 0)
  const tan = new THREE.Vector3()
  for (let i = 3; i < 30; i++) {
    const u = i / 30
    curve.getPointAt(u, p)
    curve.getTangentAt(u, tan)
    const n = up.clone().addScaledVector(tan, -up.dot(tan)).normalize()
    const g = girth(u)
    spines.push({ pos: p.clone().addScaledVector(n, g * 1.25), quat: new THREE.Quaternion().setFromUnitVectors(up, n), size: g })
  }
  const end = curve.getPointAt(1)
  const shoulder = curve.getPointAt(0.8)
  return { geo, spines, end, shoulder }
}

/** Dragon King: the promoted rook, an eastern dragon coiled upright and crowned. */
export function Dragon({ side, kanji, promoted, motion }: FigureProps) {
  const { cloth, accent } = PALETTE[side]
  const { geo, spines, end, shoulder } = useMemo(buildBody, [])
  const root = useRef<THREE.Group>(null!)
  const body = useRef<THREE.Group>(null!)
  const head = useRef<THREE.Group>(null!)
  const jaw = useRef<THREE.Group>(null!)

  useFrame((_, dt) => {
    const m = motion.current
    const t = now() - m.t0
    let yaw = Math.sin(now() * 0.8) * 0.08
    let pitch = 0, rootY = 0, rootZ = 0, headX = Math.sin(now() * 1.3) * 0.07, jawX = 0.12
    if (m.anim === 'walk') {
      yaw = Math.sin(t * 9) * 0.16
      rootY = 0.08 + Math.sin(t * 9) * 0.02
      pitch = 0.12
    } else if (m.anim === 'attack') {
      const { wind, strike } = attackPhases(Math.min(1, t / ATTACK_DURATION))
      pitch = -0.2 * wind + 0.38 * strike
      rootZ = -0.05 * wind + 0.22 * strike
      headX = -0.45 * wind + 0.35 * strike
      jawX = 0.12 + 0.55 * wind + 0.2 * strike
    }
    body.current.rotation.y = approach(body.current.rotation.y, yaw, dt, 8)
    body.current.rotation.x = approach(body.current.rotation.x, pitch, dt)
    head.current.rotation.x = approach(head.current.rotation.x, headX, dt)
    jaw.current.rotation.x = approach(jaw.current.rotation.x, jawX, dt)
    root.current.position.y = approach(root.current.position.y, rootY, dt, 8)
    root.current.position.z = approach(root.current.position.z, rootZ, dt, 22)
  })

  return (
    <group ref={root}>
      <group ref={body}>
        <mesh geometry={geo} castShadow receiveShadow>
          <Mat c={accent} flat rough={0.55} />
        </mesh>
        {spines.map((s, i) => (
          <mesh key={i} position={s.pos} quaternion={s.quat} castShadow>
            <coneGeometry args={[s.size * 0.38, s.size * 1.3, 5]} />
            <Mat c={COLORS.gold} metal />
          </mesh>
        ))}

        {/* forelegs with claws */}
        {[-1, 1].map((s) => (
          <group key={s} position={[shoulder.x, shoulder.y, shoulder.z]}>
            <Seg from={[s * 0.04, 0, 0]} to={[s * 0.14, -0.03, 0.06]} r0={0.024} r1={0.018} c={accent} flat />
            <Seg from={[s * 0.14, -0.03, 0.06]} to={[s * 0.15, -0.1, 0.13]} r0={0.018} r1={0.014} c={accent} flat />
            {[-1, 0, 1].map((k) => (
              <Cone key={k} p={[s * 0.15 + k * 0.016, -0.125, 0.15]} r={0.008} h={0.045} seg={5} rot={[2.3, 0, 0]} c={COLORS.gold} metal />
            ))}
          </group>
        ))}

        <group ref={head} position={[end.x, end.y, end.z]}>
          {/* skull and snout */}
          <Seg from={[0, 0.01, -0.02]} to={[0, 0, 0.17]} r0={0.062} r1={0.036} c={accent} flat />
          <Ball p={[0.016, 0.012, 0.2]} r={0.013} c={accent} />
          <Ball p={[-0.016, 0.012, 0.2]} r={0.013} c={accent} />
          {/* brow ridges and eyes */}
          {[-1, 1].map((s) => (
            <group key={s}>
              <Ball p={[s * 0.043, 0.04, 0.045]} r={0.017} c={COLORS.gold} metal />
              <Ball p={[s * 0.05, 0.042, 0.056]} r={0.008} c={COLORS.dark} />
              <Seg from={[s * 0.035, 0.065, 0.07]} to={[s * 0.055, 0.07, 0.01]} r0={0.012} r1={0.008} c={accent} flat />
              {/* antlers */}
              <Seg from={[s * 0.03, 0.05, -0.02]} to={[s * 0.075, 0.2, -0.13]} r0={0.015} r1={0.005} c={cloth} />
              <Seg from={[s * 0.055, 0.13, -0.08]} to={[s * 0.11, 0.2, -0.06]} r0={0.008} r1={0.003} c={cloth} />
              {/* whiskers */}
              <Seg from={[s * 0.028, -0.005, 0.17]} to={[s * 0.13, 0.03, 0.24]} r0={0.006} r1={0.004} c={COLORS.gold} metal />
              <Seg from={[s * 0.13, 0.03, 0.24]} to={[s * 0.2, -0.05, 0.19]} r0={0.004} r1={0.002} c={COLORS.gold} metal />
              {/* mane */}
              <Cone p={[s * 0.05, 0.0, -0.07]} r={0.022} h={0.1} seg={5} rot={[-1.9, 0, s * 0.5]} c={cloth} />
            </group>
          ))}
          <Cone p={[0, 0.045, -0.08]} r={0.024} h={0.11} seg={5} rot={[-1.6, 0, 0]} c={cloth} />
          <group ref={jaw} position={[0, -0.03, 0]}>
            <Seg from={[0, 0, 0]} to={[0, -0.012, 0.15]} r0={0.034} r1={0.022} c={accent} flat />
            <Cone p={[0, -0.05, 0.1]} r={0.016} h={0.07} seg={5} rot={[2.9, 0, 0]} c={cloth} />
          </group>
          <group position={[0, 0.065, 0.0]} scale={0.5}>
            <Crown accent={cloth} />
          </group>
        </group>
      </group>

      <group position={[0, 0, -0.36]}>
        <Banner kanji={kanji} side={side} promoted={promoted} height={1.3} />
      </group>
    </group>
  )
}

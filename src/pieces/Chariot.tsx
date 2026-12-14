import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { ATTACK_DURATION, COLORS, PALETTE, attackPhases, now } from './data'
import { Banner, Box, Mat, Seg, approach } from './parts'
import type { FigureProps } from './Humanoid'

const UP = new THREE.Vector3(0, 1, 0)

function Feather({ dir, len, c }: { dir: [number, number, number]; len: number; c: string }) {
  const { pos, quat } = useMemo(() => {
    const d = new THREE.Vector3(...dir).normalize()
    return { pos: d.clone().multiplyScalar(len / 2), quat: new THREE.Quaternion().setFromUnitVectors(UP, d) }
  }, [dir[0], dir[1], dir[2], len]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <mesh position={pos} quaternion={quat} castShadow>
      <boxGeometry args={[0.014, len, 0.085]} />
      <Mat c={c} />
    </mesh>
  )
}

function Wheel() {
  return (
    <group>
      <mesh rotation={[0, Math.PI / 2, 0]} castShadow>
        <torusGeometry args={[0.17, 0.02, 8, 24]} />
        <Mat c={COLORS.dark} />
      </mesh>
      {[0, 1, 2, 3].map((i) => (
        <Box key={i} size={[0.014, 0.33, 0.022]} rot={[(i * Math.PI) / 4, 0, 0]} c={COLORS.wood} />
      ))}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.034, 0.034, 0.06, 12]} />
        <Mat c={COLORS.gold} metal />
      </mesh>
    </group>
  )
}

/** Rook: the "flying chariot", a roofed two-wheeled war cart carried on wings. */
export function Chariot({ side, kanji, promoted, motion }: FigureProps) {
  const { cloth, accent } = PALETTE[side]
  const root = useRef<THREE.Group>(null!)
  const car = useRef<THREE.Group>(null!)
  const wheelL = useRef<THREE.Group>(null!)
  const wheelR = useRef<THREE.Group>(null!)
  const wingL = useRef<THREE.Group>(null!)
  const wingR = useRef<THREE.Group>(null!)
  const spin = useRef(0)

  useFrame((_, dt) => {
    const m = motion.current
    const t = now() - m.t0
    let flap = Math.sin(now() * 3) * 0.12
    let hover = 0.05 + Math.sin(now() * 3) * 0.015
    let pitch = 0, rootZ = 0, wheelSpeed = 0.6
    if (m.anim === 'walk') {
      flap = Math.sin(t * 16) * 0.4
      hover = 0.16
      pitch = 0.1
      wheelSpeed = 9
    } else if (m.anim === 'attack') {
      // pull back, then ram
      const { wind, strike } = attackPhases(Math.min(1, t / ATTACK_DURATION))
      flap = 0.5 * wind - 0.55 * strike
      hover = 0.05 + 0.12 * wind
      pitch = -0.18 * wind + 0.2 * strike
      rootZ = -0.1 * wind + 0.38 * strike
      wheelSpeed = 14 * strike + 1
    }
    spin.current += dt * wheelSpeed
    wheelL.current.rotation.x = spin.current
    wheelR.current.rotation.x = spin.current
    wingL.current.rotation.z = approach(wingL.current.rotation.z, flap, dt, 20)
    wingR.current.rotation.z = approach(wingR.current.rotation.z, -flap, dt, 20)
    car.current.position.y = approach(car.current.position.y, hover, dt, 8)
    car.current.rotation.x = approach(car.current.rotation.x, pitch, dt)
    root.current.position.z = approach(root.current.position.z, rootZ, dt, 22)
  })

  const wing = (s: number) => (
    <group>
      {[0, 1, 2, 3, 4].map((i) => {
        const a = 0.25 + i * 0.3
        return <Feather key={i} dir={[s * Math.cos(a), Math.sin(a), -0.28]} len={0.4 - i * 0.035} c={i % 2 ? cloth : '#f6f1e6'} />
      })}
    </group>
  )

  return (
    <group ref={root}>
      <group ref={car}>
        <group ref={wheelL} position={[0.21, 0.19, 0]}><Wheel /></group>
        <group ref={wheelR} position={[-0.21, 0.19, 0]}><Wheel /></group>
        <Seg from={[-0.21, 0.19, 0]} to={[0.21, 0.19, 0]} r0={0.016} c={COLORS.wood} />

        {/* carriage */}
        <Box p={[0, 0.32, -0.02]} size={[0.3, 0.18, 0.42]} c={cloth} />
        <Box p={[0, 0.245, -0.02]} size={[0.31, 0.04, 0.43]} c={COLORS.lacquer} />
        <Box p={[0, 0.33, -0.02]} size={[0.305, 0.07, 0.26]} c={accent} />
        <Box p={[0, 0.33, 0.192]} size={[0.2, 0.11, 0.012]} c={COLORS.dark} />
        {[-1, 1].map((s) => (
          <Box key={s} p={[s * 0.142, 0.33, 0.21]} size={[0.02, 0.2, 0.02]} c={COLORS.gold} metal />
        ))}
        {/* arched roof */}
        <mesh position={[0, 0.41, -0.02]} rotation={[-Math.PI / 2, 0, 0]} scale={[1, 1, 0.5]} castShadow>
          <cylinderGeometry args={[0.185, 0.185, 0.5, 16, 1, false, -Math.PI / 2, Math.PI]} />
          <Mat c={COLORS.lacquer} rough={0.5} />
        </mesh>
        <Seg from={[0, 0.505, -0.27]} to={[0, 0.505, 0.23]} r0={0.014} c={COLORS.gold} metal />

        {/* draught shafts and yoke */}
        {[-1, 1].map((s) => (
          <Seg key={s} from={[s * 0.1, 0.25, 0.18]} to={[s * 0.1, 0.2, 0.46]} r0={0.013} c={COLORS.wood} />
        ))}
        <Seg from={[-0.13, 0.2, 0.46]} to={[0.13, 0.2, 0.46]} r0={0.015} c={COLORS.gold} metal />

        <group ref={wingL} position={[0.13, 0.42, -0.04]}>{wing(1)}</group>
        <group ref={wingR} position={[-0.13, 0.42, -0.04]}>{wing(-1)}</group>

        <group position={[0, 0.42, -0.24]}>
          <Banner kanji={kanji} side={side} promoted={promoted} height={0.72} />
        </group>
      </group>
    </group>
  )
}

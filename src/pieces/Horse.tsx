import { useRef } from 'react'
import type { RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { ATTACK_DURATION, COLORS, PALETTE, attackPhases, now } from './data'
import { Ball, Banner, Box, Cone, Mat, Seg, approach } from './parts'
import type { FigureProps } from './Humanoid'

/**
 * Knight (war horse with a laurel wreath) and, with `dragon`, the Dragon Horse:
 * scaled hide, horns, a spined back and a long dragon tail.
 */
export function Horse({ side, gilded = false, dragon = false, kanji, promoted, motion }: FigureProps & { dragon?: boolean }) {
  const { cloth, accent } = PALETTE[side]
  const coat = dragon ? accent : cloth
  const hair = dragon ? COLORS.gold : COLORS.hair
  const tack = gilded ? COLORS.gold : accent

  const root = useRef<THREE.Group>(null!)
  const body = useRef<THREE.Group>(null!)
  const neck = useRef<THREE.Group>(null!)
  const head = useRef<THREE.Group>(null!)
  const tail = useRef<THREE.Group>(null!)
  const hip = [useRef<THREE.Group>(null!), useRef<THREE.Group>(null!), useRef<THREE.Group>(null!), useRef<THREE.Group>(null!)]
  const knee = [useRef<THREE.Group>(null!), useRef<THREE.Group>(null!), useRef<THREE.Group>(null!), useRef<THREE.Group>(null!)]

  useFrame((_, dt) => {
    const m = motion.current
    const t = now() - m.t0
    // leg order: front-left, front-right, back-left, back-right
    const legs = [0, 0, 0, 0]
    const knees = [0, 0, 0, 0]
    let pitch = 0, bodyY = 0.44, rootZ = 0, neckX = 0, headX = 0, tailZ = Math.sin(now() * 1.4) * 0.25

    if (m.anim === 'walk') {
      const ph = t * Math.PI * 2 * 2.6
      const phases = [0, Math.PI, Math.PI, 0] // trot: diagonal pairs together
      phases.forEach((o, i) => {
        legs[i] = Math.sin(ph + o) * 0.55
        knees[i] = Math.max(0, Math.sin(ph + o + 1.2)) * 0.9
      })
      bodyY += Math.abs(Math.sin(ph)) * 0.02
      neckX = Math.sin(ph * 2) * 0.05
      tailZ = Math.sin(ph) * 0.4
    } else if (m.anim === 'attack') {
      // rear up, then slam down and forward
      const { wind, strike } = attackPhases(Math.min(1, t / ATTACK_DURATION))
      pitch = -0.6 * wind + 0.12 * strike
      bodyY += 0.12 * wind - 0.02 * strike
      rootZ = -0.05 * wind + 0.28 * strike
      legs[0] = -0.9 * wind - 0.3 * strike
      legs[1] = -0.6 * wind - 0.3 * strike
      knees[0] = 1.3 * wind
      knees[1] = 1.0 * wind
      legs[2] = 0.55 * wind
      legs[3] = 0.55 * wind
      neckX = -0.2 * wind + 0.3 * strike
      headX = 0.3 * strike
    } else {
      neckX = Math.sin(t * 0.9) * 0.05
      headX = Math.sin(t * 0.9 + 1) * 0.06
      knees[1] = 0.25 // one front hoof resting
      legs[1] = -0.12
    }

    hip.forEach((h, i) => { h.current.rotation.x = approach(h.current.rotation.x, legs[i], dt) })
    knee.forEach((k, i) => { k.current.rotation.x = approach(k.current.rotation.x, knees[i], dt) })
    body.current.rotation.x = approach(body.current.rotation.x, pitch, dt)
    body.current.position.y = approach(body.current.position.y, bodyY, dt)
    neck.current.rotation.x = approach(neck.current.rotation.x, neckX, dt)
    head.current.rotation.x = approach(head.current.rotation.x, headX, dt)
    tail.current.rotation.z = approach(tail.current.rotation.z, tailZ, dt, 6)
    root.current.position.z = approach(root.current.position.z, rootZ, dt, 22)
  })

  const leg = (i: number, x: number, z: number) => (
    <group ref={hip[i] as RefObject<THREE.Group>} position={[x, -0.04, z]}>
      <Seg from={[0, 0, 0]} to={[0, -0.2, 0]} r0={0.042} r1={0.028} c={coat} flat={dragon} />
      <group ref={knee[i] as RefObject<THREE.Group>} position={[0, -0.2, 0]}>
        <Seg from={[0, 0, 0]} to={[0, -0.17, 0]} r0={0.026} r1={0.022} c={coat} flat={dragon} />
        <mesh position={[0, -0.185, 0]} castShadow>
          <cylinderGeometry args={[0.024, 0.03, 0.04, 10]} />
          <Mat c={dragon ? COLORS.gold : COLORS.dark} metal={dragon} />
        </mesh>
        {dragon && <Cone p={[0, -0.12, -0.03]} r={0.022} h={0.09} seg={5} rot={[-2.6, 0, 0]} c={COLORS.gold} metal />}
      </group>
    </group>
  )

  return (
    <group ref={root}>
      <group ref={body} position={[0, 0.44, 0]}>
        <Seg from={[0, 0, -0.17]} to={[0, 0.02, 0.15]} r0={0.105} r1={0.11} c={coat} flat={dragon} />
        {leg(0, 0.065, 0.13)}
        {leg(1, -0.065, 0.13)}
        {leg(2, 0.07, -0.16)}
        {leg(3, -0.07, -0.16)}

        {!dragon && (
          <group>
            <Box p={[0, 0.005, -0.02]} size={[0.235, 0.13, 0.19]} c={tack} metal={gilded} />
            <Box p={[0, 0.09, -0.02]} size={[0.12, 0.035, 0.15]} c={COLORS.dark} />
          </group>
        )}
        {dragon &&
          [-0.14, -0.06, 0.02, 0.1].map((z) => (
            <Cone key={z} p={[0, 0.13, z]} r={0.022} h={0.08} seg={5} c={COLORS.gold} metal />
          ))}

        <group ref={neck} position={[0, 0.05, 0.15]}>
          <Seg from={[0, 0, 0]} to={[0, 0.22, 0.12]} r0={0.08} r1={0.05} c={coat} flat={dragon} />
          {dragon ? (
            [0.06, 0.12, 0.18].map((y) => <Cone key={y} p={[0, y + 0.05, y * 0.55 - 0.055]} r={0.02} h={0.075} seg={5} rot={[-0.5, 0, 0]} c={COLORS.gold} metal />)
          ) : (
            <Box p={[0, 0.14, 0.015]} size={[0.022, 0.24, 0.05]} rot={[0.5, 0, 0]} c={hair} />
          )}
          {!dragon && (
            // the laurel of the "laurel horse"
            <mesh position={[0, 0.035, 0.02]} rotation={[Math.PI / 2 + 0.5, 0, 0]} castShadow>
              <torusGeometry args={[0.083, 0.014, 6, 18]} />
              <Mat c={gilded ? COLORS.gold : '#5f8f4a'} metal={gilded} flat />
            </mesh>
          )}
          <group ref={head} position={[0, 0.23, 0.12]}>
            <Seg from={[0, 0, 0]} to={[0, -0.09, 0.14]} r0={0.05} r1={0.032} c={coat} flat={dragon} />
            <Cone p={[0.03, 0.055, -0.01]} r={0.015} h={0.05} seg={6} c={coat} />
            <Cone p={[-0.03, 0.055, -0.01]} r={0.015} h={0.05} seg={6} c={coat} />
            <Ball p={[0.042, 0, 0.03]} r={0.01} c={dragon ? COLORS.gold : COLORS.dark} />
            <Ball p={[-0.042, 0, 0.03]} r={0.01} c={dragon ? COLORS.gold : COLORS.dark} />
            {gilded && !dragon && <Box p={[0, -0.025, 0.085]} size={[0.045, 0.02, 0.13]} rot={[0.57, 0, 0]} c={COLORS.gold} metal />}
            {dragon && (
              <group>
                {[-1, 1].map((s) => (
                  <group key={s}>
                    <Seg from={[s * 0.025, 0.04, -0.01]} to={[s * 0.06, 0.17, -0.11]} r0={0.013} r1={0.004} c={COLORS.gold} metal />
                    <Seg from={[s * 0.02, -0.08, 0.14]} to={[s * 0.1, -0.13, 0.19]} r0={0.005} r1={0.002} c={COLORS.gold} metal />
                  </group>
                ))}
              </group>
            )}
          </group>
        </group>

        <group ref={tail} position={[0, 0.04, -0.27]}>
          {dragon ? (
            <group>
              <Seg from={[0, 0, 0]} to={[0, 0.03, -0.17]} r0={0.05} r1={0.032} c={coat} flat />
              <Seg from={[0, 0.03, -0.17]} to={[0, 0.16, -0.28]} r0={0.032} r1={0.014} c={coat} flat />
              <Cone p={[0, 0.21, -0.31]} r={0.035} h={0.11} seg={5} rot={[-0.6, 0, 0]} c={COLORS.gold} metal />
            </group>
          ) : (
            <Seg from={[0, 0, 0]} to={[0, -0.24, -0.1]} r0={0.03} r1={0.01} c={hair} />
          )}
        </group>

        <group position={[0, 0.1, -0.12]}>
          <Banner kanji={kanji} side={side} promoted={promoted} height={0.72} />
        </group>
      </group>
    </group>
  )
}

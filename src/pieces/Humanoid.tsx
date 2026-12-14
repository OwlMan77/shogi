import { useRef } from 'react'
import type { RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { ATTACK_DURATION, COLORS, PALETTE, attackPhases, now } from './data'
import type { Motion, Side } from './data'
import { Ball, Banner, Box, Cone, Hoop, Mat, Seg, approach } from './parts'

export type HumanKind = 'king' | 'gold' | 'silver' | 'monk' | 'lancer' | 'pawn'
export type Weapon = 'fan' | 'katana' | 'short' | 'naginata' | 'staff' | 'yari'
type Crest = 'sun' | 'horns' | 'moon'

interface Stance {
  /** Right (weapon) arm: shoulder pitch, shoulder spread, elbow pitch. Negative pitch = forward/up. */
  armR: [number, number, number]
  armL: [number, number, number]
}

interface Config {
  scale: number
  armor: 'lacquer' | 'gold' | 'silver' | null
  sode: boolean
  head: 'kabuto' | 'jingasa' | 'cowl' | 'topknot'
  crest?: Crest
  weapon: Weapon
  attack: 'slash' | 'thrust'
  robe?: boolean
  coat?: boolean
  stance: Stance
}

const RELAXED: [number, number, number] = [0.05, 0.12, -0.25]

const CONFIG: Record<HumanKind, Config> = {
  king: {
    scale: 1.1, armor: 'lacquer', sode: true, head: 'kabuto', crest: 'sun', weapon: 'fan', attack: 'slash', coat: true,
    stance: { armR: [-0.75, -0.2, -0.95], armL: [-0.1, 0.1, -0.6] },
  },
  gold: {
    scale: 1.0, armor: 'gold', sode: true, head: 'kabuto', crest: 'horns', weapon: 'katana', attack: 'slash',
    stance: { armR: [-0.45, -0.15, -0.9], armL: RELAXED },
  },
  silver: {
    scale: 0.96, armor: 'silver', sode: true, head: 'kabuto', crest: 'moon', weapon: 'naginata', attack: 'slash',
    stance: { armR: [-0.2, -0.18, -1.37], armL: RELAXED },
  },
  monk: {
    scale: 0.98, armor: null, sode: false, head: 'cowl', weapon: 'staff', attack: 'slash', robe: true,
    stance: { armR: [-0.2, -0.18, -1.37], armL: [-0.35, -0.25, -1.5] },
  },
  lancer: {
    scale: 0.93, armor: 'lacquer', sode: false, head: 'topknot', weapon: 'yari', attack: 'thrust',
    stance: { armR: [0.1, -0.12, -1.05], armL: [-0.95, -0.55, -0.6] },
  },
  pawn: {
    scale: 0.82, armor: 'lacquer', sode: false, head: 'jingasa', weapon: 'short', attack: 'slash',
    stance: { armR: [-0.15, -0.15, -0.55], armL: RELAXED },
  },
}

const ARMOR_COLOR = { lacquer: COLORS.lacquer, gold: COLORS.gold, silver: COLORS.silver }

/** Weapons are modelled along +Z of the hand: forward when the arm hangs, up when the elbow is bent 90 degrees. */
export function WeaponMesh({ kind, accent }: { kind: Weapon; accent: string }) {
  switch (kind) {
    case 'katana':
    case 'short': {
      const tip = kind === 'katana' ? 0.44 : 0.3
      return (
        <group>
          <Seg from={[0, 0, -0.06]} to={[0, 0, 0.04]} r0={0.012} c={COLORS.dark} />
          <mesh position={[0, 0, 0.048]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.026, 0.026, 0.008, 12]} />
            <Mat c={COLORS.gold} metal />
          </mesh>
          <group scale={[0.45, 1, 1]}>
            <Seg from={[0, 0, 0.055]} to={[0, 0.012, tip]} r0={0.014} r1={0.003} c={COLORS.steel} metal />
          </group>
        </group>
      )
    }
    case 'naginata':
      return (
        <group>
          <Seg from={[0, 0, -0.5]} to={[0, 0, 0.34]} r0={0.012} c={COLORS.wood} />
          <Seg from={[0, 0, 0.33]} to={[0, 0, 0.36]} r0={0.018} c={COLORS.gold} metal />
          <group scale={[0.4, 1, 1]}>
            <Seg from={[0, 0, 0.36]} to={[0, 0.045, 0.6]} r0={0.024} r1={0.003} c={COLORS.steel} metal />
          </group>
        </group>
      )
    case 'staff':
      return (
        <group>
          <Seg from={[0, 0, -0.5]} to={[0, 0, 0.4]} r0={0.012} c={COLORS.wood} />
          <mesh position={[0, 0, 0.45]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.05, 0.009, 8, 20]} />
            <Mat c={COLORS.gold} metal />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[0, s * 0.045, 0.42]} rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[0.02, 0.005, 6, 14]} />
              <Mat c={COLORS.gold} metal />
            </mesh>
          ))}
        </group>
      )
    case 'yari':
      return (
        <group>
          <Seg from={[0, 0, -0.38]} to={[0, 0, 0.56]} r0={0.011} c={COLORS.wood} />
          <Ball p={[0, 0, 0.55]} r={0.026} c={accent} />
          <group scale={[0.45, 1, 1]}>
            <Seg from={[0, 0, 0.57]} to={[0, 0, 0.78]} r0={0.026} r1={0.003} c={COLORS.steel} metal />
          </group>
        </group>
      )
    case 'fan':
      return (
        <group>
          <Seg from={[0, 0, -0.03]} to={[0, 0, 0.09]} r0={0.011} c={COLORS.dark} />
          <mesh position={[0, 0, 0.17]} scale={[1.2, 1, 1]} castShadow>
            <cylinderGeometry args={[0.08, 0.08, 0.012, 24]} />
            <Mat c={COLORS.gold} metal />
          </mesh>
          <mesh position={[0, 0, 0.17]}>
            <cylinderGeometry args={[0.032, 0.032, 0.016, 16]} />
            <Mat c={accent} />
          </mesh>
        </group>
      )
  }
}

function Kabuto({ color, crest, accent }: { color: string; crest: Crest; accent: string }) {
  return (
    <group>
      <mesh position={[0, 0.012, 0]} scale={[1, 1.05, 1]} castShadow>
        <sphereGeometry args={[0.082, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <Mat c={color} metal />
      </mesh>
      {/* neck guard, open at the face */}
      <mesh position={[0, -0.02, 0]} castShadow>
        <cylinderGeometry args={[0.083, 0.138, 0.07, 14, 1, true, Math.PI * 0.3, Math.PI * 1.4]} />
        <Mat c={color} metal flat />
      </mesh>
      <mesh position={[0, -0.056, 0]}>
        <cylinderGeometry args={[0.138, 0.142, 0.012, 14, 1, true, Math.PI * 0.3, Math.PI * 1.4]} />
        <Mat c={accent} />
      </mesh>
      <Box p={[0, 0.018, 0.082]} size={[0.11, 0.012, 0.05]} rot={[0.3, 0, 0]} c={color} metal />
      {crest !== 'moon' &&
        [-1, 1].map((s) => (
          <Seg key={s} from={[s * 0.02, 0.05, 0.078]} to={[s * (crest === 'sun' ? 0.13 : 0.1), crest === 'sun' ? 0.25 : 0.2, 0.07]} r0={0.012} r1={0.004} c={COLORS.gold} metal />
        ))}
      {crest === 'sun' && (
        <mesh position={[0, 0.12, 0.085]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.045, 0.045, 0.008, 20]} />
          <Mat c={COLORS.gold} metal />
        </mesh>
      )}
      {crest === 'moon' && (
        <mesh position={[0, 0.16, 0.075]} rotation={[0, 0, Math.PI]}>
          <torusGeometry args={[0.078, 0.012, 8, 20, Math.PI]} />
          <Mat c={COLORS.silver} metal />
        </mesh>
      )}
    </group>
  )
}

export interface FigureProps {
  side: Side
  /** Promoted to gold: armour turns gold. */
  gilded?: boolean
  kanji: string
  promoted: boolean
  motion: RefObject<Motion>
}

export function Humanoid({ kind, side, gilded = false, kanji, promoted, motion }: FigureProps & { kind: HumanKind }) {
  const cfg = CONFIG[kind]
  const { cloth, accent } = PALETTE[side]
  const armorKey = cfg.armor && gilded ? 'gold' : cfg.armor
  const armor = armorKey ? ARMOR_COLOR[armorKey] : null
  const plate = armor ?? cloth
  const metal = armorKey === 'gold' || armorKey === 'silver'
  const limbGuard = armor ? (metal ? armor : COLORS.lacquer) : cloth

  const root = useRef<THREE.Group>(null!)
  const hips = useRef<THREE.Group>(null!)
  const spine = useRef<THREE.Group>(null!)
  const neck = useRef<THREE.Group>(null!)
  const legL = useRef<THREE.Group>(null!)
  const legR = useRef<THREE.Group>(null!)
  const kneeL = useRef<THREE.Group>(null!)
  const kneeR = useRef<THREE.Group>(null!)
  const armL = useRef<THREE.Group>(null!)
  const armR = useRef<THREE.Group>(null!)
  const elbowL = useRef<THREE.Group>(null!)
  const elbowR = useRef<THREE.Group>(null!)

  useFrame((_, dt) => {
    const m = motion.current
    const t = now() - m.t0
    const st = cfg.stance
    // targets
    let aR = st.armR[0], eR = st.armR[2], aL = st.armL[0], eL = st.armL[2]
    let lL = 0, lR = 0, kL = 0, kR = 0, sp = 0, hipY = 0.42, rootZ = 0, headY = 0

    if (m.anim === 'walk') {
      const ph = t * Math.PI * 2 * 2.3
      lL = Math.sin(ph) * 0.6
      lR = -Math.sin(ph) * 0.6
      kL = Math.max(0, Math.sin(ph + 1.2)) * 0.8
      kR = Math.max(0, Math.sin(ph + Math.PI + 1.2)) * 0.8
      hipY += Math.abs(Math.sin(ph)) * 0.015
      sp = 0.1
      aR += Math.sin(ph) * 0.08
      if (kind !== 'lancer' && kind !== 'monk') aL += -Math.sin(ph) * 0.4
    } else if (m.anim === 'attack') {
      const { wind, strike } = attackPhases(Math.min(1, t / ATTACK_DURATION))
      if (cfg.attack === 'slash') {
        aR += -1.25 * wind + 1.0 * strike
        eR += -0.3 * wind + 0.55 * strike
        sp = -0.16 * wind + 0.32 * strike
        rootZ = 0.2 * strike
      } else {
        aR += 0.5 * wind - 0.75 * strike
        eR += -0.45 * wind + 0.55 * strike
        aL += 0.3 * wind - 0.3 * strike
        sp = -0.1 * wind + 0.28 * strike
        rootZ = -0.06 * wind + 0.34 * strike
      }
      lL = -0.55 * strike + 0.1 * wind
      lR = 0.4 * strike
      kL = 0.35 * strike
      hipY -= 0.03 * strike
    } else {
      const b = Math.sin(t * 1.7)
      sp = b * 0.015
      aR += b * 0.025
      aL += b * 0.02
      headY = Math.sin(t * 0.6) * 0.18
    }

    const set = (g: THREE.Group, axis: 'x' | 'y', v: number, speed?: number) => { g.rotation[axis] = approach(g.rotation[axis], v, dt, speed) }
    set(armR.current, 'x', aR); set(elbowR.current, 'x', eR)
    set(armL.current, 'x', aL); set(elbowL.current, 'x', eL)
    set(legL.current, 'x', lL); set(legR.current, 'x', lR)
    set(kneeL.current, 'x', kL); set(kneeR.current, 'x', kR)
    set(spine.current, 'x', sp)
    set(neck.current, 'y', headY, 4)
    hips.current.position.y = approach(hips.current.position.y, hipY, dt)
    root.current.position.z = approach(root.current.position.z, rootZ * cfg.scale, dt, 22)
  })

  const leg = (sx: number, legRef: RefObject<THREE.Group>, kneeRef: RefObject<THREE.Group>) => (
    <group ref={legRef} position={[sx * 0.055, 0, 0]}>
      <Seg from={[0, 0, 0]} to={[0, -0.2, 0]} r0={0.05} r1={0.042} c={cloth} />
      <group ref={kneeRef} position={[0, -0.2, 0]}>
        <Seg from={[0, 0, 0]} to={[0, -0.17, 0]} r0={0.04} r1={0.03} c={limbGuard} metal={metal} />
        <Box p={[0, -0.2, 0.02]} size={[0.055, 0.035, 0.11]} c={COLORS.dark} />
      </group>
    </group>
  )

  const arm = (sx: number, armRef: RefObject<THREE.Group>, elbowRef: RefObject<THREE.Group>, spread: number, held?: React.ReactNode) => (
    <group ref={armRef} position={[sx * 0.135, 0.245, 0]} rotation={[0, 0, spread]}>
      <Seg from={[0, 0, 0]} to={[0, -0.14, 0]} r0={0.036} r1={0.03} c={cloth} />
      {cfg.sode && (
        <group position={[sx * 0.028, -0.045, 0]} rotation={[0, 0, sx * 0.2]}>
          <Box size={[0.07, 0.13, 0.115]} c={plate} metal={metal} />
          <Box p={[0, -0.05, 0]} size={[0.074, 0.022, 0.119]} c={accent} />
          <Box p={[0, 0, 0]} size={[0.074, 0.014, 0.119]} c={accent} />
        </group>
      )}
      <group ref={elbowRef} position={[0, -0.14, 0]}>
        <Seg from={[0, 0, 0]} to={[0, -0.13, 0]} r0={0.03} r1={0.026} c={limbGuard} metal={metal} />
        <Ball p={[0, -0.14, 0]} r={0.03} c={COLORS.skin} />
        {held && <group position={[0, -0.14, 0]}>{held}</group>}
      </group>
    </group>
  )

  const HC = 0.125 // head centre above the neck joint
  return (
    <group ref={root} scale={cfg.scale}>
      <group ref={hips} position={[0, 0.42, 0]}>
        <Ball r={0.09} scale={[1, 0.62, 0.8]} c={cloth} />
        {leg(1, legL, kneeL)}
        {leg(-1, legR, kneeR)}
        {armor && !cfg.robe && (
          <group>
            {/* kusazuri: the armoured skirt */}
            <mesh position={[0, -0.06, 0]} scale={[1, 1, 0.8]} castShadow>
              <cylinderGeometry args={[0.1, 0.158, 0.17, 10, 1, true]} />
              <Mat c={plate} metal={metal} flat />
            </mesh>
            <Hoop p={[0, -0.142, 0]} r={0.158} tube={0.01} c={accent} squash={0.8} />
          </group>
        )}
        {cfg.robe && (
          <mesh position={[0, -0.2, 0]} scale={[1, 1, 0.85]} castShadow>
            <cylinderGeometry args={[0.1, 0.175, 0.4, 16]} />
            <Mat c={cloth} />
          </mesh>
        )}

        <group ref={spine}>
          <mesh position={[0, 0.135, 0]} scale={[1, 1, 0.72]} castShadow receiveShadow>
            <cylinderGeometry args={[0.105, 0.085, 0.25, 16]} />
            <Mat c={plate} metal={metal} />
          </mesh>
          <Ball p={[0, 0.255, 0]} r={0.105} scale={[1.15, 0.42, 0.75]} c={plate} metal={metal} />
          <Hoop p={[0, 0.03, 0]} r={0.088} tube={0.017} c={accent} squash={0.75} />
          {armor && (
            <mesh position={[0, 0.17, 0.077]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.026, 0.026, 0.006, 16]} />
              <Mat c={metal ? accent : COLORS.gold} metal={!metal} />
            </mesh>
          )}
          {cfg.coat && (
            <mesh position={[0, 0.1, 0]} scale={[1, 1, 0.8]} castShadow>
              <cylinderGeometry args={[0.122, 0.15, 0.36, 16, 1, true, 0.55, Math.PI * 2 - 1.1]} />
              <Mat c={accent} />
            </mesh>
          )}
          {cfg.robe && (
            <group>
              {/* kesa: the sash across the chest */}
              <Box p={[0, 0.14, 0]} size={[0.27, 0.05, 0.17]} rot={[0, 0, 0.6]} c={accent} />
              <Hoop p={[0, 0.25, 0.01]} r={0.062} tube={0.012} c={COLORS.dark} />
            </group>
          )}
          {kind === 'king' && (
            // sheathed katana at the left hip
            <group position={[0.105, 0.02, 0.02]} rotation={[0.35, 0.25, 0]}>
              <Seg from={[0, 0, -0.26]} to={[0, 0, 0.06]} r0={0.012} c={COLORS.dark} />
              <Seg from={[0, 0, 0.07]} to={[0, 0, 0.16]} r0={0.011} c={accent} />
            </group>
          )}

          <group ref={neck} position={[0, 0.265, 0]}>
            <Seg from={[0, 0, 0]} to={[0, 0.06, 0]} r0={0.03} c={COLORS.skin} />
            <Ball p={[0, HC, 0]} r={0.07} scale={[1, 1.1, 1]} c={COLORS.skin} />
            <Ball p={[0.026, HC + 0.005, 0.064]} r={0.009} c={COLORS.dark} />
            <Ball p={[-0.026, HC + 0.005, 0.064]} r={0.009} c={COLORS.dark} />
            <group position={[0, HC, 0]}>
              {cfg.head === 'kabuto' && <Kabuto color={plate} crest={cfg.crest!} accent={accent} />}
              {cfg.head === 'jingasa' && (
                <group>
                  <Cone p={[0, 0.085, 0]} r={0.155} h={0.075} seg={16} c={gilded ? COLORS.gold : COLORS.lacquer} metal={gilded} />
                  <Hoop p={[0, 0.05, 0]} r={0.153} tube={0.008} c={accent} />
                  <mesh position={[0, 0.075, 0.062]} rotation={[1.15, 0, 0]}>
                    <cylinderGeometry args={[0.024, 0.024, 0.006, 14]} />
                    <Mat c={gilded ? accent : COLORS.gold} metal={!gilded} />
                  </mesh>
                </group>
              )}
              {cfg.head === 'cowl' && (
                <group>
                  <mesh castShadow>
                    <sphereGeometry args={[0.086, 16, 12, Math.PI / 2 + 0.85, Math.PI * 2 - 1.7]} />
                    <Mat c={cloth} />
                  </mesh>
                  <mesh position={[0, -0.105, 0]} castShadow>
                    <cylinderGeometry args={[0.07, 0.155, 0.1, 16, 1, true]} />
                    <Mat c={cloth} />
                  </mesh>
                </group>
              )}
              {cfg.head === 'topknot' && (
                <group>
                  <mesh position={[0, 0.006, -0.004]}>
                    <sphereGeometry args={[0.074, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
                    <Mat c={COLORS.hair} />
                  </mesh>
                  <Ball p={[0, 0.085, -0.025]} r={0.024} c={COLORS.hair} />
                  <Hoop p={[0, 0.03, 0]} r={0.071} tube={0.011} c={accent} />
                </group>
              )}
            </group>
          </group>

          {arm(1, armL, elbowL, cfg.stance.armL[1])}
          {arm(-1, armR, elbowR, cfg.stance.armR[1], <WeaponMesh kind={cfg.weapon} accent={accent} />)}

          <group position={[0, 0.06, -0.09]}>
            <Banner kanji={kanji} side={side} promoted={promoted} height={0.78} />
          </group>
        </group>
      </group>
    </group>
  )
}

/** Total standing height of a humanoid, banner included, for camera framing. */
export function humanoidScale(kind: HumanKind) {
  return CONFIG[kind].scale
}

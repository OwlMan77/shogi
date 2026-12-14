import { Suspense, useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { ATTACK_DURATION, PALETTE, PIECE_BY_ID, now, pieceInfo } from './data'
import type { Motion, PieceId, Side } from './data'
import { Humanoid } from './Humanoid'
import { Horse } from './Horse'
import { Dragon } from './Dragon'
import { Chariot } from './Chariot'
import { GlbFigure } from './GlbFigure'
import { modelFor } from './models'

export interface PieceProps {
  id: PieceId
  side: Side
  promoted: boolean
  /** World position of the square the piece stands on. Changing it makes the piece travel there. */
  position: [number, number]
  /** When the position changes: 'capture' stops short, strikes, then steps onto the square. */
  moveKind?: 'move' | 'capture'
  /** Increment to play the attack animation on the spot. */
  attackNonce?: number
  /** Arrive from above when first placed (a captured piece dropped back onto the field). */
  dropIn?: boolean
  /** Time (see now()) at which this piece is struck down. */
  dieAt?: number | null
  selected?: boolean
  onSelect?: () => void
}

const WALK_PER_SQUARE = 0.3
const JUMP_TIME = 0.75
const STEP_IN_TIME = 0.3
const STRIKE_REACH = 0.85

/** When the pieces of a move are in motion, so the board can time the victim's fall and unlock input. */
export function moveTiming(distance: number, jumps: boolean, capture: boolean) {
  if (jumps) return { approach: JUMP_TIME, hit: JUMP_TIME * 0.9, total: JUMP_TIME }
  if (!capture) { const t = 0.2 + distance * WALK_PER_SQUARE; return { approach: t, hit: t, total: t } }
  const walk = distance - STRIKE_REACH
  const approach = walk > 0.01 ? 0.2 + walk * WALK_PER_SQUARE : 0
  return { approach, hit: approach + ATTACK_DURATION * 0.55, total: approach + ATTACK_DURATION + STEP_IN_TIME }
}

function ProceduralFigure({ id, side, promoted, motion }: { id: PieceId; side: Side; promoted: boolean; motion: React.RefObject<Motion> }) {
  const pro = promoted && !!PIECE_BY_ID[id].pro
  const common = { side, promoted: pro, kanji: pieceInfo(id, pro).kanji, motion }
  switch (id) {
    case 'K': return <Humanoid kind="king" {...common} />
    case 'G': return <Humanoid kind="gold" {...common} />
    case 'S': return <Humanoid kind="silver" gilded={pro} {...common} />
    case 'L': return <Humanoid kind="lancer" gilded={pro} {...common} />
    case 'P': return <Humanoid kind="pawn" gilded={pro} {...common} />
    case 'B': return pro ? <Horse dragon {...common} /> : <Humanoid kind="monk" {...common} />
    case 'N': return <Horse gilded={pro} {...common} />
    case 'R': return pro ? <Dragon {...common} /> : <Chariot {...common} />
  }
}

/** The sculpted model when one has been added for this piece, otherwise the procedural placeholder. */
function Figure(props: { id: PieceId; side: Side; promoted: boolean; motion: React.RefObject<Motion> }) {
  const pro = props.promoted && !!PIECE_BY_ID[props.id].pro
  const model = modelFor(props.id, pro)
  if (!model) return <ProceduralFigure {...props} />
  return (
    <Suspense fallback={null}>
      <GlbFigure key={model.key} modelKey={model.key} files={model.files} side={props.side} promoted={pro} kanji={pieceInfo(props.id, pro).kanji} motion={props.motion} />
    </Suspense>
  )
}

/** A unit on the board: owns travel between squares, facing, and the anim state its figure plays. */
export function Piece({ id, side, promoted, position, moveKind = 'move', attackNonce = 0, dropIn = false, dieAt = null, selected = false, onSelect }: PieceProps) {
  const group = useRef<THREE.Group>(null!)
  const turn = useRef<THREE.Group>(null!)
  const motion = useRef<Motion>({ anim: 'idle', t0: now() })
  const travel = useRef<{
    from: THREE.Vector3; to: THREE.Vector3; stop: THREE.Vector3; t0: number
    approach: number; total: number; jump: boolean; capture: boolean; phase: number
  } | null>(null)
  const placed = useRef(false)
  const falling = useRef<number | null>(null)
  const home = side === 'gote' ? Math.PI : 0 // each army faces the other
  const heading = useRef(home)
  const jumps = id === 'N' && !promoted

  useEffect(() => {
    const to = new THREE.Vector3(position[0], 0, position[1])
    if (!placed.current) {
      group.current.position.copy(to)
      turn.current.rotation.y = home
      placed.current = true
      if (dropIn) falling.current = now()
      return
    }
    const from = group.current.position.clone().setY(0)
    const dist = from.distanceTo(to)
    if (dist < 1e-3) return
    const capture = moveKind === 'capture'
    const timing = moveTiming(dist, jumps, capture)
    const stop = capture && !jumps ? to.clone().addScaledVector(to.clone().sub(from).normalize(), -Math.min(STRIKE_REACH, dist)) : to
    travel.current = { from, to, stop, t0: now(), approach: timing.approach, total: timing.total, jump: jumps, capture: capture && !jumps, phase: 0 }
    heading.current = Math.atan2(to.x - from.x, to.z - from.z)
    motion.current = { anim: 'walk', t0: now() }
  }, [position[0], position[1]]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (attackNonce > 0) motion.current = { anim: 'attack', t0: now() }
  }, [attackNonce])

  useFrame((_, dt) => {
    const t = now()
    if (dieAt != null && t > dieAt) {
      // struck down: topple backwards, then sink into the ground
      const k = t - dieAt
      turn.current.rotation.x = -Math.min(1, k / 0.35) * (Math.PI / 2)
      if (k > 0.6) group.current.position.y = -(k - 0.6) * 0.7
      return
    }
    const tr = travel.current
    if (tr) {
      const e = t - tr.t0
      const pos = group.current.position
      if (tr.jump) {
        const u = Math.min(1, e / tr.total)
        pos.lerpVectors(tr.from, tr.to, u * u * (3 - 2 * u))
        pos.y = Math.sin(Math.PI * u) * 0.9
      } else if (!tr.capture) {
        pos.lerpVectors(tr.from, tr.to, Math.min(1, e / tr.total))
      } else if (e < tr.approach) {
        pos.lerpVectors(tr.from, tr.stop, e / tr.approach)
      } else if (e < tr.approach + ATTACK_DURATION) {
        pos.copy(tr.stop)
        if (tr.phase < 1) { tr.phase = 1; motion.current = { anim: 'attack', t0: t } }
      } else {
        if (tr.phase < 2) { tr.phase = 2; motion.current = { anim: 'walk', t0: t } }
        pos.lerpVectors(tr.stop, tr.to, Math.min(1, (e - tr.approach - ATTACK_DURATION) / STEP_IN_TIME))
      }
      if (e >= tr.total) {
        pos.copy(tr.to)
        travel.current = null
        heading.current = home
        motion.current = { anim: 'idle', t0: t }
      }
    } else if (motion.current.anim === 'attack' && t - motion.current.t0 > ATTACK_DURATION) {
      motion.current = { anim: 'idle', t0: t }
    }
    if (falling.current != null) {
      const u = Math.min(1, (t - falling.current) / 0.45)
      group.current.position.y = 3 * (1 - u) * (1 - u)
      if (u >= 1) falling.current = null
    }
    // turn towards the direction of travel, then back to facing the enemy
    let d = heading.current - turn.current.rotation.y
    d = Math.atan2(Math.sin(d), Math.cos(d))
    turn.current.rotation.y += d * (1 - Math.exp(-dt * 12))
  })

  const accent = PALETTE[side].accent
  return (
    <group
      ref={group}
      onClick={onSelect ? (e) => { e.stopPropagation(); onSelect() } : undefined}
      onPointerOver={onSelect ? () => { document.body.style.cursor = 'pointer' } : undefined}
      onPointerOut={onSelect ? () => { document.body.style.cursor = '' } : undefined}
    >
      {dieAt == null && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} renderOrder={4}>
          <ringGeometry args={[0.36, selected ? 0.45 : 0.4, 40]} />
          <meshBasicMaterial color={selected ? '#ffd76a' : accent} transparent opacity={selected ? 0.95 : 0.7} depthWrite={false} />
        </mesh>
      )}
      <group ref={turn}>
        <Figure id={id} side={side} promoted={promoted} motion={motion} />
      </group>
    </group>
  )
}

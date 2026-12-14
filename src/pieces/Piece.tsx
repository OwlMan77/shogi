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
  /** Increment to play the attack animation. */
  attackNonce: number
  selected: boolean
  onSelect: () => void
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
    <Suspense fallback={<ProceduralFigure {...props} />}>
      <GlbFigure modelKey={model.key} files={model.files} side={props.side} promoted={pro} kanji={pieceInfo(props.id, pro).kanji} motion={props.motion} />
    </Suspense>
  )
}

/** A unit on the board: owns travel between squares, facing, and the anim state its figure plays. */
export function Piece({ id, side, promoted, position, attackNonce, selected, onSelect }: PieceProps) {
  const group = useRef<THREE.Group>(null!)
  const turn = useRef<THREE.Group>(null!)
  const motion = useRef<Motion>({ anim: 'idle', t0: now() })
  const travel = useRef<{ from: THREE.Vector3; to: THREE.Vector3; t0: number; dur: number; jump: boolean } | null>(null)
  const placed = useRef(false)
  const heading = useRef(0)
  const jumps = id === 'N' && !promoted

  useEffect(() => {
    const to = new THREE.Vector3(position[0], 0, position[1])
    if (!placed.current) {
      group.current.position.copy(to)
      placed.current = true
      return
    }
    const from = group.current.position.clone().setY(0)
    const dist = from.distanceTo(to)
    if (dist < 1e-3) return
    travel.current = { from, to, t0: now(), dur: jumps ? 0.75 : 0.2 + dist * 0.42, jump: jumps }
    heading.current = Math.atan2(to.x - from.x, to.z - from.z)
    motion.current = { anim: 'walk', t0: now() }
  }, [position[0], position[1]]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (attackNonce > 0) motion.current = { anim: 'attack', t0: now() }
  }, [attackNonce])

  useFrame((_, dt) => {
    const tr = travel.current
    if (tr) {
      const u = Math.min(1, (now() - tr.t0) / tr.dur)
      const k = tr.jump ? u * u * (3 - 2 * u) : u
      group.current.position.lerpVectors(tr.from, tr.to, k)
      if (tr.jump) group.current.position.y = Math.sin(Math.PI * u) * 0.9
      if (u >= 1) {
        travel.current = null
        heading.current = 0
        motion.current = { anim: 'idle', t0: now() }
      }
    } else if (motion.current.anim === 'attack' && now() - motion.current.t0 > ATTACK_DURATION) {
      motion.current = { anim: 'idle', t0: now() }
    }
    // turn towards the direction of travel, then back to facing forward
    let d = heading.current - turn.current.rotation.y
    d = Math.atan2(Math.sin(d), Math.cos(d))
    turn.current.rotation.y += d * (1 - Math.exp(-dt * 12))
  })

  const accent = PALETTE[side].accent
  return (
    <group
      ref={group}
      onClick={(e) => { e.stopPropagation(); onSelect() }}
      onPointerOver={() => { document.body.style.cursor = 'pointer' }}
      onPointerOut={() => { document.body.style.cursor = '' }}
    >
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0]}>
        <ringGeometry args={[0.36, selected ? 0.44 : 0.4, 40]} />
        <meshBasicMaterial color={selected ? '#ffd76a' : accent} transparent opacity={selected ? 0.95 : 0.6} />
      </mesh>
      <group ref={turn}>
        <Figure id={id} side={side} promoted={promoted} motion={motion} />
      </group>
    </group>
  )
}

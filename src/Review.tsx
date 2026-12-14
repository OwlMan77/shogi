import { useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import * as THREE from 'three'
import { PIECES, PIECE_BY_ID, SQUARE, pieceInfo } from './pieces/data'
import type { PieceId, Side } from './pieces/data'
import { Piece } from './pieces/Piece'

const COLS = 8
const ROWS = 6
const START_ROW = 1

type Unit = { col: number; row: number; promoted: boolean; attack: number }
type Units = Record<PieceId, Unit>

const worldX = (col: number) => (col - (COLS - 1) / 2) * SQUARE
const worldZ = (row: number) => (row - (ROWS - 1) / 2) * SQUARE

function initialUnits(promoted: boolean): Units {
  return Object.fromEntries(
    PIECES.map((p, i) => [p.id, { col: i, row: START_ROW, promoted: promoted && !!p.pro, attack: 0 }]),
  ) as Units
}

/** Squares the piece can reach from where it stands, on this small review board. */
function reachable(id: PieceId, units: Units): [number, number][] {
  const u = units[id]
  const { moves } = pieceInfo(id, u.promoted)
  const taken = new Set(Object.values(units).map((o) => `${o.col},${o.row}`))
  const inside = (c: number, r: number) => c >= 0 && c < COLS && r >= 0 && r < ROWS
  const out: [number, number][] = []
  for (const [dx, dz] of [...(moves.step ?? []), ...(moves.jump ?? [])]) {
    const c = u.col + dx, r = u.row + dz
    if (inside(c, r) && !taken.has(`${c},${r}`)) out.push([c, r])
  }
  for (const [dx, dz] of moves.slide ?? []) {
    let c = u.col + dx, r = u.row + dz
    while (inside(c, r) && !taken.has(`${c},${r}`)) {
      out.push([c, r])
      c += dx
      r += dz
    }
  }
  return out
}

function Board({ targets, onPick }: { targets: [number, number][]; onPick: (c: number, r: number) => void }) {
  const lines = useMemo(() => {
    const pts: number[] = []
    const w = (COLS * SQUARE) / 2, d = (ROWS * SQUARE) / 2
    for (let i = 0; i <= COLS; i++) pts.push(-w + i * SQUARE, 0.003, -d, -w + i * SQUARE, 0.003, d)
    for (let j = 0; j <= ROWS; j++) pts.push(-w, 0.003, -d + j * SQUARE, w, 0.003, -d + j * SQUARE)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    return g
  }, [])
  return (
    <group>
      <mesh position={[0, -0.12, 0]} receiveShadow>
        <boxGeometry args={[COLS * SQUARE + 0.5, 0.24, ROWS * SQUARE + 0.5]} />
        <meshStandardMaterial color="#d9b77c" roughness={0.85} />
      </mesh>
      <lineSegments geometry={lines}>
        <lineBasicMaterial color="#4a3520" />
      </lineSegments>
      {targets.map(([c, r]) => (
        <mesh
          key={`${c},${r}`}
          position={[worldX(c), 0.005, worldZ(r)]}
          rotation={[-Math.PI / 2, 0, 0]}
          onClick={(e) => { e.stopPropagation(); onPick(c, r) }}
          onPointerOver={() => { document.body.style.cursor = 'pointer' }}
          onPointerOut={() => { document.body.style.cursor = '' }}
        >
          <planeGeometry args={[SQUARE - 0.08, SQUARE - 0.08]} />
          <meshBasicMaterial color="#e2573a" transparent opacity={0.4} />
        </mesh>
      ))}
    </group>
  )
}

const query = new URLSearchParams(location.search)
/** ?view=side puts the close-up camera at the piece's flank, for checking poses. */
const SIDE_VIEW = query.get('view') === 'side'

/** Free orbit by default; in close-up mode the camera follows the selected piece. */
function CameraRig({ focus, x, z }: { focus: boolean; x: number; z: number }) {
  const controls = useRef<OrbitControlsImpl>(null)
  const target = useMemo(() => new THREE.Vector3(), [])
  const eye = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera }, dt) => {
    if (!focus || !controls.current) return
    const k = 1 - Math.exp(-dt * 5)
    target.set(x, 0.6, z)
    if (SIDE_VIEW) eye.set(x + 2.7, 0.9, z + 0.5)
    else eye.set(x + 1.15, 1.25, z + 2.7)
    controls.current.target.lerp(target, k)
    camera.position.lerp(eye, k)
    controls.current.update()
  })
  return <OrbitControls ref={controls} enabled={!focus} target={[0, 0.4, 0]} maxPolarAngle={1.5} minDistance={2} maxDistance={16} />
}


export default function Review() {
  const [side, setSide] = useState<Side>(query.get('side') === 'gote' ? 'gote' : 'sente')
  const [units, setUnits] = useState<Units>(() => initialUnits(query.get('pro') === '1'))
  const [selected, setSelected] = useState<PieceId>((query.get('sel') as PieceId) in PIECE_BY_ID ? (query.get('sel') as PieceId) : 'K')
  const [focus, setFocus] = useState(query.get('focus') === '1')

  const unit = units[selected]
  const type = PIECE_BY_ID[selected]
  const info = pieceInfo(selected, unit.promoted)
  const targets = useMemo(() => reachable(selected, units), [selected, units])
  const patch = (id: PieceId, p: Partial<Unit>) => setUnits((u) => ({ ...u, [id]: { ...u[id], ...p } }))

  return (
    <div className="app">
      <Canvas shadows camera={{ position: [0, 5.4, 7.6], fov: 35 }} dpr={[1, 2]}>
        <color attach="background" args={['#1b1c21']} />
        <hemisphereLight args={['#fff4e0', '#3a3c46', 1.7]} />
        <directionalLight
          position={[4, 9, 6]}
          intensity={2.6}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-6}
          shadow-camera-right={6}
          shadow-camera-top={5}
          shadow-camera-bottom={-5}
          shadow-bias={-0.0004}
        />
        <Board targets={targets} onPick={(col, row) => patch(selected, { col, row })} />
        {PIECES.map((p) => (
          <Piece
            key={p.id}
            id={p.id}
            side={side}
            promoted={units[p.id].promoted}
            position={[worldX(units[p.id].col), worldZ(units[p.id].row)]}
            attackNonce={units[p.id].attack}
            selected={p.id === selected}
            onSelect={() => setSelected(p.id)}
          />
        ))}
        <CameraRig focus={focus} x={worldX(unit.col)} z={worldZ(unit.row)} />
      </Canvas>

      <header className="hud top">
        <h1>Shogi Tactics</h1>
        <p>Model review. Pick a piece, click a red square to send it there, drag to orbit.</p>
      </header>

      <section className="hud bottom">
        <div className="chips">
          {PIECES.map((p) => {
            const i = pieceInfo(p.id, units[p.id].promoted)
            return (
              <button key={p.id} type="button" className="chip" aria-pressed={p.id === selected} onClick={() => setSelected(p.id)}>
                <span className={units[p.id].promoted ? 'kanji promoted' : 'kanji'}>{i.kanji}</span>
                <span className="chip-name">{i.name}</span>
              </button>
            )
          })}
        </div>
        <div className="detail">
          <div className="detail-text">
            <h2>
              {info.name} <span className="romaji">{info.romaji}</span>
            </h2>
            <p className="figure">{info.figure}</p>
            <p>{info.rule}</p>
          </div>
          <div className="actions">
            <button type="button" onClick={() => patch(selected, { attack: unit.attack + 1 })}>Attack</button>
            <button type="button" disabled={!type.pro} onClick={() => patch(selected, { promoted: !unit.promoted })}>
              {unit.promoted ? 'Demote' : type.pro ? 'Promote' : 'No promotion'}
            </button>
            <button type="button" aria-pressed={focus} onClick={() => setFocus((f) => !f)}>Close-up</button>
            <button type="button" onClick={() => setSide((s) => (s === 'sente' ? 'gote' : 'sente'))}>
              {side === 'sente' ? 'Show Gote colours' : 'Show Sente colours'}
            </button>
            <button type="button" onClick={() => setUnits(initialUnits(false))}>Reset</button>
          </div>
        </div>
      </section>
    </div>
  )
}

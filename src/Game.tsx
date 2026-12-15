import { Suspense, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { PIECE_BY_ID } from './pieces/data'
import type { PieceId, Side } from './pieces/data'
import { Piece, moveTiming } from './pieces/Piece'
import { AfterFrames, StartingModelsReady } from './pieces/Preload'
import { Battlefield } from './scene/Battlefield'
import { CLEAN_GROUP, PaintedLook } from './scene/PaintedLook'
import { FramePacer, keepFullRate } from './scene/pace'
import { ResolutionPacer, startingDpr } from './scene/resolution'
import { ShadowPacer } from './scene/shadows'
import { Detail, TopBar, switchView } from './Hud'
import { SIZE, canPromote, hand, unitAt } from './game/rules'
import type { Game as GameState, Square, Unit } from './game/rules'
import { SIDE_NAME, useShogi } from './game/useShogi'
import type { Selection } from './game/useShogi'

const worldX = (col: number) => col - (SIZE - 1) / 2
const worldZ = (row: number) => row - (SIZE - 1) / 2

// Module constants: fresh objects on every render would make the canvas re-apply the camera.
const CAMERA = { position: [0, 7.4, -11.4] as [number, number, number], fov: 40 }
const LOOK_AT: [number, number, number] = [0, 0, -0.9]

function Targets({ squares, unit, units, onPick }: { squares: Square[]; unit: Unit | null; units: Unit[]; onPick: (c: number, r: number) => void }) {
  return (
    <group>
      {squares.map(([c, r]) => {
        const enemy = !!unitAt(units, c, r)
        const promotes = !!unit && canPromote(unit, r)
        return (
          <group key={`${c},${r}`} position={[worldX(c), 0.01, worldZ(r)]}>
            <mesh
              renderOrder={3}
              rotation={[-Math.PI / 2, 0, 0]}
              onClick={(e) => { e.stopPropagation(); onPick(c, r) }}
              onPointerOver={() => { document.body.style.cursor = 'pointer' }}
              onPointerOut={() => { document.body.style.cursor = '' }}
            >
              <planeGeometry args={[0.92, 0.92]} />
              <meshBasicMaterial color={enemy ? '#ff3b1f' : promotes ? '#ffd23f' : '#ffffff'} transparent opacity={enemy ? 0.5 : promotes ? 0.45 : 0.32} depthWrite={false} />
            </mesh>
            {enemy && (
              // a tall, invisible click target so striking an enemy does not need a pixel-perfect click
              <mesh position={[0, 0.5, 0]} onClick={(e) => { e.stopPropagation(); onPick(c, r) }}>
                <cylinderGeometry args={[0.42, 0.42, 1, 12]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              </mesh>
            )}
          </group>
        )
      })}
    </group>
  )
}

function Hand({ game, side, selection, enabled, onPick }: { game: GameState; side: Side; selection: Selection; enabled: boolean; onPick: (id: PieceId) => void }) {
  const held = hand(game, side)
  return (
    <aside className={`hand ${side}`} aria-label={`${SIDE_NAME[side]} captured pieces`}>
      <h2>{SIDE_NAME[side]} reserves</h2>
      {held.length === 0 && <p className="empty">No captured pieces yet</p>}
      <div className="hand-list">
        {held.map((h) => (
          <button
            key={h.id}
            type="button"
            className="chip"
            disabled={!enabled}
            aria-pressed={selection?.kind === 'drop' && selection.id === h.id && enabled}
            onClick={() => onPick(h.id)}
          >
            <span className="kanji">{PIECE_BY_ID[h.id].kanji}</span>
            <span className="chip-name">{PIECE_BY_ID[h.id].name}</span>
            <span className="count">×{h.count}</span>
          </button>
        ))}
      </div>
    </aside>
  )
}

/** How many frames the full board is drawn, unseen, before onReady: covers shader compiles and texture uploads. */
const SETTLE_FRAMES = 4

const timing = (mover: Unit, distance: number, capture: boolean) => moveTiming(distance, mover.id === 'N' && !mover.promoted, capture)

/** Android can be turned on its side from a button; an iPhone cannot, and its owner turns it by hand. */
const canLock = typeof document.documentElement.requestFullscreen === 'function' && 'orientation' in screen && 'lock' in screen.orientation
async function lockLandscape() {
  try {
    await document.documentElement.requestFullscreen()
    await (screen.orientation as unknown as { lock: (o: string) => Promise<void> }).lock('landscape')
  } catch {
    // The browser would not: the request to turn the phone stays on screen.
  }
}

/** The 3D battlefield. onReady fires once both armies are on the board and have been drawn, so the scene can be revealed whole. */
export default function Game({ onReady }: { onReady?: () => void }) {
  const shogi = useShogi(timing)
  const { game, selection, selectedUnit, fallen, last, humanTurn } = shogi
  // Pieces stay off the board until every starting model is ready, so they all arrive in one frame.
  const [armiesLoaded, setArmiesLoaded] = useState(false)
  // A mock-up of a woodblock-print look; ?style=painted starts with it on.
  // Resolution follows the frame rate: see ResolutionPacer.
  const [dpr, setDpr] = useState(startingDpr)
  const [painted, setPainted] = useState(() => new URLSearchParams(location.search).get('style') === 'painted')

  return (
    <div className="app field">
      <Canvas shadows camera={CAMERA} dpr={dpr} frameloop="demand">
        <FramePacer active={shogi.busy || fallen.length > 0 || !armiesLoaded} />
        <ResolutionPacer dpr={dpr} onChange={setDpr} />
        <ShadowPacer live={shogi.busy || fallen.length > 0 || !armiesLoaded} watch={game} />
        {painted && <PaintedLook />}
        <Battlefield flying={game.winner ?? game.turn} />
        {!armiesLoaded && <Suspense fallback={null}><StartingModelsReady onReady={() => setArmiesLoaded(true)} /></Suspense>}
        {armiesLoaded && onReady && <AfterFrames count={SETTLE_FRAMES} onDone={onReady} />}
        {/* Everything in this group stays sharp when the painted look is on. */}
        <group name={CLEAN_GROUP}>
          <Targets squares={shogi.targets} unit={selectedUnit} units={game.units} onPick={shogi.pickSquare} />
          {armiesLoaded && game.units.filter((u) => !u.inHand).map((u) => (
            <Piece
              key={u.uid}
              id={u.id}
              side={u.side}
              promoted={u.promoted}
              position={[worldX(u.col), worldZ(u.row)]}
              moveKind={last?.uid === u.uid && last.capture ? 'capture' : 'move'}
              dropIn={last?.uid === u.uid && last.dropped}
              selected={selection?.kind === 'unit' && selection.uid === u.uid}
              onSelect={shogi.canSelect(u) ? () => shogi.select(u.uid) : undefined}
            />
          ))}
          {fallen.map((f) => (
            <Piece key={f.key} id={f.unit.id} side={f.unit.side} promoted={f.unit.promoted} position={[worldX(f.unit.col), worldZ(f.unit.row)]} dieAt={f.dieAt} />
          ))}
        </group>
        <OrbitControls onChange={() => keepFullRate(0.4)} target={LOOK_AT} maxPolarAngle={1.45} minDistance={4} maxDistance={24} />
      </Canvas>

      <TopBar shogi={shogi} other="tiles">
        <button type="button" aria-pressed={painted} onClick={() => setPainted((p) => !p)}>Painted look</button>
      </TopBar>

      <Hand game={game} side="gote" selection={selection} enabled={humanTurn && game.turn === 'gote'} onPick={shogi.selectDrop} />
      <Hand game={game} side="sente" selection={selection} enabled={humanTurn && game.turn === 'sente'} onPick={shogi.selectDrop} />

      <Detail shogi={shogi} />

      {/* Shown by index.css only on a phone held upright: the battlefield is laid out for a wide screen. */}
      <div className="turn">
        <div className="turn-box">
          <p className="turn-sign" aria-hidden="true">⟳</p>
          <h2>Turn your phone sideways</h2>
          <p>The battlefield is played in landscape.</p>
          <div className="actions">
            {canLock && <button type="button" onClick={lockLandscape}>Go full screen</button>}
            <button type="button" onClick={() => switchView('tiles')}>Use the tile board</button>
          </div>
        </div>
      </div>
    </div>
  )
}

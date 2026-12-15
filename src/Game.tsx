import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { PIECE_BY_ID, now, pieceInfo } from './pieces/data'
import type { PieceId, Side } from './pieces/data'
import { Piece, moveTiming } from './pieces/Piece'
import { AfterFrames, StartingModelsReady } from './pieces/Preload'
import { useMusicMuted } from './music'
import { Battlefield } from './scene/Battlefield'
import { chooseAction } from './game/ai'
import type { Action } from './game/ai'
import {
  SIZE, applyDrop, applyMove, canPromote, hand, inCheck, inPromotionZone, legalDrops, legalMoves, mustPromote, newGame, unitAt,
} from './game/rules'
import type { Game as GameState, Square, Unit } from './game/rules'

const worldX = (col: number) => col - (SIZE - 1) / 2
const worldZ = (row: number) => row - (SIZE - 1) / 2
const SIDE_NAME: Record<Side, string> = { sente: 'Red army', gote: 'Blue army' }

// Module constants: fresh objects on every render would make the canvas re-apply the camera.
const CAMERA = { position: [0, 7.4, -11.4] as [number, number, number], fov: 40 }
const LOOK_AT: [number, number, number] = [0, 0, -0.9]

/** ?scenario=skirmish starts from a small position with a capture, a promotion and a drop one move away. */
function firstGame(): GameState {
  if (new URLSearchParams(location.search).get('scenario') !== 'skirmish') return newGame()
  const list: [PieceId, Side, number, number, boolean?][] = [
    ['K', 'sente', 4, 0], ['R', 'sente', 1, 1], ['S', 'sente', 6, 5], ['P', 'sente', 0, 0, true],
    ['K', 'gote', 4, 8], ['P', 'gote', 1, 5], ['G', 'gote', 5, 8], ['L', 'gote', 8, 8],
  ]
  const units = list.map(([id, side, col, row, inHand], i) => ({ uid: i + 1, id, side, col, row, promoted: false, inHand: !!inHand }))
  return { units, turn: 'sente', winner: null }
}

type Selection = { kind: 'unit'; uid: number } | { kind: 'drop'; id: PieceId } | null
interface Fallen { key: string; unit: Unit; dieAt: number }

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

/** onReady fires once both armies are on the board and have been drawn, so the scene can be revealed whole. */
export default function Game({ onReady }: { onReady?: () => void }) {
  const [game, setGame] = useState<GameState>(firstGame)
  const [musicMuted, toggleMusic] = useMusicMuted()
  // Pieces stay off the board until every starting model is ready, so they all arrive in one frame.
  const [armiesLoaded, setArmiesLoaded] = useState(false)
  const [selection, setSelection] = useState<Selection>(null)
  const [pending, setPending] = useState<{ uid: number; col: number; row: number } | null>(null)
  const [fallen, setFallen] = useState<Fallen[]>([])
  const [busy, setBusy] = useState(false)
  const [vsComputer, setVsComputer] = useState(true)
  const [last, setLast] = useState<{ uid: number; capture: boolean; dropped: boolean } | null>(null)
  const timers = useRef<number[]>([])
  const later = (fn: () => void, seconds: number) => { timers.current.push(window.setTimeout(fn, seconds * 1000)) }
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const humanTurn = !game.winner && !busy && !(vsComputer && game.turn === 'gote')
  const selectedUnit = selection?.kind === 'unit' ? game.units.find((u) => u.uid === selection.uid) ?? null : null
  const targets = useMemo<Square[]>(() => {
    if (!humanTurn || !selection) return []
    if (selection.kind === 'drop') return legalDrops(game, game.turn, selection.id)
    return selectedUnit ? legalMoves(game, selectedUnit) : []
  }, [game, selection, selectedUnit, humanTurn])

  function play(action: Action) {
    setSelection(null)
    setPending(null)
    if (action.kind === 'drop') {
      const { game: next, uid } = applyDrop(game, game.turn, action.id, action.col, action.row)
      setLast({ uid, capture: false, dropped: true })
      setGame(next)
      setBusy(true)
      later(() => setBusy(false), 0.6)
      return
    }
    const mover = game.units.find((u) => u.uid === action.uid)!
    const victim = unitAt(game.units, action.col, action.row)
    const dist = Math.hypot(action.col - mover.col, action.row - mover.row)
    const timing = moveTiming(dist, mover.id === 'N' && !mover.promoted, !!victim)
    if (victim) {
      const entry: Fallen = { key: `${victim.uid}-${Date.now()}`, unit: victim, dieAt: now() + timing.hit }
      setFallen((f) => [...f, entry])
      later(() => setFallen((f) => f.filter((x) => x.key !== entry.key)), timing.hit + 1.5)
    }
    setLast({ uid: action.uid, capture: !!victim, dropped: false })
    setGame(applyMove(game, action.uid, action.col, action.row, action.promote))
    setBusy(true)
    later(() => setBusy(false), timing.total + 0.15)
  }

  // the computer plays the blue army
  useEffect(() => {
    if (!vsComputer || game.turn !== 'gote' || game.winner || busy) return
    const id = window.setTimeout(() => {
      const action = chooseAction(game, 'gote')
      if (action) play(action)
    }, 450)
    return () => clearTimeout(id)
  }, [game, busy, vsComputer]) // eslint-disable-line react-hooks/exhaustive-deps

  function pickSquare(col: number, row: number) {
    if (!humanTurn || !selection) return
    if (selection.kind === 'drop') return play({ kind: 'drop', id: selection.id, col, row })
    const u = selectedUnit!
    if (mustPromote(u, row)) return play({ kind: 'move', uid: u.uid, col, row, promote: true })
    if (canPromote(u, row)) return setPending({ uid: u.uid, col, row })
    play({ kind: 'move', uid: u.uid, col, row, promote: false })
  }

  function restart() {
    timers.current.forEach(clearTimeout)
    timers.current = []
    setGame(newGame())
    setSelection(null)
    setPending(null)
    setFallen([])
    setLast(null)
    setBusy(false)
  }

  const check = !game.winner && inCheck(game.units, game.turn)
  const info = selectedUnit ? pieceInfo(selectedUnit.id, selectedUnit.promoted) : selection?.kind === 'drop' ? PIECE_BY_ID[selection.id] : null
  const pendingUnit = pending ? game.units.find((u) => u.uid === pending.uid)! : null
  const status = game.winner
    ? `${SIDE_NAME[game.winner]} wins: the enemy king has no escape`
    : `${SIDE_NAME[game.turn]} to move${check ? ': king under attack!' : ''}`

  return (
    <div className="app">
      <Canvas shadows camera={CAMERA} dpr={[1, 1.75]}>
        <Battlefield flying={game.winner ?? game.turn} />
        {!armiesLoaded && <Suspense fallback={null}><StartingModelsReady onReady={() => setArmiesLoaded(true)} /></Suspense>}
        {armiesLoaded && onReady && <AfterFrames count={SETTLE_FRAMES} onDone={onReady} />}
        <Targets squares={pending ? [] : targets} unit={selectedUnit} units={game.units} onPick={pickSquare} />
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
            onSelect={humanTurn && u.side === game.turn ? () => { setPending(null); setSelection({ kind: 'unit', uid: u.uid }) } : undefined}
          />
        ))}
        {fallen.map((f) => (
          <Piece key={f.key} id={f.unit.id} side={f.unit.side} promoted={f.unit.promoted} position={[worldX(f.unit.col), worldZ(f.unit.row)]} dieAt={f.dieAt} />
        ))}
        <OrbitControls target={LOOK_AT} maxPolarAngle={1.45} minDistance={4} maxDistance={24} />
      </Canvas>

      <header className="hud top">
        <div>
          <h1>Shogi</h1>
          <p className={`status ${game.winner ?? game.turn}`} role="status">{status}</p>
        </div>
        <div className="actions">
          <button type="button" aria-pressed={vsComputer} onClick={() => setVsComputer((v) => !v)}>
            {vsComputer ? 'Playing the computer' : 'Two players'}
          </button>
          <button type="button" onClick={restart}>New battle</button>
          <button type="button" aria-pressed={!musicMuted} onClick={toggleMusic}>
            {musicMuted ? 'Music off' : 'Music on'}
          </button>
        </div>
      </header>

      <Hand game={game} side="gote" selection={selection} enabled={humanTurn && game.turn === 'gote'} onPick={(id) => setSelection({ kind: 'drop', id })} />
      <Hand game={game} side="sente" selection={selection} enabled={humanTurn && game.turn === 'sente'} onPick={(id) => setSelection({ kind: 'drop', id })} />

      <section className="hud bottom">
        {pending && pendingUnit && (
          <div className="detail prompt" role="dialog" aria-label="Promotion">
            <div className="detail-text">
              <h2>Promote to {PIECE_BY_ID[pendingUnit.id].pro!.name}?</h2>
              <p>{PIECE_BY_ID[pendingUnit.id].pro!.rule} Promotion lasts until the piece is captured.</p>
            </div>
            <div className="actions">
              <button type="button" onClick={() => play({ kind: 'move', ...pending, promote: true })}>Promote</button>
              <button type="button" onClick={() => play({ kind: 'move', ...pending, promote: false })}>Stay as {PIECE_BY_ID[pendingUnit.id].name}</button>
              <button type="button" onClick={() => setPending(null)}>Cancel</button>
            </div>
          </div>
        )}
        {!pending && (
          <div className="detail">
            {info ? (
              <div className="detail-text">
                <h2>{info.name} <span className="romaji">{info.romaji}</span></h2>
                <p>{selection?.kind === 'drop' ? 'Captured piece: click a lit square to send it back into the fight on your side. ' : ''}{info.rule}</p>
                {selectedUnit && !selectedUnit.promoted && PIECE_BY_ID[selectedUnit.id].pro && (
                  <p className="figure">
                    {inPromotionZone(selectedUnit.side, selectedUnit.row) ? 'Inside the enemy camp: its next move can promote it' : 'Reach the enemy camp (gold squares) to promote'} to {PIECE_BY_ID[selectedUnit.id].pro!.name}.
                  </p>
                )}
              </div>
            ) : (
              <div className="detail-text">
                <h2>How to play</h2>
                <p>Pick one of your soldiers to see where it can go. White squares are moves, red squares strike an enemy, gold squares let it promote. Captured enemies join your reserves. Trap the enemy king to win.</p>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { PIECE_BY_ID, now, pieceInfo } from '../pieces/data'
import type { PieceId, Side } from '../pieces/data'
import type { Action, Difficulty } from './ai'
import { askComputer, nextDifficulty, prepareComputer, saveDifficulty, savedDifficulty } from './opponent'
import { applyDrop, applyMove, canPromote, inCheck, legalDrops, legalMoves, mustPromote, newGame, unitAt } from './rules'
import type { Game as GameState, Square, Unit } from './rules'

export const SIDE_NAME: Record<Side, string> = { sente: 'Red army', gote: 'Blue army' }

export type Selection = { kind: 'unit'; uid: number } | { kind: 'drop'; id: PieceId } | null
/** A captured piece that is still on screen while it is struck down. */
export interface Fallen { key: string; unit: Unit; dieAt: number }
/** How long a move takes to show: `hit` is when a capture lands, `total` when the board is free again. Seconds. */
export interface Timing { hit: number; total: number }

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

/**
 * The whole game as seen by a screen: position, selection, whose turn, the computer opponent.
 * Both the 3D battlefield and the tile board are drawn from this. `timing` says how long the
 * screen needs to show a move; input is held until it is over.
 */
export function useShogi(timing: (mover: Unit, distance: number, capture: boolean) => Timing, dropSeconds = 0.6) {
  const [game, setGame] = useState<GameState>(firstGame)
  const [selection, setSelection] = useState<Selection>(null)
  const [pending, setPending] = useState<{ uid: number; col: number; row: number } | null>(null)
  const [fallen, setFallen] = useState<Fallen[]>([])
  const [busy, setBusy] = useState(false)
  const [vsComputer, setVsComputer] = useState(true)
  const [difficulty, setDifficulty] = useState<Difficulty>(savedDifficulty)
  const [last, setLast] = useState<{ uid: number; capture: boolean; dropped: boolean } | null>(null)
  const timers = useRef<number[]>([])
  const later = (fn: () => void, seconds: number) => { timers.current.push(window.setTimeout(fn, seconds * 1000)) }
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const humanTurn = !game.winner && !busy && !(vsComputer && game.turn === 'gote')
  const selectedUnit = selection?.kind === 'unit' ? game.units.find((u) => u.uid === selection.uid) ?? null : null
  const targets = useMemo<Square[]>(() => {
    if (!humanTurn || !selection || pending) return []
    if (selection.kind === 'drop') return legalDrops(game, game.turn, selection.id)
    return selectedUnit ? legalMoves(game, selectedUnit) : []
  }, [game, selection, selectedUnit, humanTurn, pending])

  function play(action: Action) {
    setSelection(null)
    setPending(null)
    if (action.kind === 'drop') {
      const { game: next, uid } = applyDrop(game, game.turn, action.id, action.col, action.row)
      setLast({ uid, capture: false, dropped: true })
      setGame(next)
      setBusy(true)
      later(() => setBusy(false), dropSeconds)
      return
    }
    const mover = game.units.find((u) => u.uid === action.uid)!
    const victim = unitAt(game.units, action.col, action.row)
    const t = timing(mover, Math.hypot(action.col - mover.col, action.row - mover.row), !!victim)
    if (victim) {
      const entry: Fallen = { key: `${victim.uid}-${Date.now()}`, unit: victim, dieAt: now() + t.hit }
      setFallen((f) => [...f, entry])
      later(() => setFallen((f) => f.filter((x) => x.key !== entry.key)), t.hit + 1.5)
    }
    setLast({ uid: action.uid, capture: !!victim, dropped: false })
    setGame(applyMove(game, action.uid, action.col, action.row, action.promote))
    setBusy(true)
    later(() => setBusy(false), t.total + 0.15)
  }

  // the computer plays the blue army
  useEffect(() => {
    if (!vsComputer || game.turn !== 'gote' || game.winner || busy) return
    return askComputer(game, 'gote', difficulty, (action, lacking) => {
      // Nightmare could not load what it needs and played as hard: say so on the button, without forgetting the choice.
      if (lacking) setDifficulty('hard')
      if (action) play(action)
    })
  }, [game, busy, vsComputer, difficulty]) // eslint-disable-line react-hooks/exhaustive-deps

  // the nightmare opponent's network starts downloading as soon as that level is on
  useEffect(() => { if (vsComputer) prepareComputer(difficulty) }, [vsComputer, difficulty])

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
  return {
    game, selection, selectedUnit, pending, fallen, last, vsComputer, humanTurn, targets, check,
    /** How well the computer plays. A change takes effect from its next move. */
    difficulty,
    cycleDifficulty: () => { const next = nextDifficulty(difficulty); saveDifficulty(next); setDifficulty(next) },
    /** True while a move is being shown; input is held until it is over. */
    busy,
    pendingUnit: pending ? game.units.find((u) => u.uid === pending.uid)! : null,
    /** The piece the detail panel should describe, if any. */
    info: selectedUnit ? pieceInfo(selectedUnit.id, selectedUnit.promoted) : selection?.kind === 'drop' ? PIECE_BY_ID[selection.id] : null,
    status: game.winner
      ? `${SIDE_NAME[game.winner]} wins: the enemy king has no escape`
      : `${SIDE_NAME[game.turn]} to move${check ? ': king under attack!' : ''}`,
    /** Whether the player may pick this piece up right now. */
    canSelect: (u: Unit) => humanTurn && u.side === game.turn,
    select: (uid: number) => { setPending(null); setSelection({ kind: 'unit', uid }) },
    selectDrop: (id: PieceId) => { setPending(null); setSelection({ kind: 'drop', id }) },
    clear: () => { setPending(null); setSelection(null) },
    cancelPending: () => setPending(null),
    promote: (yes: boolean) => { if (pending) play({ kind: 'move', ...pending, promote: yes }) },
    toggleComputer: () => setVsComputer((v) => !v),
    pickSquare, restart,
  }
}

export type Shogi = ReturnType<typeof useShogi>

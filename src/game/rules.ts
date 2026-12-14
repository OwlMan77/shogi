import { PIECE_BY_ID, pieceInfo } from '../pieces/data'
import type { PieceId, Side } from '../pieces/data'

export const SIZE = 9
/** Depth of each army's camp: entering the enemy's lets a piece promote. */
export const ZONE = 3

export interface Unit {
  uid: number
  id: PieceId
  side: Side
  promoted: boolean
  col: number
  row: number
  /** Captured and waiting to be dropped back onto the field. */
  inHand: boolean
}

export interface Game {
  units: Unit[]
  turn: Side
  winner: Side | null
}

export type Square = [col: number, row: number]

export const other = (s: Side): Side => (s === 'sente' ? 'gote' : 'sente')
/** Sente advances towards higher rows, Gote towards lower ones. */
export const forward = (s: Side) => (s === 'sente' ? 1 : -1)
export const inside = (c: number, r: number) => c >= 0 && c < SIZE && r >= 0 && r < SIZE
/** True when the row lies in the enemy camp for that side. */
export const inPromotionZone = (side: Side, row: number) => (side === 'sente' ? row >= SIZE - ZONE : row < ZONE)

/** How far the piece is from the far edge, counted in rows it could still advance. */
const rowsAhead = (side: Side, row: number) => (side === 'sente' ? SIZE - 1 - row : row)

export function newGame(): Game {
  const back: PieceId[] = ['L', 'N', 'S', 'G', 'K', 'G', 'S', 'N', 'L']
  const units: Unit[] = []
  let uid = 1
  const add = (id: PieceId, side: Side, col: number, row: number) =>
    units.push({ uid: uid++, id, side, promoted: false, col, row, inHand: false })
  // Sente is laid out from its own point of view; Gote is the same army turned around.
  const place = (id: PieceId, col: number, row: number) => {
    add(id, 'sente', col, row)
    add(id, 'gote', SIZE - 1 - col, SIZE - 1 - row)
  }
  back.forEach((id, col) => place(id, col, 0))
  place('R', 1, 1)
  place('B', 7, 1)
  for (let col = 0; col < SIZE; col++) place('P', col, 2)
  return { units, turn: 'sente', winner: null }
}

export const unitAt = (units: Unit[], c: number, r: number) => units.find((u) => !u.inHand && u.col === c && u.row === r)

/** Squares the unit could move to, ignoring whether its own king ends up in check. */
function reach(units: Unit[], u: Unit): Square[] {
  const { moves } = pieceInfo(u.id, u.promoted)
  const f = forward(u.side)
  const out: Square[] = []
  for (const [dx, dz] of [...(moves.step ?? []), ...(moves.jump ?? [])]) {
    const c = u.col + dx * f, r = u.row + dz * f
    if (inside(c, r) && unitAt(units, c, r)?.side !== u.side) out.push([c, r])
  }
  for (const [dx, dz] of moves.slide ?? []) {
    let c = u.col + dx * f, r = u.row + dz * f
    while (inside(c, r)) {
      const hit = unitAt(units, c, r)
      if (hit?.side === u.side) break
      out.push([c, r])
      if (hit) break
      c += dx * f
      r += dz * f
    }
  }
  return out
}

export function inCheck(units: Unit[], side: Side): boolean {
  const king = units.find((u) => !u.inHand && u.id === 'K' && u.side === side)
  if (!king) return true
  return units.some((u) => !u.inHand && u.side !== side && reach(units, u).some(([c, r]) => c === king.col && r === king.row))
}

/** The position after a move, without changing whose turn it is. */
function moved(units: Unit[], uid: number, c: number, r: number, promote: boolean): Unit[] {
  const mover = units.find((u) => u.uid === uid)!
  return units.map((u) => {
    if (u.uid === uid) return { ...u, col: c, row: r, inHand: false, promoted: u.promoted || promote }
    if (!u.inHand && u.col === c && u.row === r) return { ...u, side: mover.side, promoted: false, inHand: true }
    return u
  })
}

/** A piece that could never move again from this row has to promote (or cannot be dropped there). */
function stuck(id: PieceId, side: Side, row: number) {
  const ahead = rowsAhead(side, row)
  return ((id === 'P' || id === 'L') && ahead < 1) || (id === 'N' && ahead < 2)
}

export function canPromote(u: Unit, toRow: number) {
  return !u.promoted && !!PIECE_BY_ID[u.id].pro && (inPromotionZone(u.side, u.row) || inPromotionZone(u.side, toRow))
}
export const mustPromote = (u: Unit, toRow: number) => !u.promoted && stuck(u.id, u.side, toRow)

export function legalMoves(game: Game, u: Unit): Square[] {
  if (u.inHand) return []
  return reach(game.units, u).filter(([c, r]) => !inCheck(moved(game.units, u.uid, c, r, false), u.side))
}

/** Squares where a captured piece of this kind may be dropped. */
export function legalDrops(game: Game, side: Side, id: PieceId, nested = false): Square[] {
  const held = game.units.find((u) => u.inHand && u.side === side && u.id === id)
  if (!held) return []
  const out: Square[] = []
  for (let c = 0; c < SIZE; c++) {
    // Two unpromoted pawns of one army may not share a file.
    if (id === 'P' && game.units.some((u) => !u.inHand && u.side === side && u.id === 'P' && !u.promoted && u.col === c)) continue
    for (let r = 0; r < SIZE; r++) {
      if (unitAt(game.units, c, r) || stuck(id, side, r)) continue
      const after = moved(game.units, held.uid, c, r, false)
      if (inCheck(after, side)) continue
      // A pawn may not be dropped to deliver checkmate.
      if (id === 'P' && !nested && inCheck(after, other(side)) && !hasAnyMove({ units: after, turn: other(side), winner: null }, true)) continue
      out.push([c, r])
    }
  }
  return out
}

export function hand(game: Game, side: Side): { id: PieceId; count: number }[] {
  const order: PieceId[] = ['R', 'B', 'G', 'S', 'N', 'L', 'P']
  return order
    .map((id) => ({ id, count: game.units.filter((u) => u.inHand && u.side === side && u.id === id).length }))
    .filter((h) => h.count > 0)
}

function hasAnyMove(game: Game, nested = false): boolean {
  const side = game.turn
  if (game.units.some((u) => !u.inHand && u.side === side && legalMoves(game, u).length > 0)) return true
  return hand(game, side).some((h) => legalDrops(game, side, h.id, nested).length > 0)
}

/** Finish a turn: the next side to move loses if it has no legal move (there is no stalemate in shogi). */
function endTurn(units: Unit[], mover: Side): Game {
  const next: Game = { units, turn: other(mover), winner: null }
  if (!hasAnyMove(next)) next.winner = mover
  return next
}

export function applyMove(game: Game, uid: number, c: number, r: number, promote: boolean): Game {
  const u = game.units.find((x) => x.uid === uid)!
  return endTurn(moved(game.units, uid, c, r, promote || mustPromote(u, r)), u.side)
}

export function applyDrop(game: Game, side: Side, id: PieceId, c: number, r: number): { game: Game; uid: number } {
  const held = game.units.find((u) => u.inHand && u.side === side && u.id === id)!
  return { game: endTurn(moved(game.units, held.uid, c, r, false), side), uid: held.uid }
}

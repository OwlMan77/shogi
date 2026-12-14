import { describe, expect, it } from 'vitest'
import type { PieceId, Side } from '../pieces/data'
import { applyDrop, applyMove, canPromote, hand, inCheck, legalDrops, legalMoves, mustPromote, newGame, unitAt } from './rules'
import type { Game, Unit } from './rules'

let uid = 100
const u = (id: PieceId, side: Side, col: number, row: number, extra: Partial<Unit> = {}): Unit =>
  ({ uid: uid++, id, side, col, row, promoted: false, inHand: false, ...extra })
const pos = (units: Unit[], turn: Side = 'sente'): Game => ({ units, turn, winner: null })
const has = (sq: [number, number][], c: number, r: number) => sq.some(([x, y]) => x === c && y === r)

describe('opening position', () => {
  const g = newGame()
  it('has 40 pieces, 20 a side', () => {
    expect(g.units).toHaveLength(40)
    expect(g.units.filter((x) => x.side === 'gote')).toHaveLength(20)
  })
  it('mirrors rook and bishop through the centre', () => {
    expect(unitAt(g.units, 1, 1)).toMatchObject({ id: 'R', side: 'sente' })
    expect(unitAt(g.units, 7, 7)).toMatchObject({ id: 'R', side: 'gote' })
    expect(unitAt(g.units, 7, 1)).toMatchObject({ id: 'B', side: 'sente' })
    expect(unitAt(g.units, 1, 7)).toMatchObject({ id: 'B', side: 'gote' })
  })
  it('gives sente 30 opening moves', () => {
    const n = g.units.filter((x) => x.side === 'sente').reduce((s, x) => s + legalMoves(g, x).length, 0)
    expect(n).toBe(30)
  })
  it('pawns step towards the enemy on both sides', () => {
    expect(legalMoves(g, unitAt(g.units, 4, 2)!)).toEqual([[4, 3]])
    expect(legalMoves({ ...g, turn: 'gote' }, unitAt(g.units, 4, 6)!)).toEqual([[4, 5]])
  })
  it('knights are blocked by their own pawns', () => {
    expect(legalMoves(g, unitAt(g.units, 1, 0)!)).toEqual([])
  })
})

describe('captures and drops', () => {
  it('a captured piece changes sides, loses promotion and goes to hand', () => {
    const rook = u('R', 'sente', 4, 4)
    const g = applyMove(pos([u('K', 'sente', 4, 0), u('K', 'gote', 0, 8), rook, u('P', 'gote', 4, 6, { promoted: true })]), rook.uid, 4, 6, false)
    expect(hand(g, 'sente')).toEqual([{ id: 'P', count: 1 }])
    expect(g.units.find((x) => x.id === 'P')).toMatchObject({ side: 'sente', promoted: false, inHand: true })
    expect(g.turn).toBe('gote')
  })
  it('forbids two pawns on a file and drops on the last rank', () => {
    const g = pos([u('K', 'sente', 4, 0), u('K', 'gote', 4, 8), u('P', 'sente', 2, 3), u('P', 'sente', 0, 0, { inHand: true })])
    const d = legalDrops(g, 'sente', 'P')
    expect(has(d, 2, 5)).toBe(false)
    expect(has(d, 3, 8)).toBe(false)
    expect(has(d, 3, 7)).toBe(true)
  })
  it('a promoted pawn does not block a pawn drop on its file', () => {
    const g = pos([u('K', 'sente', 4, 0), u('K', 'gote', 4, 8), u('P', 'sente', 2, 6, { promoted: true }), u('P', 'sente', 0, 0, { inHand: true })])
    expect(has(legalDrops(g, 'sente', 'P'), 2, 4)).toBe(true)
  })
  it('knights cannot be dropped on the last two ranks', () => {
    const g = pos([u('K', 'sente', 4, 0), u('K', 'gote', 4, 8), u('N', 'sente', 0, 0, { inHand: true })])
    const d = legalDrops(g, 'sente', 'N')
    expect(has(d, 0, 7)).toBe(false)
    expect(has(d, 0, 6)).toBe(true)
  })
  it('forbids dropping a pawn for checkmate but allows a gold', () => {
    // gote king in the corner; the square in front of it is guarded by a sente gold
    const units = [
      u('K', 'sente', 4, 0), u('K', 'gote', 0, 8), u('G', 'sente', 0, 6), u('G', 'sente', 2, 7),
      u('P', 'sente', 0, 0, { inHand: true }), u('G', 'sente', 0, 0, { inHand: true }),
    ]
    const g = pos(units)
    expect(has(legalDrops(g, 'sente', 'P'), 0, 7)).toBe(false)
    expect(has(legalDrops(g, 'sente', 'G'), 0, 7)).toBe(true)
    expect(applyDrop(g, 'sente', 'G', 0, 7).game.winner).toBe('sente')
  })
})

describe('check', () => {
  it('a pinned piece may not leave the line', () => {
    const gold = u('G', 'sente', 4, 1)
    const g = pos([u('K', 'sente', 4, 0), gold, u('R', 'gote', 4, 7), u('K', 'gote', 0, 8)])
    expect(legalMoves(g, gold)).toEqual([[4, 2]])
  })
  it('the king may not step into attack', () => {
    const king = u('K', 'sente', 4, 0)
    const g = pos([king, u('R', 'gote', 3, 7), u('K', 'gote', 8, 8)])
    expect(legalMoves(g, king).every(([c]) => c !== 3)).toBe(true)
    expect(inCheck(g.units, 'sente')).toBe(false)
  })
})

describe('promotion', () => {
  it('is offered on entering, moving within or leaving the enemy camp', () => {
    expect(canPromote(u('S', 'sente', 4, 5), 6)).toBe(true)
    expect(canPromote(u('S', 'sente', 4, 6), 5)).toBe(true)
    expect(canPromote(u('S', 'sente', 4, 4), 5)).toBe(false)
    expect(canPromote(u('S', 'gote', 4, 3), 2)).toBe(true)
    expect(canPromote(u('G', 'sente', 4, 5), 6)).toBe(false)
    expect(canPromote(u('K', 'sente', 4, 5), 6)).toBe(false)
    expect(canPromote(u('S', 'sente', 4, 5, { promoted: true }), 6)).toBe(false)
  })
  it('is forced when the piece could never move again', () => {
    expect(mustPromote(u('P', 'sente', 4, 7), 8)).toBe(true)
    expect(mustPromote(u('N', 'sente', 4, 5), 7)).toBe(true)
    expect(mustPromote(u('N', 'gote', 4, 3), 1)).toBe(true)
    expect(mustPromote(u('L', 'sente', 4, 5), 7)).toBe(false)
    const pawn = u('P', 'sente', 4, 7)
    const g = applyMove(pos([u('K', 'sente', 4, 0), u('K', 'gote', 0, 8), pawn]), pawn.uid, 4, 8, false)
    expect(g.units.find((x) => x.uid === pawn.uid)!.promoted).toBe(true)
  })
  it('a promoted rook gains diagonal steps', () => {
    const r = u('R', 'sente', 4, 4, { promoted: true })
    const m = legalMoves(pos([u('K', 'sente', 0, 0), u('K', 'gote', 8, 8), r]), r)
    expect(has(m, 5, 5)).toBe(true)
    expect(has(m, 6, 6)).toBe(false)
    expect(has(m, 4, 8)).toBe(true)
  })
})

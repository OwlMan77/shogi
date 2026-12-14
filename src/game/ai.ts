import type { PieceId, Side } from '../pieces/data'
import { applyDrop, applyMove, canPromote, hand, inCheck, legalDrops, legalMoves, other, unitAt } from './rules'
import type { Game } from './rules'

const VALUE: Record<PieceId, number> = { P: 1, L: 3, N: 3, S: 5, G: 6, B: 8, R: 10, K: 1000 }

export type Action =
  | { kind: 'move'; uid: number; col: number; row: number; promote: boolean }
  | { kind: 'drop'; id: PieceId; col: number; row: number }

/**
 * A deliberately simple opponent: it looks one move ahead, likes captures,
 * promotions and checks, and dislikes leaving a piece where it can be taken.
 */
export function chooseAction(game: Game, side: Side): Action | null {
  const scored: { action: Action; score: number }[] = []
  const enemyReaches = (g: Game, c: number, r: number) =>
    g.units.some((u) => !u.inHand && u.side !== side && legalMoves({ ...g, turn: other(side) }, u).some(([x, y]) => x === c && y === r))

  for (const u of game.units) {
    if (u.inHand || u.side !== side) continue
    for (const [c, r] of legalMoves(game, u)) {
      const promote = canPromote(u, r)
      const victim = unitAt(game.units, c, r)
      const after = applyMove(game, u.uid, c, r, promote)
      let score = Math.random() * 0.5
      if (after.winner === side) score += 10000
      if (victim) score += VALUE[victim.id] * 10 + (victim.promoted ? 5 : 0)
      if (promote) score += 6
      if (inCheck(after.units, other(side))) score += 2
      if (enemyReaches(after, c, r)) score -= VALUE[u.id] * 8
      score += (side === 'sente' ? r : 8 - r) * 0.15 // drift forward
      scored.push({ action: { kind: 'move', uid: u.uid, col: c, row: r, promote }, score })
    }
  }
  for (const h of hand(game, side)) {
    for (const [c, r] of legalDrops(game, side, h.id)) {
      const { game: after } = applyDrop(game, side, h.id, c, r)
      let score = Math.random() * 0.5 - 1
      if (after.winner === side) score += 10000
      if (inCheck(after.units, other(side))) score += 3
      if (enemyReaches(after, c, r)) score -= VALUE[h.id] * 8
      scored.push({ action: { kind: 'drop', id: h.id, col: c, row: r }, score })
    }
  }
  scored.sort((a, b) => b.score - a.score)
  return scored[0]?.action ?? null
}

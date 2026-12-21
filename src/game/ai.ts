import type { PieceId, Side } from '../pieces/data'
import { applyDrop, applyMove, canPromote, hand, inCheck, legalDrops, legalMoves, other, unitAt } from './rules'
import type { Game } from './rules'
import { think } from './search'
import type { Action } from './search'

export type { Action }

/** How well the computer plays. */
export type Difficulty = 'easy' | 'normal' | 'hard'
export const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard']
export const isDifficulty = (v: unknown): v is Difficulty => DIFFICULTIES.includes(v as Difficulty)

/** How long the hard opponent may think about a move, in milliseconds. */
export const THINKING_MS = 700

const VALUE: Record<PieceId, number> = { P: 1, L: 3, N: 3, S: 5, G: 6, B: 8, R: 10, K: 1000 }

/**
 * The computer's move.
 *
 * - easy: looks one move ahead, takes what is valuable and otherwise wanders, never asking
 *   whether its own piece is safe where it lands.
 * - normal: looks one move ahead, likes captures, promotions and checks, and dislikes
 *   leaving a piece where it can be taken.
 * - hard: searches several moves ahead for `thinkingMs` (see search.ts). This one takes
 *   time, so screens ask for it through opponent.ts, which keeps it off the main thread.
 */
export function chooseAction(game: Game, side: Side, difficulty: Difficulty = 'normal', thinkingMs = THINKING_MS): Action | null {
  if (difficulty === 'hard') return think(game, side, thinkingMs).action
  return glance(game, side, difficulty === 'easy')
}

/** One move ahead. `careless` is the easy opponent: far more chance in its choice, and no thought for what can be taken back. */
function glance(game: Game, side: Side, careless: boolean): Action | null {
  const whim = careless ? 40 : 0.5
  const scored: { action: Action; score: number }[] = []
  const enemyReaches = (g: Game, c: number, r: number) =>
    !careless && g.units.some((u) => !u.inHand && u.side !== side && legalMoves({ ...g, turn: other(side) }, u).some(([x, y]) => x === c && y === r))

  for (const u of game.units) {
    if (u.inHand || u.side !== side) continue
    for (const [c, r] of legalMoves(game, u)) {
      const promote = canPromote(u, r)
      const victim = unitAt(game.units, c, r)
      const after = applyMove(game, u.uid, c, r, promote)
      let score = Math.random() * whim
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
      let score = Math.random() * whim - 1
      if (after.winner === side) score += 10000
      if (inCheck(after.units, other(side))) score += 3
      if (enemyReaches(after, c, r)) score -= VALUE[h.id] * 8
      scored.push({ action: { kind: 'drop', id: h.id, col: c, row: r }, score })
    }
  }
  scored.sort((a, b) => b.score - a.score)
  return scored[0]?.action ?? null
}

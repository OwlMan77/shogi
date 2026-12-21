import type { PieceId, Side } from '../pieces/data'
import type { Network } from './network'
import { applyDrop, applyMove, canPromote, hand, inCheck, legalDrops, legalMoves, other, unitAt } from './rules'
import type { Game } from './rules'
import { think } from './search'
import type { Action } from './search'

export type { Action }

/** How well the computer plays. */
export type Difficulty = 'easy' | 'normal' | 'hard' | 'nightmare'
export const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard', 'nightmare']
export const isDifficulty = (v: unknown): v is Difficulty => DIFFICULTIES.includes(v as Difficulty)

/** How long the searching opponents may think about a move, in milliseconds. */
export const THINKING_MS = { hard: 700, nightmare: 1200 }

const VALUE: Record<PieceId, number> = { P: 1, L: 3, N: 3, S: 5, G: 6, B: 8, R: 10, K: 1000 }

/**
 * The computer's move.
 *
 * - easy: looks one move ahead, takes what is valuable and otherwise wanders, never asking
 *   whether its own piece is safe where it lands.
 * - normal: looks one move ahead, likes captures, promotions and checks, and dislikes
 *   leaving a piece where it can be taken.
 * - hard: searches several moves ahead for `thinkingMs`, judging positions by material and
 *   where the pieces stand (search.ts).
 * - nightmare: the same search, given longer, judging positions with the evaluation network
 *   of a strong engine (network.ts), which has to be passed in. Without it, this is hard.
 *   The network sees far more in a position than material does, though it is slower to ask,
 *   so nightmare looks a little less far ahead than hard and still beats it every time.
 *
 * The last two take time, so screens ask for them through opponent.ts, which keeps the
 * thinking off the main thread and fetches the network.
 */
export function chooseAction(game: Game, side: Side, difficulty: Difficulty = 'normal', thinkingMs?: number, network: Network | null = null): Action | null {
  if (difficulty === 'nightmare' && network) return think(game, side, thinkingMs ?? THINKING_MS.nightmare, network).action
  if (difficulty === 'hard' || difficulty === 'nightmare') return think(game, side, thinkingMs ?? THINKING_MS.hard).action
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

import { describe, expect, it } from 'vitest'
import type { PieceId, Side } from '../pieces/data'
import { DIFFICULTIES, chooseAction } from './ai'
import type { Action } from './ai'
import { applyDrop, applyMove, inCheck, legalDrops, legalMoves, newGame } from './rules'
import type { Game, Unit } from './rules'
import { net } from './network.fixture'

let uid = 100
const u = (id: PieceId, side: Side, col: number, row: number, extra: Partial<Unit> = {}): Unit =>
  ({ uid: uid++, id, side, col, row, promoted: false, inHand: false, ...extra })
const pos = (units: Unit[], turn: Side = 'gote'): Game => ({ units, turn, winner: null })

function isLegal(game: Game, a: Action) {
  if (a.kind === 'drop') return legalDrops(game, game.turn, a.id).some(([c, r]) => c === a.col && r === a.row)
  const unit = game.units.find((x) => x.uid === a.uid)!
  return unit.side === game.turn && legalMoves(game, unit).some(([c, r]) => c === a.col && r === a.row)
}
const play = (game: Game, a: Action) =>
  a.kind === 'drop' ? applyDrop(game, game.turn, a.id, a.col, a.row).game : applyMove(game, a.uid, a.col, a.row, a.promote)

describe.each(DIFFICULTIES)('the %s opponent', (difficulty) => {
  it('plays a legal move for either army from the opening', () => {
    const g = newGame()
    expect(isLegal(g, chooseAction(g, 'sente', difficulty, 50, net)!)).toBe(true)
    const reply = { ...g, turn: 'gote' as Side }
    expect(isLegal(reply, chooseAction(reply, 'gote', difficulty, 50, net)!)).toBe(true)
  })

  it('gets out of check', () => {
    // The gote king is attacked down the file by a rook and must step aside or block.
    const g = pos([u('K', 'gote', 4, 8), u('G', 'gote', 0, 8), u('R', 'sente', 4, 3), u('K', 'sente', 4, 0), u('P', 'gote', 0, 0, { inHand: true })])
    expect(inCheck(g.units, 'gote')).toBe(true)
    const a = chooseAction(g, 'gote', difficulty, 50, net)!
    expect(isLegal(g, a)).toBe(true)
    expect(inCheck(play(g, a).units, 'gote')).toBe(false)
  })

  it('delivers checkmate when it is one move away', () => {
    // Sente's king is in the corner; a gold dropped in front of it, backed by the pawn, is mate.
    const g = pos([u('K', 'sente', 0, 0), u('P', 'gote', 0, 2), u('K', 'gote', 8, 8), u('G', 'sente', 0, 0, { side: 'gote', inHand: true })])
    const after = play(g, chooseAction(g, 'gote', difficulty, 50, net)!)
    expect(after.winner).toBe('gote')
  })

  it('has nothing to play once the game is lost', () => {
    const g = pos([u('K', 'gote', 0, 8), u('G', 'sente', 0, 7), u('P', 'sente', 0, 6), u('K', 'sente', 8, 0)])
    expect(chooseAction(g, 'gote', difficulty, 50, net)).toBeNull()
  })
})

describe('the hard opponent', () => {
  it('will not take a pawn with its rook when the pawn is guarded', () => {
    // Normal sees only that the square is attacked; hard has to work out the exchange.
    const g = pos([u('K', 'gote', 4, 8), u('R', 'gote', 1, 7), u('P', 'sente', 1, 3), u('G', 'sente', 1, 2), u('K', 'sente', 4, 0)])
    for (let i = 0; i < 5; i++) {
      const a = chooseAction(g, 'gote', 'hard', 100)!
      expect(a.kind === 'move' && a.col === 1 && a.row === 3).toBe(false)
    }
  })

  it('stops a checkmate that is threatened next move', () => {
    // Sente threatens to drop its gold beside the hemmed-in gote king, backed by the pawn. Gote must see it coming.
    const g = pos([
      u('K', 'gote', 0, 8), u('L', 'gote', 0, 7, { side: 'gote' }), u('N', 'gote', 1, 8),
      u('P', 'sente', 1, 6), u('G', 'sente', 0, 0, { inHand: true }), u('K', 'sente', 8, 0),
      u('R', 'gote', 7, 4),
    ])
    const sente = (x: Game) => ({ ...x, turn: 'sente' as Side })
    // The threat is real: left alone, sente mates.
    const idle = play(g, { kind: 'move', uid: g.units.find((x) => x.id === 'R')!.uid, col: 7, row: 5, promote: false })
    expect(play(idle, chooseAction(sente(idle), 'sente', 'hard', 100)!).winner).toBe('sente')
    // Hard's own choice leaves no mate in one.
    const after = play(g, chooseAction(g, 'gote', 'hard', 200)!)
    const reply = chooseAction(after, 'sente', 'hard', 100)!
    expect(play(after, reply).winner).toBeNull()
  })

  it('finds a checkmate two moves deep', () => {
    // Rook check on the back row forces the king up into a gold drop.
    const g = pos([
      u('K', 'sente', 0, 0), u('P', 'sente', 1, 1, { side: 'sente' }), u('K', 'gote', 8, 8),
      u('R', 'gote', 8, 1), u('S', 'gote', 2, 3), u('G', 'sente', 0, 0, { side: 'gote', inHand: true }),
    ])
    let game = g
    for (let i = 0; i < 2 && !game.winner; i++) {
      game = play(game, chooseAction(game, 'gote', 'hard', 300)!)
      if (game.winner) break
      game = play(game, chooseAction(game, 'sente', 'hard', 100)!)
    }
    expect(game.winner).toBe('gote')
  })
})

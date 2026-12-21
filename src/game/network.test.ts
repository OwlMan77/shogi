import { describe, expect, it } from 'vitest'
import { chooseAction } from './ai'
import type { Action } from './ai'
import { readNetwork } from './network'
import { bytes, net } from './network.fixture'
import { applyDrop, applyMove, newGame } from './rules'
import type { Game } from './rules'
import { drift, judge } from './search'

const play = (g: Game, a: Action) => (a.kind === 'drop' ? applyDrop(g, g.turn, a.id, a.col, a.row).game : applyMove(g, a.uid, a.col, a.row, a.promote))
/** The same position with the armies swapped and the board turned around. */
const turned = (g: Game): Game => ({
  ...g,
  turn: g.turn === 'sente' ? 'gote' : 'sente',
  units: g.units.map((u) => ({ ...u, side: u.side === 'sente' ? 'gote' : 'sente', col: 8 - u.col, row: 8 - u.row })),
})
const without = (g: Game, id: string, side: string): Game => ({ ...g, units: g.units.filter((u) => !(u.id === id && u.side === side)) })

/** A game the careless opponent plays against itself: captures, drops and promotions in plenty. */
function scrappyGame() {
  let g = newGame()
  const actions: Action[] = []
  const positions: Game[] = []
  for (let n = 0; n < 100 && !g.winner; n++) {
    const a = chooseAction(g, g.turn, 'easy')!
    actions.push(a)
    g = play(g, a)
    positions.push(g)
  }
  return { actions, positions }
}

describe('the evaluation network', () => {
  it('refuses a file that is not the network, or is damaged', () => {
    expect(() => readNetwork(new ArrayBuffer(64))).toThrow()
    expect(() => readNetwork(bytes().slice(0, 500_000))).toThrow()
    const spoiled = new Uint8Array(bytes())
    spoiled[4] ^= 1 // the tag in the header
    expect(() => readNetwork(spoiled.buffer)).toThrow(/damaged/)
  })

  it('calls the opening a small edge for whoever moves first', () => {
    const g = newGame()
    const sente = judge(g, net), gote = judge({ ...g, turn: 'gote' }, net)
    expect(sente).toBe(gote)
    expect(sente).toBeGreaterThan(0)
    expect(sente).toBeLessThan(150)
  })

  it('knows what a rook and a bishop are worth', () => {
    const g = newGame()
    expect(judge(without(g, 'R', 'gote'), net)).toBeGreaterThan(400)
    expect(judge(without(g, 'B', 'gote'), net)).toBeGreaterThan(400)
    expect(judge(without(g, 'R', 'sente'), net)).toBeLessThan(-400)
  })

  it('gives a position and the same position seen from the other side the same score', () => {
    const { positions } = scrappyGame()
    expect(positions.some((p) => p.units.some((u) => u.inHand))).toBe(true)
    for (const p of positions) expect(judge(turned(p), net)).toBe(judge(p, net))
  })

  it('kept up to date move by move, agrees with itself worked out afresh', () => {
    const { actions } = scrappyGame()
    expect(drift(newGame(), net, actions)).toBe(0)
  })
})

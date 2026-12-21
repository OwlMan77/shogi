import { chooseAction } from './ai'
import type { Difficulty } from './ai'
import type { Side } from '../pieces/data'
import type { Game } from './rules'

// The computer's thinking, away from the page: see opponent.ts.
self.onmessage = (e: MessageEvent<{ game: Game; side: Side; difficulty: Difficulty }>) => {
  const { game, side, difficulty } = e.data
  self.postMessage(chooseAction(game, side, difficulty))
}

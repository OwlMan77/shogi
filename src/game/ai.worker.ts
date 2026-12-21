import networkUrl from '../assets/engine/suisho-petite.kp.nnue?url'
import type { Side } from '../pieces/data'
import { chooseAction } from './ai'
import type { Action, Difficulty } from './ai'
import { readNetwork } from './network'
import type { Network } from './network'
import type { Game } from './rules'

// The computer's thinking, away from the page: see opponent.ts.

/** What the page sends: a position to move in, or word that the nightmare opponent has been chosen and its network will be wanted. */
export type Request = { game: Game; side: Side; difficulty: Difficulty } | { prepare: true }
/** What comes back. `lacking` means the nightmare opponent could not have its network, and the move is the hard opponent's. */
export interface Reply { action: Action | null; lacking: boolean }

let network: Promise<Network> | null = null

/** The engine's network, fetched the first time it is wanted. It is the one large download, and only nightmare needs it. */
function fetchNetwork() {
  network ??= fetch(networkUrl)
    .then((res) => {
      if (!res.ok) throw new Error(`${res.status} while loading the evaluation network`)
      return res.arrayBuffer()
    })
    .then(readNetwork)
  // A failed download is tried again the next time, not remembered.
  network.catch(() => { network = null })
  return network
}

self.onmessage = async (e: MessageEvent<Request>) => {
  if ('prepare' in e.data) { fetchNetwork().catch(() => {}); return }
  const { game, side, difficulty } = e.data
  let reply: Reply
  if (difficulty !== 'nightmare') reply = { action: chooseAction(game, side, difficulty), lacking: false }
  else {
    try {
      reply = { action: chooseAction(game, side, 'nightmare', undefined, await fetchNetwork()), lacking: false }
    } catch {
      reply = { action: chooseAction(game, side, 'hard'), lacking: true }
    }
  }
  self.postMessage(reply)
}

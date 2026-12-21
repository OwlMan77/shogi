import type { Side } from '../pieces/data'
import { DIFFICULTIES, chooseAction, isDifficulty } from './ai'
import type { Action, Difficulty } from './ai'
import type { Reply, Request } from './ai.worker'
import type { Game } from './rules'

export const DIFFICULTY_NAME: Record<Difficulty, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard', nightmare: 'Nightmare' }
export const nextDifficulty = (d: Difficulty) => DIFFICULTIES[(DIFFICULTIES.indexOf(d) + 1) % DIFFICULTIES.length]

const DIFFICULTY_KEY = 'shogi.difficulty'

/** The level last chosen on this device, or normal. */
export function savedDifficulty(): Difficulty {
  try {
    const saved = localStorage.getItem(DIFFICULTY_KEY)
    if (isDifficulty(saved)) return saved
  } catch { /* storage blocked: start on normal */ }
  return 'normal'
}

export function saveDifficulty(d: Difficulty) {
  try { localStorage.setItem(DIFFICULTY_KEY, d) } catch { /* not remembered, still applied */ }
}

/** The least time the computer takes over a move, in seconds, so its reply never lands on top of yours. */
const PAUSE = 0.45

let worker: Worker | null = null
const startWorker = () => (worker ??= new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' }))
const send = (to: Worker, request: Request) => to.postMessage(request)

/** Gets ready for a level that has just been chosen: the nightmare opponent's network is fetched ahead of its first move. */
export function prepareComputer(difficulty: Difficulty) {
  if (difficulty !== 'nightmare') return
  try { send(startWorker(), { prepare: true }) } catch { /* no worker: askComputer will find out */ }
}

/**
 * Asks the computer for its move and hands it to `done`. Returns a function that calls the
 * request off; `done` is not called after that.
 *
 * The hard and nightmare opponents think for about a second. They do so in a worker, so the
 * battlefield keeps drawing meanwhile. Where a worker cannot be had, hard thinks on the page
 * instead. Nightmare needs the worker and a download: if either fails, the move is the hard
 * opponent's and `done` is told so with `lacking`.
 */
export function askComputer(game: Game, side: Side, difficulty: Difficulty, done: (action: Action | null, lacking: boolean) => void): () => void {
  // The move is handed over once it has been found and the pause is over, whichever comes last.
  let over = false
  let paused = false
  let answer: Reply | undefined
  let thinking: Worker | null = null
  const settle = () => {
    if (over || !paused || !answer) return
    over = true
    done(answer.action, answer.lacking)
  }
  const dropWorker = () => { worker?.terminate(); worker = null; thinking = null }
  const here = (): Reply =>
    difficulty === 'nightmare' ? { action: chooseAction(game, side, 'hard'), lacking: true } : { action: chooseAction(game, side, difficulty), lacking: false }

  if (difficulty === 'hard' || difficulty === 'nightmare') {
    try {
      thinking = startWorker()
      thinking.onmessage = (e: MessageEvent<Reply>) => { answer = e.data; thinking = null; settle() }
      thinking.onerror = () => {
        // The worker would not load or run: think here instead.
        dropWorker()
        if (!over) { answer = here(); settle() }
      }
      send(thinking, { game, side, difficulty })
    } catch {
      dropWorker()
    }
  }

  const timer = window.setTimeout(() => {
    paused = true
    if (!thinking && !answer) answer = here()
    settle()
  }, PAUSE * 1000)

  return () => {
    over = true
    clearTimeout(timer)
    // A worker cannot be interrupted mid-thought, only replaced.
    if (thinking) dropWorker()
  }
}

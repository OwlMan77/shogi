import type { Side } from '../pieces/data'
import { DIFFICULTIES, chooseAction, isDifficulty } from './ai'
import type { Action, Difficulty } from './ai'
import type { Game } from './rules'

export const DIFFICULTY_NAME: Record<Difficulty, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' }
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

/**
 * Asks the computer for its move and hands it to `done`. Returns a function that calls the
 * request off; `done` is not called after that.
 *
 * The hard opponent thinks for most of a second. It does so in a worker, so the battlefield
 * keeps drawing meanwhile. Where a worker cannot be had, it thinks on the page instead.
 */
export function askComputer(game: Game, side: Side, difficulty: Difficulty, done: (action: Action | null) => void): () => void {
  // The move is handed over once it has been found and the pause is over, whichever comes last.
  let over = false
  let paused = false
  let answer: Action | null | undefined
  let thinking: Worker | null = null
  const settle = () => {
    if (over || !paused || answer === undefined) return
    over = true
    done(answer)
  }
  const dropWorker = () => { worker?.terminate(); worker = null; thinking = null }

  if (difficulty === 'hard') {
    try {
      worker ??= new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' })
      thinking = worker
      thinking.onmessage = (e: MessageEvent<Action | null>) => { answer = e.data; thinking = null; settle() }
      thinking.onerror = () => {
        // The worker would not load or run: think here instead.
        dropWorker()
        if (!over) { answer = chooseAction(game, side, difficulty); settle() }
      }
      thinking.postMessage({ game, side, difficulty })
    } catch {
      dropWorker()
    }
  }

  const timer = window.setTimeout(() => {
    paused = true
    if (!thinking && answer === undefined) answer = chooseAction(game, side, difficulty)
    settle()
  }, PAUSE * 1000)

  return () => {
    over = true
    clearTimeout(timer)
    // A worker cannot be interrupted mid-thought, only replaced.
    if (thinking) dropWorker()
  }
}

import { PIECE_BY_ID, pieceInfo } from '../pieces/data'
import type { PieceId, Side } from '../pieces/data'
import { HALF, boardFeature, fill, handFeature, score as verdict, shift } from './network'
import type { Network } from './network'
import { applyDrop, applyMove, canPromote, hand, legalDrops, legalMoves, mustPromote } from './rules'
import type { Game } from './rules'

export type Action =
  | { kind: 'move'; uid: number; col: number; row: number; promote: boolean }
  | { kind: 'drop'; id: PieceId; col: number; row: number }

/**
 * The strong opponent: it looks several moves ahead for as long as it is given.
 *
 * The rules in rules.ts are written to be read, and are too slow to visit tens of thousands
 * of positions a second, so the search keeps its own compact board. rules.ts still decides
 * which moves may be played: only the moves it calls legal are considered for the move
 * actually made. Deeper in the tree the search lets a king walk into check and punishes it
 * by capturing the king, which comes to the same thing.
 */

const KINDS: PieceId[] = ['P', 'L', 'N', 'S', 'G', 'B', 'R', 'K']
const KIND = Object.fromEntries(KINDS.map((id, i) => [id, i])) as Record<PieceId, number>
const P = 0, L = 1, N = 2, G = 4, B = 5, R = 6, K = 7
const PROMOTED = 8

// In hundredths of a pawn. A piece in hand is worth a little more than the same piece on the
// board, because it can appear anywhere. Indexed by kind, plus PROMOTED for a promoted piece.
const ON_BOARD = [100, 300, 350, 500, 600, 850, 1000, 0, 520, 520, 530, 550, 0, 1050, 1250, 0]
const IN_HAND = [115, 330, 380, 540, 640, 900, 1050]
/** What a piece adds by standing this many squares from the enemy king. */
const NEAR_ENEMY_KING = [0, 36, 26, 16, 9, 4, 2, 0, 0]
/** What a general adds by standing next to its own king. */
const GUARD = 22

const MATE = 1_000_000
const INFINITE = 10_000_000
/** How many captures in a row are followed past the end of the search before the position is judged as it stands. */
const QUIET_PLIES = 6
const MAX_DEPTH = 8
const STACK = MAX_DEPTH + QUIET_PLIES + 4
/** Moves within this much of the best one, in hundredths of a pawn, may be chosen instead, so that games differ. */
const VARIETY = 12

// A square is row * 9 + col. Each holds 0, or kind + 1 (+ PROMOTED): positive for sente, negative for gote.
const board = new Int8Array(81)
// Pieces in hand: [side * 7 + kind], sente first.
const inHand = new Int8Array(14)

/** [side][piece] -> flat list of (dcol, drow) the piece steps or jumps to, and the directions it slides in. */
const STEPS: Int8Array[][] = [[], []]
const SLIDES: Int8Array[][] = [[], []]
for (const si of [0, 1]) {
  const f = si === 0 ? 1 : -1
  for (let piece = 0; piece < 16; piece++) {
    const type = PIECE_BY_ID[KINDS[piece & 7]]
    const promoted = piece >= PROMOTED
    const moves = promoted && !type.pro ? {} : pieceInfo(type.id, promoted).moves
    STEPS[si][piece] = Int8Array.from([...(moves.step ?? []), ...(moves.jump ?? [])].flatMap(([dx, dz]) => [dx * f, dz * f]))
    SLIDES[si][piece] = Int8Array.from((moves.slide ?? []).flatMap(([dx, dz]) => [dx * f, dz * f]))
  }
}

const inZone = (side: number, row: number) => (side === 1 ? row >= 6 : row < 3)
/** A piece that could never move again from this row. */
function stuck(kind: number, side: number, row: number) {
  const ahead = side === 1 ? 8 - row : row
  return ((kind === P || kind === L) && ahead < 1) || (kind === N && ahead < 2)
}

// A move is one number: from | to << 7 | promote << 14. A drop has from = 81 + kind.
const DROP = 81
const moveFrom = (m: number) => m & 127
const moveTo = (m: number) => (m >> 7) & 127

function pushMove(out: number[], from: number, to: number, piece: number, side: number, fromRow: number, toRow: number) {
  const kind = piece & 7
  if (piece < PROMOTED && kind !== G && kind !== K && (inZone(side, fromRow) || inZone(side, toRow))) {
    out.push(from | (to << 7) | (1 << 14))
    // Declining promotion is only ever worth it for a silver, a knight or a lance.
    if (kind === P || kind === B || kind === R || stuck(kind, side, toRow)) return
  }
  out.push(from | (to << 7))
}

/**
 * Fills `out` with every move `side` could make, without asking whether its own king is left
 * in check. Returns true, with `out` unfinished, if one of them captures the enemy king.
 */
function generate(side: number, out: number[], capturesOnly: boolean): boolean {
  const si = side === 1 ? 0 : 1
  for (let from = 0; from < 81; from++) {
    const v = board[from] * side
    if (v <= 0) continue
    const piece = v - 1
    const col = from % 9, row = (from - col) / 9
    const steps = STEPS[si][piece]
    for (let i = 0; i < steps.length; i += 2) {
      const c = col + steps[i], r = row + steps[i + 1]
      if (c < 0 || c > 8 || r < 0 || r > 8) continue
      const hit = board[r * 9 + c] * side
      if (hit > 0) continue
      if (hit < 0) { if (((-hit - 1) & 7) === K) return true } else if (capturesOnly) continue
      pushMove(out, from, r * 9 + c, piece, side, row, r)
    }
    const slides = SLIDES[si][piece]
    for (let i = 0; i < slides.length; i += 2) {
      let c = col + slides[i], r = row + slides[i + 1]
      while (c >= 0 && c <= 8 && r >= 0 && r <= 8) {
        const hit = board[r * 9 + c] * side
        if (hit > 0) break
        if (hit < 0) {
          if (((-hit - 1) & 7) === K) return true
          pushMove(out, from, r * 9 + c, piece, side, row, r)
          break
        }
        if (!capturesOnly) pushMove(out, from, r * 9 + c, piece, side, row, r)
        c += slides[i]
        r += slides[i + 1]
      }
    }
  }
  if (capturesOnly) return false
  for (let kind = 0; kind < 7; kind++) {
    if (!inHand[si * 7 + kind]) continue
    for (let c = 0; c < 9; c++) {
      if (kind === P) {
        // Two unpromoted pawns of one army may not share a file.
        let doubled = false
        for (let r = 0; r < 9; r++) if (board[r * 9 + c] === side) { doubled = true; break }
        if (doubled) continue
      }
      for (let r = 0; r < 9; r++) {
        if (board[r * 9 + c] === 0 && !stuck(kind, side, r)) out.push((DROP + kind) | ((r * 9 + c) << 7))
      }
    }
  }
  return false
}

// The nightmare opponent judges positions with a strong engine's network (network.ts) instead
// of evaluate() below. Its accumulators are kept one pair for each move deep, so taking a
// move back is only a step down the pile.
let net: Network | null = null
const pile = new Int16Array((STACK + 2) * HALF * 2)
/** How many moves deep the board is from the position the search was given. */
let top = 0

/** Tells the network what the move is about to change. Called before the board is touched. */
function follow(network: Network, m: number, side: number) {
  const si = side === 1 ? 0 : 1
  const from = moveFrom(m), to = moveTo(m)
  const here = (top + 1) * HALF * 2
  pile.copyWithin(here, top * HALF * 2, here)
  top++
  for (let view = 0; view < 2; view++) {
    const at = here + view * HALF
    if (from >= DROP) {
      const kind = from - DROP
      shift(network, pile, at, handFeature(view, si, kind, inHand[si * 7 + kind] - 1), -1)
      shift(network, pile, at, boardFeature(view, side * (kind + 1), to), 1)
      continue
    }
    const v = board[from], captured = board[to]
    shift(network, pile, at, boardFeature(view, v, from), -1)
    shift(network, pile, at, boardFeature(view, m >> 14 ? v + side * PROMOTED : v, to), 1)
    if (captured) {
      const kind = (Math.abs(captured) - 1) & 7
      shift(network, pile, at, boardFeature(view, captured, to), -1)
      shift(network, pile, at, handFeature(view, si, kind, inHand[si * 7 + kind]), 1)
    }
  }
}

/** Plays the move and returns what stood on the square it landed on. */
function make(m: number, side: number): number {
  const si = side === 1 ? 0 : 1
  const from = moveFrom(m), to = moveTo(m)
  const captured = board[to]
  if (net) follow(net, m, side)
  if (from >= DROP) {
    inHand[si * 7 + from - DROP]--
    board[to] = side * (from - DROP + 1)
    return 0
  }
  board[to] = m >> 14 ? board[from] + side * PROMOTED : board[from]
  board[from] = 0
  if (captured) inHand[si * 7 + ((Math.abs(captured) - 1) & 7)]++
  return captured
}

function unmake(m: number, side: number, captured: number) {
  const si = side === 1 ? 0 : 1
  if (net) top--
  const from = moveFrom(m), to = moveTo(m)
  if (from >= DROP) {
    inHand[si * 7 + from - DROP]++
    board[to] = 0
    return
  }
  board[from] = m >> 14 ? board[to] - side * PROMOTED : board[to]
  board[to] = captured
  if (captured) inHand[si * 7 + ((Math.abs(captured) - 1) & 7)]--
}

/** How good the position is for `side`: what the network says if there is one, otherwise material, pieces closing on the enemy king, generals guarding their own. */
function evaluate(side: number): number {
  if (net) return verdict(net, pile, top * HALF * 2, side === 1 ? 0 : 1)
  const kingAt = [-1, -1]
  for (let sq = 0; sq < 81; sq++) {
    const v = board[sq]
    if (v !== 0 && ((Math.abs(v) - 1) & 7) === K) kingAt[v > 0 ? 0 : 1] = sq
  }
  let score = 0 // for sente
  for (let sq = 0; sq < 81; sq++) {
    const v = board[sq]
    if (v === 0) continue
    const s = v > 0 ? 1 : -1, si = v > 0 ? 0 : 1
    const piece = v * s - 1, kind = piece & 7
    if (kind === K) continue
    let worth = ON_BOARD[piece]
    const col = sq % 9, row = (sq - col) / 9
    const enemy = kingAt[1 - si], own = kingAt[si]
    if (enemy >= 0) {
      const near = NEAR_ENEMY_KING[Math.max(Math.abs(col - (enemy % 9)), Math.abs(row - Math.floor(enemy / 9)))]
      worth += kind === P && piece < PROMOTED ? near >> 1 : near
    }
    const general = kind === G || (piece >= PROMOTED ? kind < G : kind === 3)
    if (general && own >= 0 && Math.abs(col - (own % 9)) <= 1 && Math.abs(row - Math.floor(own / 9)) <= 1) worth += GUARD
    score += s * worth
  }
  for (let kind = 0; kind < 7; kind++) score += (inHand[kind] - inHand[7 + kind]) * IN_HAND[kind]
  return side * score
}

// --- the search ---

const moveStack: number[][] = Array.from({ length: STACK }, () => [])
const orderStack: number[][] = Array.from({ length: STACK }, () => [])
const scratch: number[] = []
/** Quiet moves that have refuted a line before are tried early: [side][from * 128 + to]. */
const history = [new Int32Array(128 * 88), new Int32Array(128 * 88)]
const killers = new Int32Array(STACK * 2)
const OUT_OF_TIME = Symbol('out of time')
let deadline = Infinity
let visited = 0

function tick() {
  if ((++visited & 1023) === 0 && performance.now() > deadline) throw OUT_OF_TIME
}

/** Gives each move a number saying how soon to try it: captures of big pieces by small ones first. */
function rank(moves: number[], order: number[], side: number, ply: number) {
  const si = side === 1 ? 0 : 1
  order.length = moves.length
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i]
    const from = moveFrom(m), victim = board[moveTo(m)]
    let n = 0
    if (victim !== 0) n = 1_000_000 + ON_BOARD[Math.abs(victim) - 1] * 16 - (from < DROP ? ON_BOARD[Math.abs(board[from]) - 1] : 0)
    else if (m === killers[ply * 2] || m === killers[ply * 2 + 1]) n = 500_000
    else n = history[si][(m & 16383)]
    if (m >> 14) n += 600_000
    order[i] = n
  }
}

/** Moves the best remaining move to position `i` and returns it. */
function pick(moves: number[], order: number[], i: number): number {
  let best = i
  for (let j = i + 1; j < moves.length; j++) if (order[j] > order[best]) best = j
  const m = moves[best], n = order[best]
  moves[best] = moves[i]; order[best] = order[i]
  moves[i] = m; order[i] = n
  return m
}

/** Follows captures until the position is quiet, so a piece is never counted as won while it can be taken back. */
function quiesce(alpha: number, beta: number, ply: number, side: number, q: number): number {
  tick()
  const moves = moveStack[ply], order = orderStack[ply]
  moves.length = 0
  // Straight after the search proper, a side in check must be given every way out of it.
  let checked = false
  if (q === 0) { scratch.length = 0; checked = generate(-side, scratch, true) }
  if (generate(side, moves, !checked)) return MATE - ply
  let best = -INFINITE
  if (!checked) {
    best = evaluate(side)
    if (best >= beta || q >= QUIET_PLIES || ply >= STACK - 1) return best
    if (best > alpha) alpha = best
  } else if (moves.length === 0 || ply >= STACK - 1) return -(MATE - ply)
  rank(moves, order, side, ply)
  for (let i = 0; i < moves.length; i++) {
    const m = pick(moves, order, i)
    const captured = make(m, side)
    const score = -quiesce(-beta, -alpha, ply + 1, -side, q + 1)
    unmake(m, side, captured)
    if (score > best) {
      best = score
      if (score > alpha) alpha = score
      if (alpha >= beta) break
    }
  }
  return best
}

function search(depth: number, alpha: number, beta: number, ply: number, side: number): number {
  if (depth <= 0) return quiesce(alpha, beta, ply, side, 0)
  tick()
  const moves = moveStack[ply], order = orderStack[ply]
  moves.length = 0
  if (generate(side, moves, false)) return MATE - ply
  if (moves.length === 0) return -(MATE - ply)
  rank(moves, order, side, ply)
  let best = -INFINITE
  for (let i = 0; i < moves.length; i++) {
    const m = pick(moves, order, i)
    const captured = make(m, side)
    const score = -search(depth - 1, -beta, -alpha, ply + 1, -side)
    unmake(m, side, captured)
    if (score > best) {
      best = score
      if (score > alpha) alpha = score
      if (alpha >= beta) {
        if (captured === 0) {
          if (killers[ply * 2] !== m) { killers[ply * 2 + 1] = killers[ply * 2]; killers[ply * 2] = m }
          history[side === 1 ? 0 : 1][m & 16383] += depth * depth
        }
        break
      }
    }
  }
  return best
}

/** Every action the rules allow `side`, with the promotions worth considering. */
function legalActions(game: Game, side: Side): Action[] {
  const actions: Action[] = []
  for (const u of game.units) {
    if (u.inHand || u.side !== side) continue
    for (const [col, row] of legalMoves(game, u)) {
      const may = canPromote(u, row)
      if (may) actions.push({ kind: 'move', uid: u.uid, col, row, promote: true })
      const declineIsSensible = u.id === 'S' || u.id === 'N' || u.id === 'L'
      if (!may || (declineIsSensible && !mustPromote(u, row))) actions.push({ kind: 'move', uid: u.uid, col, row, promote: false })
    }
  }
  for (const h of hand(game, side)) {
    for (const [col, row] of legalDrops(game, side, h.id)) actions.push({ kind: 'drop', id: h.id, col, row })
  }
  return actions
}

/** The action as the search writes moves. */
function encode(game: Game, a: Action): number {
  const to = a.row * 9 + a.col
  if (a.kind === 'drop') return (DROP + KIND[a.id]) | (to << 7)
  const u = game.units.find((x) => x.uid === a.uid)!
  return (u.row * 9 + u.col) | (to << 7) | (a.promote ? 1 << 14 : 0)
}

function setUp(game: Game, network: Network | null) {
  board.fill(0)
  inHand.fill(0)
  for (const u of game.units) {
    const s = u.side === 'sente' ? 1 : -1
    if (u.inHand) inHand[(s === 1 ? 0 : 7) + KIND[u.id]]++
    else board[u.row * 9 + u.col] = s * (KIND[u.id] + (u.promoted ? PROMOTED : 0) + 1)
  }
  history[0].fill(0)
  history[1].fill(0)
  killers.fill(0)
  visited = 0
  net = network
  top = 0
  if (net) fill(net, pile, 0, board, inHand)
}

/** What the network makes of a position, for the side to move. For tests. */
export function judge(game: Game, network: Network): number {
  setUp(game, network)
  return evaluate(game.turn === 'sente' ? 1 : -1)
}

/**
 * Plays the actions on the search's own board, then says how far the accumulators kept up
 * along the way have strayed from ones built afresh: 0 if they agree. For tests.
 */
export function drift(game: Game, network: Network, actions: Action[]): number {
  setUp(game, network)
  for (const a of actions) {
    make(encode(game, a), game.turn === 'sente' ? 1 : -1)
    // A game is longer than the search is ever deep: keep only the latest pair, at the bottom.
    pile.copyWithin(0, top * HALF * 2, (top + 1) * HALF * 2)
    top = 0
    game = a.kind === 'drop' ? applyDrop(game, game.turn, a.id, a.col, a.row).game : applyMove(game, a.uid, a.col, a.row, a.promote)
  }
  const fresh = new Int16Array(HALF * 2)
  fill(network, fresh, 0, board, inHand)
  let worst = 0
  for (let i = 0; i < HALF * 2; i++) worst = Math.max(worst, Math.abs(fresh[i] - pile[i]))
  return worst
}

export interface Thought { action: Action | null; depth: number; positions: number }

/**
 * The best action found for `side` in `ms` milliseconds, looking one move deeper at a time
 * until the time runs out. A slower device simply sees less far ahead. Given the engine's
 * `network`, positions are judged by it; without, by material and where the pieces stand.
 */
export function think(game: Game, side: Side, ms: number, network: Network | null = null): Thought {
  const actions = legalActions(game, side)
  if (actions.length < 2) return { action: actions[0] ?? null, depth: 0, positions: 0 }
  // Shuffled, with a small private bonus each, so that equal moves are not always chosen the same way.
  for (let i = actions.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[actions[i], actions[j]] = [actions[j], actions[i]]
  }
  const bonus = actions.map(() => Math.floor(Math.random() * VARIETY))
  setUp(game, network)
  const s = side === 'sente' ? 1 : -1
  const moves = actions.map((a) => encode(game, a))
  // Captures first for the first pass; afterwards the best move of each pass leads the next.
  const first: number[] = []
  rank(moves, first, s, 0)
  const turn = moves.map((_, i) => i).sort((a, b) => first[b] - first[a])

  let best = turn[0], depth = 0
  const start = performance.now()
  try {
    for (let d = 1; d <= MAX_DEPTH; d++) {
      // The first pass always finishes: it is the least the opponent should see.
      deadline = d === 1 ? Infinity : start + ms
      let alpha = -INFINITE, leader = -1
      for (const i of turn) {
        const captured = make(moves[i], s)
        const score = -search(d - 1, -INFINITE, -(alpha - bonus[i]), 1, -s) + bonus[i]
        unmake(moves[i], s, captured)
        if (score > alpha) {
          alpha = score
          leader = i
          best = i // safe even if time runs out mid-pass: the previous leader was tried first
        }
      }
      depth = d
      turn.splice(turn.indexOf(leader), 1)
      turn.unshift(leader)
      // A forced win or loss will not change by looking further.
      if (Math.abs(alpha) > MATE - 1000 || performance.now() - start > ms * 0.6) break
    }
  } catch (e) {
    if (e !== OUT_OF_TIME) throw e
  }
  deadline = Infinity
  return { action: actions[best], depth, positions: visited }
}

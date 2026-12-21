/**
 * The judgement of a strong shogi engine, without the engine.
 *
 * The file in src/assets/engine is the evaluation network of YaneuraOu's K-P build
 * (scripts/extract-engine-eval.mjs says where it comes from). This module reads it and
 * computes what the engine would: a number saying how good a position is for the side to
 * move, in hundredths of a pawn. The nightmare opponent puts it in place of the simple
 * count of material that the hard opponent uses; the search around it is ours (search.ts).
 *
 * The network sees a position as a list of features, one for each piece: "my silver on this
 * square", "the enemy's third pawn in hand". Each feature has a column of 256 numbers. The
 * columns of every feature present are added up, once from each army's point of view, into
 * two "accumulators". Those go through three small layers to give the score. Moving a piece
 * only swaps a column or two, so the accumulators are kept up to date as the search goes.
 */

const VERSION = 0x7af32f16
const ARCHITECTURE = 'Features=K+P[1710->256x2],Network=AffineTransform[1<-32](ClippedReLU[32](AffineTransform[32<-32](ClippedReLU[32](AffineTransform[32<-512](InputSlice[512(0:512)])))))'
/** Numbers in a feature's column, and so in one army's accumulator. */
export const HALF = 256
const FEATURES = 1710
const HIDDEN = 32
/** The layers work in whole numbers: their sums are divided by 64 on the way out, and the last by 16. */
const SHIFT = 6
const SCALE = 16

export interface Network {
  /** [HALF] */
  bias: Int16Array
  /** [feature * HALF + i] */
  columns: Int16Array
  /** First layer, turned on its side so that an input's weights sit together: [input * HIDDEN + output]. */
  w1: Int8Array
  b1: Int32Array
  /** [output * HIDDEN + input] */
  w2: Int8Array
  b2: Int32Array
  w3: Int8Array
  b3: number
}

/** Reads the network from the bytes of its file. Throws if they are not the network this code was written for. */
export function readNetwork(buffer: ArrayBuffer): Network {
  const view = new DataView(buffer)
  const length = view.byteLength >= 12 ? view.getUint32(8, true) : 0
  const name = new TextDecoder().decode(new Uint8Array(buffer, 12, Math.min(length, Math.max(0, view.byteLength - 12))))
  if (view.byteLength < 12 || view.getUint32(0, true) !== VERSION || name !== ARCHITECTURE) throw new Error('not the K+P evaluation network')
  let p = 12 + length
  const int16s = (n: number) => { const out = new Int16Array(n); for (let i = 0; i < n; i++, p += 2) out[i] = view.getInt16(p, true); return out }
  const int32s = (n: number) => { const out = new Int32Array(n); for (let i = 0; i < n; i++, p += 4) out[i] = view.getInt32(p, true); return out }
  const int8s = (n: number) => { const out = new Int8Array(buffer.slice(p, p + n)); p += n; return out }

  const transformerTag = view.getUint32(p, true)
  p += 4
  const bias = int16s(HALF)
  const columns = int16s(FEATURES * HALF)
  const layersTag = view.getUint32(p, true)
  p += 4
  // The header's tag is the two parts' tags combined: a file that was cut short or put together wrongly fails here.
  if (((transformerTag ^ layersTag) >>> 0) !== view.getUint32(4, true)) throw new Error('the evaluation network is damaged')
  const b1 = int32s(HIDDEN)
  const rows = int8s(HIDDEN * HALF * 2)
  const w1 = new Int8Array(rows.length)
  for (let o = 0; o < HIDDEN; o++) for (let i = 0; i < HALF * 2; i++) w1[i * HIDDEN + o] = rows[o * HALF * 2 + i]
  const b2 = int32s(HIDDEN)
  const w2 = int8s(HIDDEN * HIDDEN)
  const b3 = int32s(1)[0]
  const w3 = int8s(HIDDEN)
  if (p !== view.byteLength) throw new Error('the evaluation network is the wrong length')
  return { bias, columns, w1, b1, w2, b2, w3, b3 }
}

// --- features ---
// The numbering is the engine's ("BonaPiece"). A square is file * 9 + rank, counted from the
// top right corner as sente sees the board; gote sees the same board turned around.

/** Where the squares of each kind of piece start, for the army looking. The enemy's are 81 further on. Promoted small pieces count as golds. */
const ON_BOARD = [90, 252, 414, 576, 738, 900, 1224, 0, 738, 738, 738, 738, 0, 1062, 1386, 0]
const OWN_KING = 1548, ENEMY_KING = 1629
/** Where each kind of piece in hand starts: the first pawn held, the second, and so on. */
const OWN_HAND = [1, 39, 49, 59, 69, 79, 85]
const ENEMY_HAND = [20, 44, 54, 64, 74, 82, 88]
/** A piece that is neither on the board nor in a hand, which only happens in made-up positions. */
const ABSENT = 0
/** Pieces in a full set, kings aside. */
const SET = 38

/**
 * The feature for a piece on the board, as army `view` (0 sente, 1 gote) sees it.
 * `value` and `square` are as search.ts keeps them: kind + 1 (+ 8 if promoted), negative for gote, at row * 9 + col.
 */
export function boardFeature(view: number, value: number, square: number): number {
  const own = value > 0 === (view === 0)
  const piece = Math.abs(value) - 1
  const col = square % 9, row = (square - col) / 9
  const sq = col * 9 + (8 - row)
  const seen = view === 0 ? sq : 80 - sq
  if ((piece & 7) === 7) return (own ? OWN_KING : ENEMY_KING) + seen
  return ON_BOARD[piece] + (own ? 0 : 81) + seen
}

/** The feature for the `nth` piece (from 0) of a kind held in hand by army `holder`, as army `view` sees it. */
export const handFeature = (view: number, holder: number, kind: number, nth: number) =>
  (view === holder ? OWN_HAND : ENEMY_HAND)[kind] + nth

/** Adds (sign 1) or takes away (sign -1) a feature's column in the accumulator starting at `at`. */
export function shift(net: Network, acc: Int16Array, at: number, feature: number, sign: number) {
  const columns = net.columns, from = feature * HALF
  if (sign > 0) for (let i = 0; i < HALF; i++) acc[at + i] += columns[from + i]
  else for (let i = 0; i < HALF; i++) acc[at + i] -= columns[from + i]
}

/** Builds both accumulators from nothing: sente's at `at`, gote's HALF further on. */
export function fill(net: Network, acc: Int16Array, at: number, board: Int8Array, inHand: Int8Array) {
  for (let view = 0; view < 2; view++) {
    const base = at + view * HALF
    acc.set(net.bias, base)
    let pieces = 0
    for (let sq = 0; sq < 81; sq++) {
      const v = board[sq]
      if (v === 0) continue
      if (((Math.abs(v) - 1) & 7) !== 7) pieces++
      shift(net, acc, base, boardFeature(view, v, sq), 1)
    }
    for (let holder = 0; holder < 2; holder++) {
      for (let kind = 0; kind < 7; kind++) {
        for (let n = 0; n < inHand[holder * 7 + kind]; n++, pieces++) shift(net, acc, base, handFeature(view, holder, kind, n), 1)
      }
    }
    for (; pieces < SET; pieces++) shift(net, acc, base, ABSENT, 1)
  }
}

const input = new Uint8Array(HALF * 2)
const sum1 = new Int32Array(HIDDEN)
const out1 = new Int32Array(HIDDEN)

/** The score for the army to move (0 sente, 1 gote), from the accumulators at `at`. Hundredths of a pawn, near enough. */
export function score(net: Network, acc: Int16Array, at: number, toMove: number): number {
  // The mover's accumulator first, then the other's, each number held between 0 and 127.
  for (let half = 0; half < 2; half++) {
    const from = at + (half === 0 ? toMove : 1 - toMove) * HALF, to = half * HALF
    for (let i = 0; i < HALF; i++) {
      const v = acc[from + i]
      input[to + i] = v < 0 ? 0 : v > 127 ? 127 : v
    }
  }
  const { w1, b1, w2, b2, w3 } = net
  sum1.set(b1)
  for (let i = 0; i < HALF * 2; i++) {
    const x = input[i]
    if (x === 0) continue // about half of them are, which is what turning the weights on their side is for
    const w = i * HIDDEN
    for (let o = 0; o < HIDDEN; o++) sum1[o] += w1[w + o] * x
  }
  for (let o = 0; o < HIDDEN; o++) {
    const v = sum1[o] >> SHIFT
    out1[o] = v < 0 ? 0 : v > 127 ? 127 : v
  }
  let result = net.b3
  for (let o = 0; o < HIDDEN; o++) {
    let sum = b2[o]
    const w = o * HIDDEN
    for (let i = 0; i < HIDDEN; i++) sum += w2[w + i] * out1[i]
    const v = sum >> SHIFT
    result += w3[o] * (v < 0 ? 0 : v > 127 ? 127 : v)
  }
  return Math.trunc(result / SCALE)
}

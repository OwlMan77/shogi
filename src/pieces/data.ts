export type Side = 'sente' | 'gote'
export type PieceId = 'K' | 'R' | 'B' | 'G' | 'S' | 'N' | 'L' | 'P'
/** [dx, dz] with +z = forward for the piece's owner. */
export type Dir = [number, number]

export interface Moves {
  step?: Dir[]
  slide?: Dir[]
  jump?: Dir[]
}

export interface PieceInfo {
  name: string
  romaji: string
  kanji: string
  /** What the model depicts, the literal reading of the name. */
  figure: string
  moves: Moves
  rule: string
}

export interface PieceType extends PieceInfo {
  id: PieceId
  pro?: PieceInfo
}

const N: Dir = [0, 1], S: Dir = [0, -1], E: Dir = [1, 0], W: Dir = [-1, 0]
const NE: Dir = [1, 1], NW: Dir = [-1, 1], SE: Dir = [1, -1], SW: Dir = [-1, -1]

const GOLD_MOVES: Moves = { step: [N, NE, NW, E, W, S] }
const GOLD_RULE = 'Now moves like a gold general: one step forward, sideways, back, or diagonally forward.'

export const PIECES: PieceType[] = [
  {
    id: 'K', name: 'King', romaji: 'Ōshō', kanji: '王', figure: 'Warlord in full armour with a war fan',
    moves: { step: [N, S, E, W, NE, NW, SE, SW] },
    rule: 'Steps one square in any direction. Trap the enemy king to win.',
  },
  {
    id: 'R', name: 'Rook', romaji: 'Hisha', kanji: '飛', figure: 'Flying chariot',
    moves: { slide: [N, S, E, W] },
    rule: 'Slides any distance forward, back, left or right.',
    pro: {
      name: 'Dragon King', romaji: 'Ryūō', kanji: '竜', figure: 'Crowned dragon',
      moves: { slide: [N, S, E, W], step: [NE, NW, SE, SW] },
      rule: 'Keeps the rook slide and gains one step on every diagonal.',
    },
  },
  {
    id: 'B', name: 'Bishop', romaji: 'Kakugyō', kanji: '角', figure: 'Warrior monk with a ringed staff',
    moves: { slide: [NE, NW, SE, SW] },
    rule: 'Slides any distance along the diagonals.',
    pro: {
      name: 'Dragon Horse', romaji: 'Ryūma', kanji: '馬', figure: 'Horned dragon horse',
      moves: { slide: [NE, NW, SE, SW], step: [N, S, E, W] },
      rule: 'Keeps the bishop slide and gains one step forward, back, left and right.',
    },
  },
  {
    id: 'G', name: 'Gold General', romaji: 'Kinshō', kanji: '金', figure: 'Samurai general in gold armour',
    moves: GOLD_MOVES,
    rule: 'One step forward, sideways, back, or diagonally forward. Never diagonally back.',
  },
  {
    id: 'S', name: 'Silver General', romaji: 'Ginshō', kanji: '銀', figure: 'Samurai general in silver armour with a naginata',
    moves: { step: [N, NE, NW, SE, SW] },
    rule: 'One step forward or along any diagonal. Never sideways or straight back.',
    pro: { name: 'Promoted Silver', romaji: 'Narigin', kanji: '全', figure: 'Silver general, armour turned gold', moves: GOLD_MOVES, rule: GOLD_RULE },
  },
  {
    id: 'N', name: 'Knight', romaji: 'Keima', kanji: '桂', figure: 'War horse wearing a laurel wreath',
    moves: { jump: [[1, 2], [-1, 2]] },
    rule: 'Jumps two squares forward and one to the side, leaping over anything in between.',
    pro: { name: 'Promoted Knight', romaji: 'Narikei', kanji: '圭', figure: 'War horse in gold barding', moves: GOLD_MOVES, rule: GOLD_RULE },
  },
  {
    id: 'L', name: 'Lance', romaji: 'Kyōsha', kanji: '香', figure: 'Spearman with a long yari',
    moves: { slide: [N] },
    rule: 'Slides any distance straight forward. It can never retreat.',
    pro: { name: 'Promoted Lance', romaji: 'Narikyō', kanji: '杏', figure: 'Spearman in gold armour', moves: GOLD_MOVES, rule: GOLD_RULE },
  },
  {
    id: 'P', name: 'Pawn', romaji: 'Fuhyō', kanji: '歩', figure: 'Foot soldier in a jingasa hat',
    moves: { step: [N] },
    rule: 'One step straight forward, and it captures the same way.',
    pro: { name: 'Tokin', romaji: 'Tokin', kanji: 'と', figure: 'Foot soldier in gold armour', moves: GOLD_MOVES, rule: GOLD_RULE },
  },
]

export const PIECE_BY_ID = Object.fromEntries(PIECES.map((p) => [p.id, p])) as Record<PieceId, PieceType>

export function pieceInfo(id: PieceId, promoted: boolean): PieceInfo {
  const t = PIECE_BY_ID[id]
  return promoted && t.pro ? t.pro : t
}

export const PALETTE: Record<Side, { cloth: string; accent: string }> = {
  sente: { cloth: '#ece2cf', accent: '#c8402a' },
  gote: { cloth: '#2c3654', accent: '#6fb3c9' },
}

export const COLORS = {
  skin: '#d9a877',
  gold: '#d9a93a',
  silver: '#c3cad2',
  steel: '#dfe4ea',
  lacquer: '#2b2a2e',
  wood: '#6b4a2c',
  hair: '#1d1a18',
  dark: '#26231f',
}

/** Board square size in world units. All figures are built to stand inside one square. */
export const SQUARE = 1

export type Anim = 'idle' | 'walk' | 'attack'
/** Shared, mutable animation state: the Piece wrapper writes it, the figure reads it every frame. */
export interface Motion {
  anim: Anim
  /** Seconds (performance.now() / 1000) when the current anim started. */
  t0: number
}
export const ATTACK_DURATION = 0.95
export const now = () => performance.now() / 1000

/** Piecewise-linear keyframes with smoothstep easing between them. */
export function keyframes(u: number, keys: [number, number][]): number {
  if (u <= keys[0][0]) return keys[0][1]
  for (let i = 1; i < keys.length; i++) {
    if (u <= keys[i][0]) {
      const [a, va] = keys[i - 1]
      const [b, vb] = keys[i]
      const k = (u - a) / (b - a)
      return va + (vb - va) * k * k * (3 - 2 * k)
    }
  }
  return keys[keys.length - 1][1]
}

/** Attack phase split: wind-up in [0,1] and strike in [0,1] from the normalised attack time. */
export function attackPhases(u: number) {
  const s = keyframes(u, [[0, 0], [0.38, -1], [0.56, 1], [0.7, 1], [1, 0]])
  return { wind: Math.max(0, -s), strike: Math.max(0, s) }
}

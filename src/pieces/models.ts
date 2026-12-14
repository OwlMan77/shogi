import type { Anim, PieceId } from './data'

/**
 * Character models are picked up by file name from src/assets/models:
 *
 *   king.glb            the mesh, skeleton and any clips it already contains
 *   king@walk.glb       optional extra clip files for the same skeleton
 *   king@attack.glb     (the part after @ is idle, walk or attack)
 *
 * A piece with no file keeps its procedural placeholder. See docs/character-pipeline.md.
 */
export type ModelKey =
  | 'king' | 'rook' | 'dragon-king' | 'bishop' | 'dragon-horse' | 'gold'
  | 'silver' | 'silver-promoted' | 'knight' | 'knight-promoted'
  | 'lance' | 'lance-promoted' | 'pawn' | 'pawn-promoted'

export interface ModelFiles {
  base: string
  /** Extra clip files, keyed by the anim they provide. */
  clips: Partial<Record<Anim, string>>
}

/** Standing height in board squares, and a yaw fix for models that do not face +Z. */
export const MODEL_TUNING: Record<ModelKey, { height: number; yaw?: number }> = {
  king: { height: 1.0 },
  gold: { height: 0.92 },
  silver: { height: 0.9 },
  'silver-promoted': { height: 0.9 },
  bishop: { height: 0.9 },
  lance: { height: 0.86 },
  'lance-promoted': { height: 0.86 },
  pawn: { height: 0.76 },
  'pawn-promoted': { height: 0.76 },
  knight: { height: 0.85 },
  'knight-promoted': { height: 0.85 },
  'dragon-horse': { height: 0.95 },
  rook: { height: 0.8 },
  'dragon-king': { height: 1.15 },
}

const found = import.meta.glob('../assets/models/*.glb', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

const MODELS: Partial<Record<ModelKey, ModelFiles>> = {}
for (const [path, url] of Object.entries(found)) {
  const file = path.split('/').pop()!.replace(/\.glb$/i, '').toLowerCase()
  const [key, clip] = file.split('@') as [ModelKey, Anim | undefined]
  if (!(key in MODEL_TUNING)) {
    console.warn(`[models] ${file}.glb does not match a piece name and was ignored`)
    continue
  }
  const entry = (MODELS[key] ??= { base: '', clips: {} })
  if (clip) entry.clips[clip] = url
  else entry.base = url
}

const BASE_KEY: Record<PieceId, ModelKey> = { K: 'king', R: 'rook', B: 'bishop', G: 'gold', S: 'silver', N: 'knight', L: 'lance', P: 'pawn' }
const PROMOTED_KEY: Partial<Record<PieceId, ModelKey>> = {
  R: 'dragon-king', B: 'dragon-horse', S: 'silver-promoted', N: 'knight-promoted', L: 'lance-promoted', P: 'pawn-promoted',
}

/** The model to show for a piece, or null to fall back to the procedural figure. */
export function modelFor(id: PieceId, promoted: boolean): { key: ModelKey; files: ModelFiles } | null {
  const candidates: ModelKey[] = []
  if (promoted && PROMOTED_KEY[id]) {
    candidates.push(PROMOTED_KEY[id]!)
    // Gold-promoted pieces may reuse their unpromoted model; the dragons may not.
    if (id !== 'R' && id !== 'B') candidates.push(BASE_KEY[id])
  } else {
    candidates.push(BASE_KEY[id])
  }
  for (const key of candidates) {
    const files = MODELS[key]
    if (files?.base) return { key, files }
  }
  return null
}

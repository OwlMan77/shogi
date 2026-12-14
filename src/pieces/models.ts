import type { Anim, PieceId } from './data'
import type { Weapon } from './Humanoid'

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

/** Tripo exports models facing +X; the board's forward is +Z. */
export const DEFAULT_YAW = -Math.PI / 2

/** Models are also shrunk, if needed, so their longest side fits this many squares. */
export const MAX_FOOTPRINT = 1.05

/** The part of Tripo's slash preset, in seconds, where the strike actually happens. */
export const ATTACK_WINDOW: [number, number] = [0.7, 2.7]

/**
 * Standing height in board squares, an optional yaw override, and the weapon
 * placed in the right hand of rigged models (generated in an A-pose, empty-handed).
 */
export const MODEL_TUNING: Record<ModelKey, { height: number; yaw?: number; weapon?: Weapon }> = {
  king: { height: 1.0, weapon: 'katana' },
  gold: { height: 0.92, weapon: 'katana' },
  silver: { height: 0.9, weapon: 'naginata' },
  'silver-promoted': { height: 0.9, weapon: 'naginata' },
  bishop: { height: 0.9, weapon: 'staff' },
  lance: { height: 0.86, weapon: 'yari' },
  'lance-promoted': { height: 0.86, weapon: 'yari' },
  pawn: { height: 0.76, weapon: 'short' },
  'pawn-promoted': { height: 0.76, weapon: 'short' },
  knight: { height: 0.85 },
  'knight-promoted': { height: 0.85 },
  'dragon-horse': { height: 0.95, yaw: Math.PI },
  rook: { height: 0.8 },
  'dragon-king': { height: 1.15, yaw: Math.PI },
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

const urlsOf = (keys: ModelKey[]) => keys.map((k) => MODELS[k]?.base).filter((url): url is string => !!url)

/** Models on the board when a game starts. The loading screen waits for these. */
export const startingModelUrls = () => urlsOf(Object.values(BASE_KEY))
/** Models that only appear once a piece promotes; they can load while the game is being played. */
export const promotedModelUrls = () => urlsOf(Object.values(PROMOTED_KEY))

/**
 * Downloads the starting models, reporting progress from 0 to 1 as the bytes arrive.
 * Each finished file is handed to the game as an in-memory URL, so it is not fetched twice.
 * Call this before the first piece renders.
 */
export async function fetchStartingModels(onProgress: (fraction: number) => void): Promise<void> {
  const entries = Object.values(BASE_KEY).map((k) => MODELS[k]).filter((e): e is ModelFiles => !!e?.base)
  const fractions = entries.map(() => 0)
  const report = () => onProgress(fractions.reduce((sum, f) => sum + f, 0) / (fractions.length || 1))
  await Promise.all(entries.map(async (entry, i) => {
    const res = await fetch(entry.base)
    if (!res.ok) throw new Error(`${res.status} while loading ${entry.base}`)
    const total = Number(res.headers.get('content-length')) || 0
    const reader = res.body?.getReader()
    const chunks: BlobPart[] = []
    if (reader) {
      let received = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
        received += value.length
        // Without a known size the file simply counts once it has fully arrived.
        if (total) { fractions[i] = Math.min(0.99, received / total); report() }
      }
    } else {
      chunks.push(await res.arrayBuffer())
    }
    entry.base = URL.createObjectURL(new Blob(chunks, { type: 'model/gltf-binary' }))
    fractions[i] = 1
    report()
  }))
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

import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { useModelFiles } from './GlbFigure'
import { promotedModelUrls, startingModels } from './models'
import type { ModelFiles } from './models'

function ModelReady({ files }: { files: ModelFiles }) {
  useModelFiles(files)
  return null
}

/**
 * Reports once every starting model is parsed and in the cache the pieces read from,
 * so pieces rendered afterwards all appear in the same frame. Needs its own Suspense
 * boundary inside the canvas.
 */
export function StartingModelsReady({ onReady }: { onReady: () => void }) {
  useEffect(() => { onReady() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return <>{startingModels().map((files) => <ModelReady key={files.base} files={files} />)}</>
}

/** Calls onDone once the canvas has drawn this many frames since mounting. */
export function AfterFrames({ count, onDone }: { count: number; onDone: () => void }) {
  const seen = useRef(0)
  // useFrame runs just before each draw, so the draw count is one behind the call count.
  useFrame(() => { if (++seen.current === count + 1) onDone() })
  return null
}

/** Fetch the promoted models in the background so a first promotion does not pop in late. */
export function preloadPromotedModels() {
  for (const url of promotedModelUrls()) useGLTF.preload(url)
}

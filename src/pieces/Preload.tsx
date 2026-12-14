import { useEffect } from 'react'
import { useGLTF } from '@react-three/drei'
import { promotedModelUrls, startingModelUrls } from './models'

/**
 * Suspends until every starting model is parsed, then reports once. Place it in
 * its own Suspense boundary inside the canvas; it shares the pieces' model cache.
 */
export function StartingModelsReady({ onReady }: { onReady: () => void }) {
  useGLTF(startingModelUrls())
  useEffect(() => { onReady() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/** Fetch the promoted models in the background so a first promotion does not pop in late. */
export function preloadPromotedModels() {
  for (const url of promotedModelUrls()) useGLTF.preload(url)
}

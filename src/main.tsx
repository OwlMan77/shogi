import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import Game from './Game.tsx'
import Review from './Review.tsx'
import { loadingDone, loadingFailed, loadingProgress } from './loading'
import { armMusic } from './music'
import { fetchStartingModels } from './pieces/models'
import { preloadPromotedModels } from './pieces/Preload'

// ?review opens the model review board used while tuning the characters.
const review = new URLSearchParams(location.search).has('review')
const root = createRoot(document.getElementById('root')!)

if (review) {
  document.getElementById('loading')?.remove()
  root.render(<StrictMode><Review /></StrictMode>)
} else {
  // The whole battlefield has been drawn behind the loading screen: fade through to it.
  const ready = () => {
    loadingDone()
    armMusic()
    window.setTimeout(preloadPromotedModels, 1500)
  }
  fetchStartingModels((fraction) => loadingProgress(fraction, `Gathering the armies… ${Math.round(fraction * 100)}%`))
    .then(() => {
      loadingProgress(1, 'Preparing the battlefield…')
      root.render(<StrictMode><Game onReady={ready} /></StrictMode>)
    })
    .catch((error: unknown) => {
      console.error(error)
      loadingFailed('The game could not be loaded. Check your connection and try again.')
    })
}

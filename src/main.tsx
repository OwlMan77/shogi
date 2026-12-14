import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import Game from './Game.tsx'
import Review from './Review.tsx'
import { loadingDone, loadingFailed, loadingProgress } from './loading'
import { fetchStartingModels } from './pieces/models'
import { preloadPromotedModels } from './pieces/Preload'

// ?review opens the model review board used while tuning the characters.
const review = new URLSearchParams(location.search).has('review')
const root = createRoot(document.getElementById('root')!)

if (review) {
  loadingDone()
  root.render(<StrictMode><Review /></StrictMode>)
} else {
  // The armies are on screen: give them two frames to be drawn, then lift the loading screen.
  const ready = () => requestAnimationFrame(() => requestAnimationFrame(() => {
    loadingDone()
    window.setTimeout(preloadPromotedModels, 1000)
  }))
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

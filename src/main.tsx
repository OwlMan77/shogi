import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// The interface faces, Latin letters only (the kanji use the device's own Mincho). The
// latin-ext files hold the long vowels of romaji, ō and ū, and are fetched when first shown.
import '@fontsource/kaisei-tokumin/latin-500.css'
import '@fontsource/kaisei-tokumin/latin-700.css'
import '@fontsource/kaisei-tokumin/latin-ext-500.css'
import '@fontsource/kaisei-tokumin/latin-ext-700.css'
import '@fontsource/zen-kaku-gothic-new/latin-500.css'
import '@fontsource/zen-kaku-gothic-new/latin-700.css'
import '@fontsource/zen-kaku-gothic-new/latin-ext-500.css'
import '@fontsource/zen-kaku-gothic-new/latin-ext-700.css'
import './index.css'
import { loadingDone, loadingFailed, loadingProgress } from './loading'
import { armMusic } from './music'

const params = new URLSearchParams(location.search)
const root = createRoot(document.getElementById('root')!)

/**
 * Phones get the flat board of shogi tiles: it needs no 3D engine and no models, so it starts
 * at once and fits an upright screen. Everything else gets the battlefield. ?view=tiles or
 * ?view=3d overrides the choice (the last button in the top bar sets it).
 */
function wantsTiles() {
  const view = params.get('view')
  if (view === 'tiles' || view === '3d') return view === 'tiles'
  return matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600
}

const failed = (error: unknown) => {
  console.error(error)
  loadingFailed('The game could not be loaded. Check your connection and try again.')
}

// Each screen is its own chunk, so the tile board never downloads the 3D engine.
if (params.has('review')) {
  // ?review opens the model review board used while tuning the characters.
  document.getElementById('loading')?.remove()
  import('./Review.tsx').then(({ default: Review }) => root.render(<StrictMode><Review /></StrictMode>)).catch(failed)
} else if (wantsTiles()) {
  const ready = () => { loadingDone(); armMusic() }
  import('./TileGame.tsx').then(({ default: TileGame }) => root.render(<StrictMode><TileGame onReady={ready} /></StrictMode>)).catch(failed)
} else {
  Promise.all([import('./Game.tsx'), import('./pieces/Preload'), import('./pieces/models')])
    .then(async ([{ default: Game }, { preloadPromotedModels }, { fetchStartingModels }]) => {
      await fetchStartingModels((fraction) => loadingProgress(fraction, `Gathering the armies… ${Math.round(fraction * 100)}%`))
      loadingProgress(1, 'Preparing the battlefield…')
      // The whole battlefield has been drawn behind the loading screen: fade through to it.
      const ready = () => {
        loadingDone()
        armMusic()
        window.setTimeout(preloadPromotedModels, 1500)
      }
      root.render(<StrictMode><Game onReady={ready} /></StrictMode>)
    })
    .catch(failed)
}

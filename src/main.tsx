import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import Game from './Game.tsx'
import Review from './Review.tsx'

// ?review opens the model review board used while tuning the characters.
const review = new URLSearchParams(location.search).has('review')

createRoot(document.getElementById('root')!).render(
  <StrictMode>{review ? <Review /> : <Game />}</StrictMode>,
)

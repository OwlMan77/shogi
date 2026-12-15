import { useState } from 'react'
import loopUrl from './assets/music/jongara-loop.mp3'

/**
 * The battle theme: one pre-rendered loop, played through Web Audio so it repeats
 * without a gap. The file carries LEAD seconds of the neighbouring passes on each
 * side of the loop (scripts/cut-music-loop.mjs), and only the middle is looped.
 * The song itself is src/music/jongara.music.js; docs/music.md says how to re-render it.
 */
const LEAD = 0.5
const LOOP = (32 * 4 * 60) / 138 // 32 bars of four beats at 138 bpm, in seconds
const VOLUME = 0.55
const MUTED_KEY = 'shogi.musicMuted'

let muted = false
try { muted = localStorage.getItem(MUTED_KEY) === '1' } catch { /* storage blocked: start unmuted */ }

let bytes: Promise<ArrayBuffer> | null = null
let context: AudioContext | null = null
let gain: GainNode | null = null
let armed = false

/** Starts downloading the track. Safe to call early; nothing plays yet. */
function fetchMusic() {
  bytes ??= fetch(loopUrl).then((res) => {
    if (!res.ok) throw new Error(`${res.status} while loading the music`)
    return res.arrayBuffer()
  })
  return bytes
}

async function start() {
  if (context) return
  context = new AudioContext()
  gain = context.createGain()
  gain.gain.value = muted ? 0 : VOLUME
  gain.connect(context.destination)
  try {
    const buffer = await context.decodeAudioData(await fetchMusic())
    const source = context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.loopStart = LEAD
    source.loopEnd = LEAD + LOOP
    source.connect(gain)
    source.start(0, LEAD)
  } catch (error) {
    console.error(error) // the game is fully playable without music
  }
}

/**
 * Call once the game is on screen. Browsers only allow sound after the player has
 * interacted with the page, so playback begins on their first click, tap or key press.
 */
export function armMusic() {
  if (armed) return
  armed = true
  void fetchMusic().catch(() => { bytes = null })
  const begin = () => {
    window.removeEventListener('pointerdown', begin)
    window.removeEventListener('keydown', begin)
    void start()
  }
  window.addEventListener('pointerdown', begin)
  window.addEventListener('keydown', begin)
  // Hold the music while the tab is in the background.
  document.addEventListener('visibilitychange', () => {
    if (!context) return
    if (document.hidden) void context.suspend()
    else void context.resume()
  })
}

function setMuted(next: boolean) {
  muted = next
  try { localStorage.setItem(MUTED_KEY, next ? '1' : '0') } catch { /* not remembered, still applied */ }
  if (context && gain) gain.gain.setTargetAtTime(next ? 0 : VOLUME, context.currentTime, 0.08)
}

/** Whether the music is muted, and a function that toggles it. The choice is remembered. */
export function useMusicMuted(): [boolean, () => void] {
  const [value, setValue] = useState(muted)
  return [value, () => { setMuted(!value); setValue(!value) }]
}

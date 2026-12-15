# Music

The battle theme is an original piece in the manner of Tsugaru Jongara Bushi, written as
code for [Walzer](https://github.com/DominikScholz/walzer) and shipped as one pre-rendered
MP3 loop.

| File | What it is |
|---|---|
| `src/music/jongara.music.js` | The song: the source of truth. Paste it into the [Walzer editor](https://dominikscholz.github.io/walzer/) to hear and edit it. |
| `src/assets/music/jongara-loop.mp3` | The rendered loop the game plays (about 1.1 MB). |
| `src/music.ts` | Playback: starts on the player's first click or key press, loops without a gap, mute button. |
| `scripts/cut-music-loop.mjs` | Cuts the seamless loop out of a render. |

The instruments are Walzer's General MIDI shamisen, taiko and shakuhachi (FluidR3, MIT) and
its bundled drum sounds (Unlicense and CC0), so the render can ship with the game.

## Re-rendering after changing the song

Walzer is not a dependency of this project. Clone it somewhere outside the repo, then:

```
# in the Walzer clone (Node 22.12+)
npm ci
npm run render -- <this repo>/src/music/jongara.music.js --wasm --fetch-samples --intensity=1 --loops=3

# in this repo (needs ffmpeg)
node scripts/cut-music-loop.mjs <walzer>/artifacts/jongara-intensity-1-wasm.wav loop.wav 138 32
ffmpeg -i loop.wav -codec:a libmp3lame -q:a 4 src/assets/music/jongara-loop.mp3
```

Three passes are rendered so the middle one can be cut out: the reverb ringing off the end of
the piece is then already under its start. The cut keeps half a second of the neighbouring
passes on each side and the game loops only the region between them, so the few milliseconds
an MP3 decoder adds at the start do not open a gap at the loop point.

If the tempo or the number of bars changes, update the two numbers passed to the cut script
and `LOOP` in `src/music.ts`.

`--intensity` picks the layers: the song defines the shamisen alone (0), taiko from 0.4, and
shakuhachi and the great drum from 0.7. The game ships the full mix.

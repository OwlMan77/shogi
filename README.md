# Shogi

Shogi played as a battle: two Sengoku armies on a nine-by-nine field, each piece a soldier
carrying its kanji on a back banner. Play the computer or a friend on the same screen.

**Play it: https://shogi.jeanmarcmcghee.dev**

![The 3D battlefield, with a pawn selected and its rule shown below](docs/screenshots/battlefield.jpg)

## What is in it

- **The full game.** Every piece and its promotion, drops from the reserves, check and
  checkmate. Red (sente) moves first; the computer plays Blue.
- **Three levels of opponent.** Easy takes what it sees and guards nothing. Normal looks one
  move ahead and keeps its pieces safe. Hard searches several moves ahead for most of a
  second. The Level button changes it at any time, and the choice is remembered.
- **A 3D battlefield.** Animated characters walk to their squares and strike down what they
  capture. Drag to turn the camera, scroll or pinch to zoom.
- **A painted look.** One button redraws the scene in the manner of an Edo painting on silk:
  washes of green over a tan ground, bands of mist, ink outlines, flat tones on the figures.
- **A tile board.** A flat board of traditional shogi tiles that needs no 3D engine. Phones
  open on it by default.
- **Help as you play.** Pick a piece to see where it can go and read its rule. White squares
  are moves, red squares capture, gold squares allow promotion.
- **Music.** An original theme in the manner of Tsugaru shamisen; see [docs/music.md](docs/music.md).

| Painted look | Tile board |
|---|---|
| ![The battlefield drawn as a painting on silk](docs/screenshots/painted.jpg) | <img src="docs/screenshots/tiles.png" alt="The tile board on a phone" width="260"> |

On a phone the battlefield is played sideways. The buttons fold behind a menu and the
reserves become a strip of kanji, so the board keeps the screen:

![The battlefield on a phone held sideways](docs/screenshots/phone-landscape.jpg)

## Running it

```sh
npm install
npm run dev        # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Type-check and build into `dist/` |
| `npm test` | Tests of the rules and the computer opponent |
| `npm run lint` | Lint |
| `npm run optimize-models` | Compress the character models |
| `npm run simplify-models` | Reduce the models' triangle counts (`-- --dry` to preview) |

Options in the address:

| Address | Effect |
|---|---|
| `?view=3d` or `?view=tiles` | Choose the battlefield or the tile board |
| `?style=painted` | Start with the painted look on |
| `?scenario=skirmish` | Start from a small position with a capture, a promotion and a drop one move away |
| `?review` | The model review board, for looking at each character up close |

## How it is built

React 19, TypeScript and Vite, with [three.js](https://threejs.org) through
[React Three Fiber](https://r3f.docs.pmnd.rs). The battlefield, the tile board and the review
board are separate chunks, so the tile board never downloads the 3D engine.

| Where | What |
|---|---|
| `src/game/` | The rules, the computer opponent (`ai.ts`, and `search.ts` for the hard level, which thinks in a worker), and `useShogi`, the game as both screens see it |
| `src/Game.tsx` | The 3D battlefield |
| `src/TileGame.tsx` | The tile board |
| `src/Hud.tsx` | The top bar and detail panel both screens share |
| `src/pieces/` | The characters: models, animation, banners, team colours |
| `src/scene/` | The field and scenery, the painted look, and the pacing of frames, shadows and resolution |
| `scripts/` | Model generation and optimisation, and the music loop |

The characters were generated with Tripo and then simplified and compressed; the process is
written up in [docs/character-pipeline.md](docs/character-pipeline.md). Generating new ones
needs an API key in `.env` (see `.env.example`). Playing and building the game do not.

To keep an integrated GPU cool, the battlefield draws at 30 frames a second while the board
is at rest, redraws shadows only when something moves, and lowers its resolution a step at
a time if frames run slow.

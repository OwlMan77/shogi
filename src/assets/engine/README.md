# The nightmare opponent's evaluation network

`suisho-petite.kp.nnue` is the evaluation network of a strong shogi engine. The nightmare
opponent uses it to judge positions (`src/game/network.ts`); the search around it is this
game's own (`src/game/search.ts`). No part of the engine's program is included or run.

## Where it comes from

- The network is **SuishoPetite (2021-11)** by Tayayan (たややん＠水匠), of the kind
  YaneuraOu calls NNUE K-P: `K+P[1710->256x2]`, then layers of 32, 32 and 1.
- It was taken from the WebAssembly build of [YaneuraOu](https://github.com/yaneurao/YaneuraOu)
  published as [`@mizarjp/yaneuraou.k-p`](https://www.npmjs.com/package/@mizarjp/yaneuraou.k-p)
  7.6.3-alpha.0 ([source](https://github.com/mizar/YaneuraOu.wasm)), in which it is embedded.
- `scripts/extract-engine-eval.mjs` copies it out of that package's `.wasm` file, byte for
  byte, and checks it against the tag in its own header.

## Licence

That package is distributed under the **GNU General Public License, version 3**, and this
file is part of it. Anyone passing this file on, alone or inside a build of the game, has
to meet that licence's terms. `src/game/network.ts` was written for this game from the
engine's published source, as a description of the file's format and arithmetic.

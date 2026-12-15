// Cuts the triangle count of the character models in src/assets/models, in place.
// Forty animated pieces are on the board and each is drawn again for its shadow, so
// triangles per piece are the main cost of a frame. At board distance a piece covers
// a small part of the screen and does not need the detail the sculpts came with.
//
//   npm run simplify-models                 every model above the target
//   npm run simplify-models -- pawn king    just the named ones
//   npm run simplify-models -- --dry        report the counts, write nothing
//
// A model already at or near the target is left alone, so re-running is safe. The
// result cannot be undone from the file itself: keep the originals in git.
import { readdir, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { meshopt, prune, simplify, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'assets', 'models')
/** Triangles per model to aim for. */
const TARGET = 6000
/** How far a surface may move, as a fraction of the model's size, before simplifying stops early. */
const MAX_ERROR = 0.02

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready])
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })

const triangles = (doc) => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())
  .reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0)

const args = process.argv.slice(2)
const dry = args.includes('--dry')
const only = args.filter((a) => !a.startsWith('--')).map((n) => n.replace(/\.glb$/i, ''))
const files = (await readdir(DIR)).filter((f) => /\.glb$/i.test(f) && (!only.length || only.includes(f.slice(0, -4)))).sort()
const kb = (n) => `${Math.round(n / 1024)} kB`.padStart(8)

for (const file of files) {
  const path = join(DIR, file)
  const size = (await stat(path)).size
  const doc = await io.read(path)
  const before = Math.round(triangles(doc))
  if (dry || before <= TARGET * 1.15) {
    console.log(`${file.padEnd(24)} ${String(before).padStart(6)} triangles${dry ? '' : ' (left alone)'}`)
    continue
  }
  doc.setLogger({ debug() {}, info() {}, warn: console.warn, error: console.error })
  await doc.transform(
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: TARGET / before, error: MAX_ERROR }),
    // Leaf nodes are kept: the game looks bones up by name to mount weapons.
    prune({ keepLeaves: true }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  )
  const glb = await io.writeBinary(doc)
  await writeFile(path, glb)
  console.log(`${file.padEnd(24)} ${String(before).padStart(6)} -> ${String(Math.round(triangles(doc))).padStart(6)} triangles, ${kb(size)} -> ${kb(glb.byteLength)}`)
}

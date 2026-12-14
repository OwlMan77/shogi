// Shrinks the character models in src/assets/models in place for the web:
// textures down to 1024px WebP, redundant animation keyframes removed, and
// geometry and animation data Meshopt-compressed. Files that are already
// compressed are skipped, so it is safe to re-run after adding a new model.
//
//   npm run optimize-models            every model that still needs it
//   npm run optimize-models -- pawn    just the named ones
import { readdir, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, meshopt, prune, resample, textureCompress } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'assets', 'models')
/** The game recolours textures at 1024px at most, so anything larger is wasted download. */
const TEXTURE_SIZE = 1024
const mb = (n) => `${(n / 1024 / 1024).toFixed(2)} MB`

await MeshoptDecoder.ready
await MeshoptEncoder.ready
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })

const only = process.argv.slice(2).map((n) => n.replace(/\.glb$/i, ''))
const files = (await readdir(DIR)).filter((f) => /\.glb$/i.test(f) && (!only.length || only.includes(f.slice(0, -4)))).sort()
let before = 0, after = 0

for (const file of files) {
  const path = join(DIR, file)
  const size = (await stat(path)).size
  const doc = await io.read(path)
  if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'EXT_meshopt_compression')) {
    console.log(`${file.padEnd(24)} already optimized (${mb(size)})`)
    before += size
    after += size
    continue
  }
  doc.setLogger({ debug() {}, info() {}, warn: console.warn, error: console.error })
  await doc.transform(
    dedup(),
    // Leaf nodes are kept: the game looks bones up by name to mount weapons.
    prune({ keepLeaves: true }),
    resample(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [TEXTURE_SIZE, TEXTURE_SIZE], quality: 85 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  )
  // writeBinary, not write: the latter picks its format from the file extension.
  const glb = await io.writeBinary(doc)
  await writeFile(path, glb)
  const out = glb.byteLength
  before += size
  after += out
  console.log(`${file.padEnd(24)} ${mb(size).padStart(8)} -> ${mb(out).padStart(8)}`)
}
console.log(`${'total'.padEnd(24)} ${mb(before).padStart(8)} -> ${mb(after).padStart(8)}`)

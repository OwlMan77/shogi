// Lifts the evaluation network out of the YaneuraOu K-P WebAssembly build, for the nightmare
// opponent (src/game/network.ts). Nothing from the engine is run: the network is stored
// inside the .wasm file and is copied out.
//
//   npm pack @mizarjp/yaneuraou.k-p@7.6.3-alpha.0      (then unpack the .tgz)
//   node scripts/extract-engine-eval.mjs package/lib/yaneuraou.k-p.wasm
//
// The network is SuishoPetite (2021-11) by Tayayan, distributed with that package under
// GPL-3.0: see src/assets/engine/README.md.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const OUT = fileURLToPath(new URL('../src/assets/engine/suisho-petite.kp.nnue', import.meta.url))
const VERSION = 0x7af32f16
const ARCHITECTURE = 'Features=K+P[1710->256x2],Network=AffineTransform[1<-32](ClippedReLU[32](AffineTransform[32<-32](ClippedReLU[32](AffineTransform[32<-512](InputSlice[512(0:512)])))))'
// The file: a header, then the feature transformer (a tag, 256 biases and 1710 x 256 weights
// of 16 bits), then the three layers (a tag, then 32-bit biases and 8-bit weights for each).
const TRANSFORMER = 12 + ARCHITECTURE.length
const LAYERS = TRANSFORMER + 4 + 256 * 2 + 1710 * 256 * 2
const LENGTH = LAYERS + 4 + (32 * 4 + 32 * 512) + (32 * 4 + 32 * 32) + (4 + 32)

const path = process.argv[2]
if (!path) throw new Error('usage: node scripts/extract-engine-eval.mjs <path to yaneuraou.k-p.wasm>')
const wasm = readFileSync(path)

// --- read the WebAssembly file: its sections, then its data segments ---
let p = 8
function leb(signed = false) {
  let result = 0, shift = 0, byte
  do { byte = wasm[p++]; result |= (byte & 127) << shift; shift += 7 } while (byte & 128)
  if (signed && shift < 32 && byte & 64) result |= -1 << shift
  return signed ? result : result >>> 0
}
const sections = new Map()
while (p < wasm.length) {
  const id = wasm[p++], size = leb()
  sections.set(id, { start: p, end: p + size })
  p += size
}
const CODE = 10, DATA = 11
p = sections.get(DATA).start
const segments = Array.from({ length: leb() }, () => {
  // Every segment in this build is passive: the program's start-up code copies it into place.
  if (leb() !== 1) throw new Error('a data segment that is not passive: this is not the build the script was written for')
  const size = leb(), start = p
  p += size
  return { start, size, address: -1 }
})

// The build squeezed the long runs of zeros out of its data, so the network lies in pieces.
// Where each piece belongs is written in the start-up code, as
//   i32.const <address>  i32.const 0  i32.const <size>  memory.init <segment>
const encode = (n) => { const out = []; for (;;) { const byte = n & 127; n >>= 7; if ((n === 0 && !(byte & 64)) || (n === -1 && byte & 64)) { out.push(byte); return out } out.push(byte | 128) } }
const code = sections.get(CODE)
segments.forEach((segment, index) => {
  if (index > 127) throw new Error('more data segments than the script was written for')
  const tail = Buffer.from([0x41, 0x00, 0x41, ...encode(segment.size), 0xfc, 0x08, index, 0x00])
  const at = wasm.indexOf(tail, code.start)
  if (at < 0 || at >= code.end || wasm.indexOf(tail, at + 1) !== -1 && wasm.indexOf(tail, at + 1) < code.end) throw new Error(`cannot tell where data segment ${index} is loaded`)
  for (let back = 2; back <= 6; back++) {
    if (wasm[at - back] !== 0x41) continue
    p = at - back + 1
    const address = leb(true)
    if (p === at && address > 0) segment.address = address
  }
  if (segment.address < 0) throw new Error(`cannot read the address of data segment ${index}`)
})

// --- put the network back together ---
const mark = wasm.indexOf(Buffer.from(ARCHITECTURE))
const home = segments.find((s) => mark >= s.start && mark < s.start + s.size)
if (!home) throw new Error('no K+P network of the expected shape in that file')
const begin = home.address + (mark - home.start) - 12
const network = Buffer.alloc(LENGTH)
for (const s of segments) {
  const from = Math.max(s.address, begin), to = Math.min(s.address + s.size, begin + LENGTH)
  if (from < to) wasm.copy(network, from - begin, s.start + (from - s.address), s.start + (to - s.address))
}

// The header carries a tag that is the two parts' own tags combined. It only comes out right
// if every piece landed where it should.
if (network.readUInt32LE(0) !== VERSION) throw new Error('the network does not start with its version')
const tag = (network.readUInt32LE(TRANSFORMER) ^ network.readUInt32LE(LAYERS)) >>> 0
if (tag !== network.readUInt32LE(4)) throw new Error('the reassembled network fails its own check')

writeFileSync(OUT, network)
console.log(`${LENGTH} bytes written to ${OUT}; tag ${tag.toString(16)} checks out`)

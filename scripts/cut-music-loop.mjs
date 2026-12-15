// Cuts a seamless loop out of a three-pass Walzer render (16-bit stereo WAV, 48 kHz).
//
//   node scripts/cut-music-loop.mjs three-passes.wav loop.wav <bpm> <bars>
//
// The output is the middle pass, so the reverb ringing off the end of the piece is
// already under its start, plus LEAD seconds of the neighbouring passes on each side.
// The game loops the region between those margins (see src/music.ts); because the
// margins hold the true continuation, a decoder that shifts the audio by a few
// milliseconds, as MP3 decoders do, still loops without a seam. See docs/music.md.
import { readFileSync, writeFileSync } from 'node:fs'

const LEAD = 0.5
const RATE = 48000
const FRAME = 4 // bytes: two 16-bit channels

const [src, out, bpm, bars] = process.argv.slice(2)
if (!src || !out || !bpm || !bars) throw new Error('usage: cut-music-loop.mjs in.wav out.wav <bpm> <bars>')

const file = readFileSync(src)
let at = 12, header, data
while (at < file.length) {
  const id = file.toString('ascii', at, at + 4), size = file.readUInt32LE(at + 4)
  if (id === 'fmt ' && (file.readUInt16LE(at + 10) !== 2 || file.readUInt32LE(at + 12) !== RATE || file.readUInt16LE(at + 22) !== 16)) {
    throw new Error('expected a 16-bit stereo 48 kHz WAV')
  }
  if (id === 'data') { header = file.subarray(0, at + 8); data = file.subarray(at + 8, at + 8 + size); break }
  at += 8 + size + (size % 2)
}
if (!data) throw new Error('no audio data found')

const loop = Math.round((bars * 4 * 60) / bpm * RATE)
const lead = Math.round(LEAD * RATE)
if (data.length / FRAME < 2 * loop + lead) throw new Error('the render is shorter than three passes: use --loops=3')

const body = data.subarray((loop - lead) * FRAME, (2 * loop + lead) * FRAME)
const head = Buffer.from(header)
head.writeUInt32LE(body.length, head.length - 4)
head.writeUInt32LE(head.length - 8 + body.length, 4)
writeFileSync(out, Buffer.concat([head, body]))
console.log(`${out}: ${LEAD}s lead-in, ${(loop / RATE).toFixed(3)}s loop, ${LEAD}s lead-out`)

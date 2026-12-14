// Generate the Shogi Tactics cast with the Tripo API.
//
//   node scripts/tripo.mjs balance
//   node scripts/tripo.mjs make pawn king ...     (or: make all)
//   node scripts/tripo.mjs status
//
// Reads TRIPO_API_KEY from .env. Every paid step is recorded in
// scripts/tripo-state.json, so a re-run resumes instead of paying twice.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const STATE_FILE = join(ROOT, 'scripts', 'tripo-state.json')
const OUT_DIR = join(ROOT, 'src', 'assets', 'models')
const BASE = 'https://openapi.tripo3d.ai/v3'
const GEN_MODEL = 'v3.1-20260211'
const RIG_MODEL = 'v3.0-20260909'

const STYLE =
  'Low-poly game character in the style of a PlayStation 2 era historical action game, Sengoku-period Japan, ' +
  'realistic proportions, hand-painted textures, full body.'
const HUMAN_POSE = ' Standing upright in an A-pose with arms held away from the body, facing forward.'

/** rig: 'biped' characters are rigged and animated; null ones stay static meshes. */
const CAST = {
  king: { rig: 'biped', prompt: 'A Sengoku warlord and commander in black lacquered o-yoroi armour with gold trim, a grand kabuto helmet with tall gold horns and a sun-disc crest, a sleeveless red jinbaori surcoat.' },
  gold: { rig: 'biped', prompt: 'A samurai general in gleaming gold lamellar armour, kabuto helmet with kuwagata horns, red silk lacing, a katana sheathed at the hip.' },
  silver: { rig: 'biped', prompt: 'A samurai general in polished silver-steel lamellar armour, kabuto helmet with a crescent-moon crest, blue silk lacing, a katana sheathed at the hip.' },
  bishop: { rig: 'biped', prompt: 'A sohei warrior monk in white and cream robes with a white head cowl, a red sash across the chest and prayer beads around the neck.' },
  lance: { rig: 'biped', prompt: 'A lightly armoured ashigaru spearman with a headband and topknot, black cuirass over plain clothes, shin guards.' },
  pawn: { rig: 'biped', prompt: 'A young ashigaru foot soldier in a conical black jingasa hat and a simple black cuirass over plain clothes, straw sandals.' },
  knight: { rig: null, prompt: 'A riderless armoured war horse with a red saddle cloth and a laurel wreath around its neck, standing square on four legs.' },
  rook: { rig: null, prompt: 'A roofed two-wheeled Heian-style war carriage with large spoked wheels, black lacquer and gold fittings, with a pair of large white feathered wings rising from its sides.' },
  'dragon-king': { rig: null, prompt: 'An eastern dragon coiled upright, long serpentine scaled red body, antlers, whiskers, clawed forelegs, wearing a small gold crown.' },
  'dragon-horse': { rig: null, prompt: 'A kirin-like dragon horse: a horse body covered in scales, with dragon horns, a spined mane and a long dragon tail, standing square on four legs.' },
}
const ANIMATIONS = ['preset:idle', 'preset:walk', 'preset:slash']

/** Variants reuse an existing character's mesh (and rig) and only repaint it. */
const GOLD = ' Keep the face, skin, hair and overall design exactly the same. PlayStation 2 era game texture, hand-painted.'
const VARIANTS = {
  'silver-promoted': { from: 'silver', texture: 'The same samurai general, but every armour plate and the helmet are polished gleaming gold with red silk lacing.' + GOLD },
  'lance-promoted': { from: 'lance', texture: 'The same spearman, but the cuirass, shoulder guards and shin guards are polished gleaming gold with red cords.' + GOLD },
  'pawn-promoted': { from: 'pawn', texture: 'The same foot soldier, but the conical hat and the cuirass are polished gleaming gold with red cords.' + GOLD },
  'knight-promoted': { from: 'knight', texture: 'The same war horse, now wearing ornate polished gold barding and a gold face plate, with a red saddle cloth.' + GOLD },
}

function apiKey() {
  const env = readFileSync(join(ROOT, '.env'), 'utf8')
  const m = env.match(/^\s*TRIPO_API_KEY\s*=\s*["']?([^"'\r\n]+)["']?\s*$/m)
  if (!m) throw new Error('TRIPO_API_KEY is not set in .env')
  return m[1].trim()
}

async function api(method, path, body) {
  for (let attempt = 0, wait = 1000; ; attempt++, wait = Math.min(wait * 2, 32000)) {
    const res = await fetch(BASE + path, {
      method,
      headers: { Authorization: `Bearer ${apiKey()}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (res.status === 429 && attempt < 6) {
      const retry = Number(res.headers.get('retry-after')) * 1000 || wait
      await new Promise((r) => setTimeout(r, retry))
      continue
    }
    const text = await res.text()
    let json
    try { json = JSON.parse(text) } catch { throw new Error(`${method} ${path}: HTTP ${res.status}, non-JSON reply: ${text.slice(0, 200)}`) }
    if (!res.ok || json.code !== 0) throw new Error(`${method} ${path}: HTTP ${res.status} ${JSON.stringify(json).slice(0, 400)}`)
    return json.data
  }
}

const loadState = () => (existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, 'utf8')) : {})
const saveState = (s) => writeFileSync(STATE_FILE, JSON.stringify(s, null, 2) + '\n')

async function waitFor(taskId, label) {
  let last = -1
  for (;;) {
    const t = await api('GET', `/tasks/${taskId}`)
    if (t.status === 'success') {
      console.log(`  ${label}: done (${t.credits_consumed ?? '?'} credits)`)
      return t
    }
    if (!['queued', 'running'].includes(t.status)) {
      throw new Error(`${label}: task ${taskId} ended as ${t.status} ${t.error_code ?? ''} ${t.error_message ?? ''}`)
    }
    if (t.progress !== last) { last = t.progress; console.log(`  ${label}: ${t.status} ${t.progress ?? 0}%`) }
    await new Promise((r) => setTimeout(r, 3000))
  }
}

async function download(url, file) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, buf)
  console.log(`  saved ${file.slice(ROOT.length + 1)} (${(buf.length / 1e6).toFixed(1)} MB)`)
}

/** Run one paid step once: reuse the recorded task id on later runs. */
async function step(state, name, stepName, create) {
  const entry = (state[name] ??= {})
  if (!entry[stepName]) {
    const data = await create()
    entry[stepName] = data.task_id
    saveState(state)
  }
  return waitFor(entry[stepName], `${name} ${stepName}`)
}

async function makeVariant(name, state) {
  const v = VARIANTS[name]
  const source = state[v.from]
  if (!source?.generate) throw new Error(`${name}: make "${v.from}" first`)
  console.log(`${name}: starting (re-texture of ${v.from})`)
  const rigged = !!source.rig
  let final = await step(state, name, 'texture', () =>
    api('POST', '/models/texture', {
      input: rigged ? source.rig : source.generate,
      texture_prompt: { text: v.texture },
      texture_alignment: 'geometry',
      pbr: true,
    }))
  if (rigged) {
    final = await step(state, name, 'animate', () =>
      api('POST', '/animations/retarget', { input: state[name].texture, animations: ANIMATIONS, out_format: 'glb', animate_in_place: true }))
  }
  const out = final.output ?? {}
  if (!out.model_url) throw new Error(`${name}: no model url in the task output`)
  await download(out.model_url, join(OUT_DIR, `${name}.glb`))
}

async function make(name, state) {
  if (VARIANTS[name]) return makeVariant(name, state)
  const spec = CAST[name]
  if (!spec) throw new Error(`Unknown character "${name}". Known: ${[...Object.keys(CAST), ...Object.keys(VARIANTS)].join(', ')}`)
  console.log(`${name}: starting`)

  const gen = await step(state, name, 'generate', () =>
    api('POST', '/generation/text-to-model', {
      prompt: `${spec.prompt}${spec.rig ? HUMAN_POSE : ''} ${STYLE}`,
      negative_prompt: 'base, pedestal, stand, floor, background, multiple characters, blurry, deformed hands',
      model: GEN_MODEL,
      texture: true,
      pbr: true,
      face_limit: 20000,
    }))
  let final = gen

  if (spec.rig) {
    const check = await step(state, name, 'rigCheck', () => api('POST', '/animations/rig-check', { input: state[name].generate }))
    console.log(`  rig check: ${JSON.stringify(check.output)}`)
    if (check.output?.riggable === false) {
      console.log('  not riggable; keeping the static mesh')
    } else {
      await step(state, name, 'rig', () =>
        api('POST', '/animations/rig', { input: state[name].generate, model: RIG_MODEL, rig_type: spec.rig, out_format: 'glb' }))
      final = await step(state, name, 'animate', () =>
        api('POST', '/animations/retarget', { input: state[name].rig, animations: ANIMATIONS, out_format: 'glb', animate_in_place: true }))
    }
  }

  const out = final.output ?? {}
  console.log(`  output fields: ${Object.keys(out).join(', ')}`)
  const url = out.model_url ?? out.pbr_model ?? out.model
  if (!url) throw new Error(`${name}: no model url in the task output`)
  await download(url, join(OUT_DIR, `${name}.glb`))
  if (out.rendered_image_url) await download(out.rendered_image_url, join(ROOT, 'docs', 'previews', `${name}.png`)).catch(() => {})
}

const [cmd, ...args] = process.argv.slice(2)
try {
  if (cmd === 'balance') {
    const b = await api('GET', '/account/balance')
    console.log(`balance: ${b.balance} credits (${b.currency ?? 'USD'} ${b.balance_amount ?? '?'}), frozen: ${b.frozen}`)
  } else if (cmd === 'status') {
    console.log(JSON.stringify(loadState(), null, 2))
  } else if (cmd === 'make') {
    const names = args[0] === 'all' ? Object.keys(CAST) : args
    if (!names.length) throw new Error('Name at least one character, or "all".')
    // One shared state object, so characters can be made in parallel without losing task ids.
    const state = loadState()
    const results = await Promise.allSettled(names.map((n) => make(n, state)))
    const failed = results.flatMap((r, i) => (r.status === 'rejected' ? [`${names[i]}: ${r.reason.message}`] : []))
    console.log(`finished: ${names.length - failed.length} ok, ${failed.length} failed`)
    if (failed.length) throw new Error(failed.join(' | '))
  } else {
    console.log('usage: node scripts/tripo.mjs balance | status | make <name...|all>')
  }
} catch (e) {
  console.error(`error: ${e.message}`)
  process.exit(1)
}

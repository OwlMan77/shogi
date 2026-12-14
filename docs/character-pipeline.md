# Character pipeline

Target look: PS2-era Dynasty Warriors / Samurai Warriors. Sengoku-period characters,
realistic proportions, painted textures, a few thousand triangles each.

Any `.glb` dropped into `src/assets/models/` replaces that piece's procedural
placeholder the next time the dev server reloads. Nothing else needs editing.

## Generating with Tripo

The current cast was generated with `scripts/tripo.mjs`, which reads `TRIPO_API_KEY` from `.env`:

```
node scripts/tripo.mjs balance
node scripts/tripo.mjs make pawn        # one or more names, or: make all
```

Each paid step's task id is saved in `scripts/tripo-state.json`, so a re-run resumes rather
than paying again. To regenerate a character, delete its entry from that file first.
Cost seen in practice: 75 credits ($0.75) for a rigged, animated humanoid and 20 credits
($0.20) for a static mesh. Prompts live in the `CAST` table in the script.

Tripo models come out facing +X or -Z rather than +Z, which is why `DEFAULT_YAW` and the
per-model `yaw` exist in `src/pieces/models.ts`. Humanoids are generated empty-handed in an
A-pose; the game puts the weapon in the `R_Hand` bone.

## Shrinking models for the web

Tripo exports are 3.5-7.5 MB each, almost all of it three 2048px textures. After adding or
regenerating a model, run:

```
npm run optimize-models
```

`scripts/optimize-models.mjs` (glTF Transform) rewrites each file in `src/assets/models/` in
place: textures to 1024px WebP, redundant animation keyframes dropped, geometry and animation
Meshopt-compressed. That takes a model to roughly 0.4-0.9 MB. Files already compressed are
skipped, so the lossy texture step never runs twice on one file. The unoptimized originals of
the first cast are in git history, before the commit that introduced this script.

## Promoted variants and team colours

The gold-promoted pieces (`silver-promoted`, `lance-promoted`, `pawn-promoted`,
`knight-promoted`) are not new models. `scripts/tripo.mjs` re-textures the existing rigged
character with a new prompt (the `VARIANTS` table) and re-applies the animations: 40 credits
for a humanoid, 10 for a static mesh.

Team colours need no models at all. `src/pieces/teamColor.ts` shifts the saturated red and
blue areas of each texture to the side's hue when a piece loads, so one file serves both
armies. A model with no red or blue on it (the rook, the plain pawn) shows no team colour
beyond its banner and ring; give its prompt a coloured sash or cord if that matters.

## File names

| Piece | File | Rigged? |
|---|---|---|
| King | `king.glb` | humanoid rig |
| Gold General | `gold.glb` | humanoid rig |
| Silver General | `silver.glb` | humanoid rig |
| Bishop | `bishop.glb` | humanoid rig |
| Lance | `lance.glb` | humanoid rig |
| Pawn | `pawn.glb` | humanoid rig |
| Knight | `knight.glb` | static is fine |
| Rook | `rook.glb` | static is fine |
| Dragon King (promoted rook) | `dragon-king.glb` | static is fine |
| Dragon Horse (promoted bishop) | `dragon-horse.glb` | static is fine |
| Promoted silver / knight / lance / pawn | `silver-promoted.glb`, `knight-promoted.glb`, `lance-promoted.glb`, `pawn-promoted.glb` | optional; the unpromoted model is reused if missing |

Animations, either way works:

- Clips inside the main file, named so they contain `idle`, `walk` (or `run`) and
  `attack` (or `slash`, `thrust`, `strike`).
- Separate clip files on the same skeleton: `king@idle.glb`, `king@walk.glb`,
  `king@attack.glb`.

A state with no clip, and any unrigged model, gets a simple whole-body motion
(bob while travelling, lunge on attack), so static meshes are usable straight away.

## Model requirements

- Format: GLB with textures embedded.
- Pose for rigging: A-pose or T-pose, arms clear of the body, weapon in the right hand
  or generated separately.
- Facing: +Z (the glTF default). If one comes in turned, set `yaw` for it in
  `MODEL_TUNING` in `src/pieces/models.ts`.
- Size does not matter; models are scaled to the height in `MODEL_TUNING` and
  stood on the square automatically.
- Budget: roughly 5-15k triangles and one 1024px texture per character. The board
  can hold 40 pieces.
- Walk clips must be "in place" (no forward root motion); the game moves the piece.
- Leave the back banner off the model. The game adds the kanji banner itself, and
  team colour comes from the banner and the ring under the piece.

## Suggested workflow per character

1. Generate a full-body concept image from the prompt below, front view, neutral
   pose, plain background. Keep the same style sentence for every character so the
   cast matches.
2. Feed that image to an image-to-3D tool (Meshy or Tripo both do this) and export
   with textures.
3. Rig and animate the humanoids. Use the tool's own auto-rig and animation presets
   if it exports an animated GLB directly. Mixamo also works, but it exports FBX,
   which needs converting to GLB (Blender does it).
4. Save under the file name above in `src/assets/models/` and check it in the
   review app (`npm run dev`, select the piece, press Close-up, Attack, and click a
   red square to see it travel).

## Prompts

Shared style sentence, append to every prompt:

> Low-poly game character in the style of a PlayStation 2 era historical action
> game, Sengoku-period Japan, realistic proportions, hand-painted textures, full
> body, standing in an A-pose, plain grey background.

| Piece | Prompt |
|---|---|
| King | A Sengoku warlord and commander in black lacquered o-yoroi armour with gold trim, a grand kabuto helmet with tall gold horns and a sun-disc crest, a sleeveless red jinbaori surcoat, holding a gunbai war fan. |
| Gold General | A samurai general in gleaming gold lamellar armour, kabuto with kuwagata horns, red silk lacing, holding a katana. |
| Silver General | A samurai general in polished silver-steel armour, kabuto with a crescent-moon crest, holding a naginata polearm. |
| Bishop | A sohei warrior monk in white and cream robes with a white head cowl, a red sash across the chest, prayer beads, holding a ringed shakujo staff. |
| Lance | A lightly armoured ashigaru spearman with a headband and topknot, black cuirass, holding a very long yari spear. |
| Pawn | A young ashigaru foot soldier in a conical black jingasa hat and simple black cuirass over plain clothes, holding a short sword. |
| Knight | A riderless armoured war horse with a red saddle cloth and a laurel wreath around its neck, standing square. |
| Rook | A roofed two-wheeled Heian-style war carriage with large spoked wheels, black lacquer and gold fittings, with a pair of large white feathered wings rising from its sides. |
| Dragon King | An eastern dragon coiled upright, long serpentine scaled body, antlers, whiskers, clawed forelegs, wearing a small gold crown. |
| Dragon Horse | A kirin-like dragon horse: a horse's body covered in scales, with dragon horns, a spined mane and a long dragon tail. |
| Promoted silver, lance, pawn | The same character with the armour turned gold. |
| Promoted knight | The same war horse in gold barding. |

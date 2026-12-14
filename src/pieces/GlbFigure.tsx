import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useAnimations, useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { ATTACK_DURATION, attackPhases, now } from './data'
import type { Anim } from './data'
import { Banner, approach } from './parts'
import type { FigureProps } from './Humanoid'
import { MODEL_TUNING } from './models'
import type { ModelFiles, ModelKey } from './models'

const CLIP_MATCH: Record<Anim, RegExp> = {
  idle: /idle|stand|breath/i,
  walk: /walk|run|jog|move/i,
  attack: /attack|slash|strike|swing|thrust|stab|punch|bite/i,
}
const ANIMS: Anim[] = ['idle', 'walk', 'attack']

/**
 * A sculpted character loaded from a .glb file. Skeletal clips are matched to
 * idle / walk / attack by name; any state without a clip (and any unrigged
 * model, such as a chariot) gets a simple whole-body motion instead.
 */
export function GlbFigure({ modelKey, files, side, kanji, promoted, motion }: FigureProps & { modelKey: ModelKey; files: ModelFiles }) {
  const tuning = MODEL_TUNING[modelKey]
  const base = useGLTF(files.base)
  const extraAnims = ANIMS.filter((a) => files.clips[a])
  const extras = useGLTF(extraAnims.map((a) => files.clips[a]!))

  // Each piece gets its own skeleton, scaled to its standing height with feet on the square.
  const { scene, scale, offset } = useMemo(() => {
    const scene = cloneSkinned(base.scene)
    scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true
        o.receiveShadow = true
        o.frustumCulled = false
      }
    })
    // Rigged meshes are measured through their bones, so pose the skeleton first.
    scene.updateMatrixWorld(true)
    scene.traverse((o) => {
      const skinned = o as THREE.SkinnedMesh
      if (skinned.isSkinnedMesh) skinned.computeBoundingBox()
    })
    const box = new THREE.Box3().setFromObject(scene)
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    const scale = tuning.height / (size.y || 1)
    return { scene, scale, offset: new THREE.Vector3(-center.x, -box.min.y, -center.z) }
  }, [base.scene, tuning.height])

  const clips = useMemo(() => {
    const out: THREE.AnimationClip[] = []
    extraAnims.forEach((a, i) => {
      const clip = extras[i]?.animations[0]
      if (clip) { const c = clip.clone(); c.name = a; out.push(c) }
    })
    for (const a of ANIMS) {
      if (out.some((c) => c.name === a)) continue
      const clip = base.animations.find((c) => CLIP_MATCH[a].test(c.name))
      if (clip) { const c = clip.clone(); c.name = a; out.push(c) }
    }
    return out
  }, [base.animations, extras]) // eslint-disable-line react-hooks/exhaustive-deps

  const body = useRef<THREE.Group>(null!)
  const { actions } = useAnimations(clips, body)
  const playing = useRef<Anim | null>(null)

  useEffect(() => {
    const attack = actions.attack
    if (attack) {
      attack.setLoop(THREE.LoopOnce, 1)
      attack.clampWhenFinished = true
      attack.setDuration(ATTACK_DURATION)
    }
    playing.current = null
  }, [actions])

  useFrame((_, dt) => {
    const m = motion.current
    if (playing.current !== m.anim) {
      const next = actions[m.anim] ?? actions.idle
      const prev = playing.current ? actions[playing.current] ?? actions.idle : null
      if (next && next !== prev) {
        next.reset().fadeIn(0.15).play()
        prev?.fadeOut(0.15)
      } else if (next && m.anim === 'attack') {
        next.reset().play()
      }
      playing.current = m.anim
    }

    // Whole-body motion for states the model has no clip for.
    const t = now() - m.t0
    let y = 0, z = 0, pitch = 0
    if (!actions[m.anim]) {
      if (m.anim === 'walk') {
        y = Math.abs(Math.sin(t * 9)) * 0.06
        pitch = 0.08
      } else if (m.anim === 'attack') {
        const { wind, strike } = attackPhases(Math.min(1, t / ATTACK_DURATION))
        z = -0.08 * wind + 0.32 * strike
        y = 0.1 * wind
        pitch = -0.2 * wind + 0.25 * strike
      } else {
        y = Math.sin(t * 1.7) * 0.008
      }
    } else if (m.anim === 'attack') {
      const { strike } = attackPhases(Math.min(1, t / ATTACK_DURATION))
      z = 0.15 * strike
    }
    body.current.position.y = approach(body.current.position.y, y, dt)
    body.current.position.z = approach(body.current.position.z, z, dt, 22)
    body.current.rotation.x = approach(body.current.rotation.x, pitch, dt)
  })

  return (
    <group>
      <group ref={body}>
        <group rotation={[0, tuning.yaw ?? 0, 0]} scale={scale}>
          <primitive object={scene} position={offset} />
        </group>
      </group>
      <group position={[0, 0, -0.3]}>
        <Banner kanji={kanji} side={side} promoted={promoted} height={tuning.height + 0.38} />
      </group>
    </group>
  )
}

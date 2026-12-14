import { useEffect, useMemo, useRef } from 'react'
import { createPortal, useFrame } from '@react-three/fiber'
import { useAnimations, useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { ATTACK_DURATION, PALETTE, attackPhases, now } from './data'
import type { Anim } from './data'
import { Banner, approach } from './parts'
import { WeaponMesh } from './Humanoid'
import type { FigureProps } from './Humanoid'
import { ATTACK_WINDOW, DEFAULT_YAW, MAX_FOOTPRINT, MODEL_TUNING } from './models'
import type { ModelFiles, ModelKey } from './models'
import { teamTexture } from './teamColor'

const CLIP_MATCH: Record<Anim, RegExp> = {
  idle: /idle|stand|breath/i,
  walk: /walk|run|jog|move/i,
  attack: /attack|slash|strike|swing|thrust|stab|punch|bite/i,
}
const ANIMS: Anim[] = ['idle', 'walk', 'attack']
/** Weapons are modelled along +Z; this stands one on end. */
const UPRIGHT = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0))
const V = new THREE.Vector3()
const Q1 = new THREE.Quaternion()
const Q2 = new THREE.Quaternion()

/**
 * Every file a model needs, suspending until all are loaded. The preloader calls this
 * too, so that it warms exactly the cache entries a figure will ask for. That includes
 * the clip list when it is empty, which still suspends the first time it is requested.
 */
export function useModelFiles(files: ModelFiles) {
  const base = useGLTF(files.base)
  const extraAnims = ANIMS.filter((a) => files.clips[a])
  const extras = useGLTF(extraAnims.map((a) => files.clips[a]!))
  return { base, extraAnims, extras }
}

/**
 * A sculpted character loaded from a .glb file. Skeletal clips are matched to
 * idle / walk / attack by name; any state without a clip (and any unrigged
 * model, such as a chariot) gets a simple whole-body motion instead.
 */
export function GlbFigure({ modelKey, files, side, kanji, promoted, motion }: FigureProps & { modelKey: ModelKey; files: ModelFiles }) {
  const tuning = MODEL_TUNING[modelKey]
  const yaw = tuning.yaw ?? DEFAULT_YAW
  const { base, extraAnims, extras } = useModelFiles(files)

  // Each piece gets its own skeleton, scaled to its standing height with feet on the square.
  const { scene, scale, offset, mount } = useMemo(() => {
    const scene = cloneSkinned(base.scene)
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh) {
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.frustumCulled = false
        // Each side gets its own material, with the texture's accents shifted to the team colour.
        const recolour = (m: THREE.Material) => {
          const mat = m.clone() as THREE.MeshStandardMaterial
          if (mat.map) mat.map = teamTexture(mat.map, side)
          return mat
        }
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(recolour) : recolour(mesh.material)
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
    const scale = Math.min(tuning.height / (size.y || 1), MAX_FOOTPRINT / (Math.max(size.x, size.z) || 1))
    // The weapon mount: held across the palm, pointing the way the character faces.
    let mount: { bone: THREE.Object3D; quat: THREE.Quaternion; scale: number } | null = null
    const hand = scene.getObjectByName('R_Hand')
    const forearm = scene.getObjectByName('R_Forearm')
    if (hand && forearm) {
      const h = hand.getWorldPosition(new THREE.Vector3())
      const arm = h.clone().sub(forearm.getWorldPosition(new THREE.Vector3())).normalize()
      const aim = new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw))
      const dir = aim.addScaledVector(arm, -aim.dot(arm)).normalize()
      const world = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir)
      const quat = hand.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world)
      mount = { bone: hand, quat, scale: 1 / (hand.getWorldScale(new THREE.Vector3()).x * scale) }
    }
    return { scene, scale, mount, offset: new THREE.Vector3(-center.x, -box.min.y, -center.z) }
  }, [base.scene, tuning.height, yaw, side])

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
    // Long attack presets are cut down to the strike itself.
    const attack = out.findIndex((c) => c.name === 'attack')
    if (attack >= 0 && out[attack].duration > ATTACK_WINDOW[1]) {
      const fps = 30
      out[attack] = THREE.AnimationUtils.subclip(out[attack], 'attack', ATTACK_WINDOW[0] * fps, ATTACK_WINDOW[1] * fps, fps)
    }
    return out
  }, [base.animations, extras]) // eslint-disable-line react-hooks/exhaustive-deps

  const body = useRef<THREE.Group>(null!)
  // Staffs and naginata stand upright in the hand, and only follow the hand's swing during an attack.
  const upright = tuning.weapon === 'staff' || tuning.weapon === 'naginata'
  const outer = useRef<THREE.Group>(null!)
  const pole = useRef<THREE.Group>(null)
  const swing = useRef(0)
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
        if (next === actions.idle) next.time = Math.random() * next.getClip().duration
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

    if (pole.current && mount) {
      mount.bone.updateWorldMatrix(true, false)
      outer.current.updateWorldMatrix(true, false)
      pole.current.position.copy(outer.current.worldToLocal(mount.bone.getWorldPosition(V)))
      swing.current = approach(swing.current, m.anim === 'attack' ? 1 : 0, dt, 12)
      const held = outer.current.getWorldQuaternion(Q1).invert().multiply(mount.bone.getWorldQuaternion(Q2)).multiply(mount.quat)
      pole.current.quaternion.copy(UPRIGHT).slerp(held, swing.current)
    }
  })

  return (
    <group ref={outer}>
      <group ref={body}>
        <group rotation={[0, yaw, 0]} scale={scale}>
          <primitive object={scene} position={offset} />
        </group>
        {mount && tuning.weapon && !upright &&
          createPortal(
            <group quaternion={mount.quat} scale={mount.scale}>
              <WeaponMesh kind={tuning.weapon} accent={PALETTE[side].accent} />
            </group>,
            mount.bone,
          )}
      </group>
      {mount && tuning.weapon && upright && (
        <group ref={pole}>
          <group position={[0, 0, 0.1]}>
            <WeaponMesh kind={tuning.weapon} accent={PALETTE[side].accent} />
          </group>
        </group>
      )}
      <group position={[0, 0, -0.3]}>
        <Banner kanji={kanji} side={side} promoted={promoted} height={tuning.height + 0.38} />
      </group>
    </group>
  )
}

import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { shadowsLive } from './shadows'

/**
 * A mock-up of a woodblock-print look, done as one pass over the finished frame:
 * flat bands of colour, ink outlines, paper grain, and distance fading into pale mist
 * under a graded sky. The lines of the board are inked in by the same pass.
 *
 * While mounted it takes over drawing the scene. Everything inside the scene's group named
 * CLEAN_GROUP (the pieces, their banners, the lit squares) is left out of the painting and
 * drawn on top of it, untouched, so the game itself stays sharp against the painted country.
 * Each thing is drawn once: the clean group lives on its own layer while this is mounted.
 */
export const CLEAN_GROUP = 'clean'
/** The layer the second, unpainted drawing looks at. */
const CLEAN_LAYER = 1

const FRAGMENT = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 texel;
uniform float near;
uniform float far;
uniform mat4 unproject;
uniform float halfBoard;
varying vec2 vUv;

const vec3 PAPER = vec3(0.93, 0.88, 0.76);
const vec3 INK = vec3(0.13, 0.10, 0.09);
const vec3 INDIGO = vec3(0.16, 0.27, 0.43);

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return 0.5 * noise(p) + 0.3 * noise(p * 2.1) + 0.2 * noise(p * 4.3); }

float rawDepth(vec2 uv) { return texture2D(tDepth, uv).x; }
float distanceAt(vec2 uv) {
  float ndc = rawDepth(uv) * 2.0 - 1.0;
  return 2.0 * near * far / (far + near - ndc * (far - near));
}
vec3 shown(vec3 linear) {
  #ifdef TONE_MAPPING
    linear = toneMapping(linear);
  #endif
  return linearToOutputTexel(vec4(linear, 1.0)).rgb;
}
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

void main() {
  vec2 px = gl_FragCoord.xy;
  // A brush never runs dead straight: push every lookup a little off its pixel.
  vec2 uv = vUv + (vec2(noise(px * 0.035), noise(px * 0.035 + 40.0)) - 0.5) * texel * 3.0;

  // Wash: average a small neighbourhood so fine texture melts into areas of colour.
  vec3 c = vec3(0.0);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += shown(texture2D(tColor, uv + vec2(x, y) * texel * 1.1).rgb);
  c /= 9.0;

  // Flat bands of tone with a soft step between them, as a printer's few blocks would give.
  float l = max(luma(c), 0.001);
  float bands = 5.0;
  float stepped = (floor(l * bands) + smoothstep(0.3, 0.7, fract(l * bands))) / bands;
  c *= mix(1.0, (stepped + 0.06) / l, 0.8);
  // Pigment on paper: slightly muted and warmed.
  c = mix(vec3(luma(c)), c, 0.82);
  c = mix(c, c * PAPER * 1.12, 0.6);

  float d = distanceAt(uv);
  bool sky = rawDepth(uv) > 0.99999;

  // Ink lines where the distance jumps (silhouettes) and where the tone changes sharply.
  vec2 o = texel * 1.3;
  float dl = distanceAt(uv - vec2(o.x, 0.0)), dr = distanceAt(uv + vec2(o.x, 0.0));
  float dd = distanceAt(uv - vec2(0.0, o.y)), du = distanceAt(uv + vec2(0.0, o.y));
  float jump = (abs(dl - d) + abs(dr - d) + abs(dd - d) + abs(du - d)) / min(d, 60.0);
  // A slope seen edge-on changes distance steadily: only a break in that slope is an outline.
  float bend = (abs(dl + dr - 2.0 * d) + abs(dd + du - 2.0 * d)) / min(d, 60.0);
  float line = smoothstep(0.012, 0.035, bend) * smoothstep(0.01, 0.03, jump);
  float ll = luma(texture2D(tColor, uv - vec2(o.x, 0.0)).rgb), lr = luma(texture2D(tColor, uv + vec2(o.x, 0.0)).rgb);
  float ld = luma(texture2D(tColor, uv - vec2(0.0, o.y)).rgb), lu = luma(texture2D(tColor, uv + vec2(0.0, o.y)).rgb);
  line = max(line, 0.35 * smoothstep(0.3, 0.6, abs(ll - lr) + abs(ld - lu)));

  // Mist: the far hills thin out towards bare paper.
  float mist = smoothstep(16.0, 62.0, d);
  c = mix(c, PAPER * vec3(0.97, 0.98, 1.0), mist * 0.82);
  line *= 1.0 - mist * 0.75;

  // The board: every line between squares is brushed in where the flat ground shows, heavier round the edge.
  float grid = 0.0;
  vec4 hp = unproject * vec4(vUv * 2.0 - 1.0, rawDepth(vUv) * 2.0 - 1.0, 1.0);
  vec3 wp = hp.xyz / hp.w;
  if (!sky && abs(wp.y) < 0.06 && max(abs(wp.x), abs(wp.z)) < halfBoard + 0.1) {
    vec2 soft = fwidth(wp.xz) * 1.2;
    vec2 at = wp.xz + (vec2(noise(wp.xz * 2.3), noise(wp.xz * 2.3 + 17.0)) - 0.5) * 0.03;
    vec2 off = abs(fract(at) - 0.5); // squares meet on the half units
    vec2 width = mix(vec2(0.007), vec2(0.02), step(halfBoard - 0.25, abs(at)));
    vec2 stroke = 1.0 - smoothstep(width, width + soft, off);
    float pressure = 0.8 + 0.2 * noise(wp.xz * 6.0);
    grid = max(stroke.x, stroke.y) * pressure * step(max(abs(at.x), abs(at.y)), halfBoard + 0.05);
  }

  if (sky) {
    // Bokashi: a band of indigo wiped along the top of the print, fading down into the paper.
    float band = smoothstep(0.62, 1.0, vUv.y + (fbm(px * 0.004) - 0.5) * 0.08);
    c = mix(PAPER, INDIGO, band * band * 0.9);
    line = 0.0;
  }

  c = mix(c, INK, max(line * 0.82, grid * 0.9));
  // Paper: fibres and blotches show through everything.
  float grain = fbm(px * 0.55) * 0.6 + fbm(px * vec2(0.03, 0.2)) * 0.4;
  c *= 0.9 + 0.14 * grain;
  // The print darkens a touch towards its edges.
  vec2 v = vUv - 0.5;
  c *= 1.0 - 0.28 * dot(v, v);
  gl_FragColor = vec4(c, 1.0);
  // Leave the scenery's depth behind, so what is drawn on top is hidden by whatever stands in front of it.
  gl_FragDepth = rawDepth(vUv);
}
`

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`

export function PaintedLook() {
  const { gl, scene, camera, size, viewport, raycaster } = useThree()
  const pass = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) })
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { tColor: { value: target.texture }, tDepth: { value: target.depthTexture }, texel: { value: new THREE.Vector2() }, near: { value: 0.1 }, far: { value: 1000 }, unproject: { value: new THREE.Matrix4() }, halfBoard: { value: 4.5 } },
      depthFunc: THREE.AlwaysDepth, // always drawn, and writes the depth it carries
    })
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
    quad.frustumCulled = false
    return { target, material, quad, camera: new THREE.Camera(), lights: [] as THREE.Light[], speck: new THREE.WebGLRenderTarget(1, 1) }
  }, [])
  useEffect(() => () => { pass.target.dispose(); pass.speck.dispose(); pass.material.dispose(); pass.quad.geometry.dispose() }, [pass])
  useEffect(() => {
    raycaster.layers.enable(CLEAN_LAYER) // clicks must still find the pieces on their own layer
    return () => {
      raycaster.layers.disable(CLEAN_LAYER)
      scene.getObjectByName(CLEAN_GROUP)?.traverse((o) => o.layers.set(0))
    }
  }, [scene, raycaster])
  useEffect(() => {
    const w = Math.round(size.width * viewport.dpr), h = Math.round(size.height * viewport.dpr)
    pass.target.setSize(w, h)
    pass.material.uniforms.texel.value.set(1 / w, 1 / h)
  }, [pass, size, viewport.dpr])
  // A priority above zero tells the canvas that this component does the drawing.
  useFrame(() => {
    const view = camera as THREE.PerspectiveCamera
    const clean = scene.getObjectByName(CLEAN_GROUP)
    clean?.traverse((o) => o.layers.set(CLEAN_LAYER))
    if (!pass.lights.length) scene.traverse((o) => { if ((o as THREE.Light).isLight) { o.layers.enable(CLEAN_LAYER); pass.lights.push(o as THREE.Light) } })
    const { autoClear } = gl, { autoUpdate } = gl.shadowMap, { mask } = camera.layers

    // Shadows first, and only when something is moving. They need the scenery and the pieces
    // together, and are only redone as part of drawing a view that shows both: so draw that
    // view into a single pixel, which costs next to nothing beyond the shadows themselves.
    gl.shadowMap.autoUpdate = false
    if (shadowsLive()) {
      camera.layers.enable(CLEAN_LAYER)
      gl.shadowMap.needsUpdate = true
      gl.setRenderTarget(pass.speck)
      gl.render(scene, camera)
    }
    gl.shadowMap.needsUpdate = false

    // The scenery alone, painted.
    camera.layers.set(0)
    pass.material.uniforms.near.value = view.near
    pass.material.uniforms.far.value = view.far
    gl.setRenderTarget(pass.target)
    gl.render(scene, camera)
    gl.setRenderTarget(null)
    pass.material.uniforms.unproject.value.multiplyMatrices(view.matrixWorld, view.projectionMatrixInverse)
    gl.render(pass.quad, pass.camera)

    // The clean group over the painting, lit by the same lights.
    if (clean) {
      gl.autoClear = false
      camera.layers.set(CLEAN_LAYER)
      gl.render(scene, camera)
      gl.autoClear = autoClear
    }
    camera.layers.mask = mask
    gl.shadowMap.autoUpdate = autoUpdate
  }, 1)
  return null
}

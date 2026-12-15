import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { shadowsLive } from './shadows'

/**
 * A painted look in the manner of an Edo scroll painted on silk, done as one pass over the
 * finished frame. The silk is the ground of everything, sky included; greens lie on it as
 * washes that thin out to bare silk; light and cast shadow are flattened away; outlines are
 * fine ink; and bands of mist drift across the sky and the far hills. The lines of the board
 * are inked in by the same pass.
 *
 * While mounted it takes over drawing the scene. Everything inside the scene's group named
 * CLEAN_GROUP (the pieces, their banners, the rings and lit squares) is drawn apart from the
 * scenery, on its own layer, and painted with a lighter hand: flat tones, muted pigment and a
 * fine ink outline, but no wash or wobble, so the characters on the banners stay crisp.
 * Each thing is still drawn once.
 */
export const CLEAN_GROUP = 'clean'
/** The layer the second, unpainted drawing looks at. */
const CLEAN_LAYER = 1

const FRAGMENT = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tFig;      // the clean group alone, on a clear ground
uniform sampler2D tFigDepth; // its depth, over the scenery's
uniform vec2 texel;
uniform float near;
uniform float far;
uniform mat4 unproject;
uniform float halfBoard;
varying vec2 vUv;

const vec3 SILK = vec3(0.85, 0.74, 0.55);
const vec3 INK = vec3(0.17, 0.13, 0.10);
const vec3 MALACHITE = vec3(0.36, 0.49, 0.31); // the green of grass and young leaves
const vec3 PINE = vec3(0.13, 0.26, 0.22);      // the blue-green of dense foliage
const vec3 HAZE = vec3(0.46, 0.47, 0.38);      // the grey-green of the mist bands
const vec3 UMBER = vec3(0.56, 0.45, 0.31);

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return 0.5 * noise(p) + 0.3 * noise(p * 2.1) + 0.2 * noise(p * 4.3); }

float rawDepth(vec2 uv) { return texture2D(tDepth, uv).x; }
float toDistance(float depth) {
  float ndc = depth * 2.0 - 1.0;
  return 2.0 * near * far / (far + near - ndc * (far - near));
}
float distanceAt(vec2 uv) { return toDistance(rawDepth(uv)); }
float figDistance(vec2 uv) { return toDistance(texture2D(tFigDepth, uv).x); }
vec3 shown(vec3 linear) {
  #ifdef TONE_MAPPING
    linear = toneMapping(linear);
  #endif
  return linearToOutputTexel(vec4(linear, 1.0)).rgb;
}
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

/** Long horizontal drifts, as the mist bands of a scroll are drawn: 0 where clear, 1 inside a band. */
float drift(vec2 uv, float seed) {
  return smoothstep(0.52, 0.74, fbm(vec2(uv.x * 1.7 + seed, uv.y * 24.0 + seed * 3.0)));
}

void main() {
  vec2 px = gl_FragCoord.xy;
  // A brush never runs dead straight: push every lookup a little off its pixel.
  vec2 uv = vUv + (vec2(noise(px * 0.035), noise(px * 0.035 + 40.0)) - 0.5) * texel * 2.0;

  // Wash: average a small neighbourhood so fine texture melts into areas of colour.
  vec2 w = texel * 1.3;
  vec3 c = shown((texture2D(tColor, uv).rgb * 2.0 + texture2D(tColor, uv + w).rgb + texture2D(tColor, uv - w).rgb
    + texture2D(tColor, uv + vec2(w.x, -w.y)).rgb + texture2D(tColor, uv - vec2(w.x, -w.y)).rgb) / 6.0);

  float d = distanceAt(uv);
  bool sky = rawDepth(uv) > 0.99999;
  vec4 hp = unproject * vec4(vUv * 2.0 - 1.0, rawDepth(vUv) * 2.0 - 1.0, 1.0);
  vec3 wp = hp.xyz / hp.w;

  float l = max(luma(c), 0.001);
  // How much this is grass or foliage rather than earth, cloth or wood.
  float leaf = smoothstep(0.015, 0.09, c.g - max(c.r, c.b));

  // Everything that is not green: local colour laid flat. Light and shade are pulled towards
  // one middle tone, then the pigment is muted and takes the warmth of the silk under it.
  vec3 local = c * (mix(l, 0.5, 0.5) / l);
  local = mix(vec3(luma(local)), local, 0.68);
  local = mix(local, local * SILK * 1.38, 0.75);

  // Greens are a wash over bare silk. Where the scene is dark (under trees, in dense foliage)
  // the pigment is laid thick and turns to pine; in open light it thins away to the silk,
  // in drifts that follow the land and not the lighting.
  float drifts = fbm(wp.xz * 0.21) * 0.65 + fbm(wp.xz * 0.9 + 7.0) * 0.35;
  float pigment = clamp(smoothstep(0.6, 0.24, l) * 0.85 + (drifts - 0.5) * 1.5, 0.0, 1.0);
  vec3 green = mix(SILK, mix(MALACHITE, PINE, smoothstep(0.36, 0.16, l)), pigment);
  c = mix(local, green, leaf);

  // Fine ink lines where the distance jumps (silhouettes) and where the tone changes sharply.
  vec2 o = texel;
  float dl = distanceAt(uv - vec2(o.x, 0.0)), dr = distanceAt(uv + vec2(o.x, 0.0));
  float dd = distanceAt(uv - vec2(0.0, o.y)), du = distanceAt(uv + vec2(0.0, o.y));
  float jump = (abs(dl - d) + abs(dr - d) + abs(dd - d) + abs(du - d)) / min(d, 60.0);
  // A slope seen edge-on changes distance steadily: only a break in that slope is an outline.
  float bend = (abs(dl + dr - 2.0 * d) + abs(dd + du - 2.0 * d)) / min(d, 60.0);
  float line = smoothstep(0.012, 0.035, bend) * smoothstep(0.01, 0.03, jump);
  float ll = luma(texture2D(tColor, uv - vec2(o.x, 0.0)).rgb), lr = luma(texture2D(tColor, uv + vec2(o.x, 0.0)).rgb);
  float ld = luma(texture2D(tColor, uv - vec2(0.0, o.y)).rgb), lu = luma(texture2D(tColor, uv + vec2(0.0, o.y)).rgb);
  line = max(line, 0.25 * smoothstep(0.3, 0.6, abs(ll - lr) + abs(ld - lu)));

  // Distance: the far country thins to bare silk, and bands of mist lie across it.
  float away = smoothstep(14.0, 58.0, d);
  float band = drift(vUv, 0.0) * smoothstep(17.0, 32.0, d);
  float veil = max(away * 0.85, band * 0.9);
  c = mix(c, SILK, veil);
  line *= 1.0 - veil;

  // The board: every line between squares is brushed in where the flat ground shows, heavier round the edge.
  float grid = 0.0;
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
    // The sky is the silk itself, crossed by grey-green bands of mist and deepening to umber at the top.
    c = mix(SILK, HAZE, drift(vUv, 5.0) * 0.4);
    c = mix(c, UMBER, smoothstep(0.7, 1.0, vUv.y) * 0.4);
    line = 0.0;
  }

  c = mix(c, INK, max(line * 0.7, grid * 0.9));

  // The figures: pieces, banners, rings. Their colour arrives already multiplied by its cover.
  vec4 fig = texture2D(tFig, vUv);
  vec2 e = texel;
  float al = texture2D(tFig, vUv - vec2(e.x, 0.0)).a, ar = texture2D(tFig, vUv + vec2(e.x, 0.0)).a;
  float ab = texture2D(tFig, vUv - vec2(0.0, e.y)).a, au = texture2D(tFig, vUv + vec2(0.0, e.y)).a;
  if (fig.a + al + ar + ab + au > 0.004) {
    vec3 f = shown(fig.rgb / max(fig.a, 0.001));
    // Flat tones: four steps of light with a soft edge, pulled towards the middle, in place of modelled shading.
    float fl = max(luma(f), 0.001);
    float tone = (floor(fl * 4.0) + smoothstep(0.35, 0.65, fract(fl * 4.0))) / 4.0;
    f *= mix(1.0, (mix(tone, 0.5, 0.34) + 0.07) / fl, 0.85);
    f = mix(vec3(luma(f)), f, 0.8);
    f = mix(f, f * SILK * 1.38, 0.55);
    c = mix(c, f, fig.a);
    // A fine line round every figure, and inside it wherever one part stands in front of another.
    float outline = smoothstep(0.2, 0.55, max(max(abs(fig.a - al), abs(fig.a - ar)), max(abs(fig.a - ab), abs(fig.a - au))));
    float fd = figDistance(vUv);
    float fdl = figDistance(vUv - vec2(e.x, 0.0)), fdr = figDistance(vUv + vec2(e.x, 0.0));
    float fdb = figDistance(vUv - vec2(0.0, e.y)), fdu = figDistance(vUv + vec2(0.0, e.y));
    float fold = (abs(fdl + fdr - 2.0 * fd) + abs(fdb + fdu - 2.0 * fd)) / fd;
    float inner = smoothstep(0.004, 0.012, fold) * step(0.9, fig.a);
    c = mix(c, INK, max(outline * 0.75, inner * 0.6));
  }
  // Silk: the weave, and the uneven browning of age, show through everything.
  float weave = sin(px.x * 2.1) * sin(px.y * 2.1);
  float age = fbm(px * 0.011) * 0.6 + fbm(px * vec2(0.012, 0.3)) * 0.4;
  c *= 0.93 + 0.025 * weave + 0.11 * age;
  // The scroll darkens and browns a touch towards its edges.
  vec2 v = vUv - 0.5;
  c = mix(c, c * UMBER * 1.5, 0.55 * dot(v, v));
  gl_FragColor = vec4(c, 1.0);
}
`

/** Lays the scenery's depth into the figures' buffer, so the figures are hidden by whatever stands in front of them. */
const PRIME = /* glsl */ `
uniform sampler2D tDepth;
varying vec2 vUv;
void main() { gl_FragColor = vec4(0.0); gl_FragDepth = texture2D(tDepth, vUv).x; }
`

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`

const CLEAR = new THREE.Color()

export function PaintedLook() {
  const { gl, scene, camera, size, viewport, raycaster } = useThree()
  const pass = useMemo(() => {
    const buffer = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) })
    const target = buffer() // the scenery
    const figures = buffer() // the clean group
    const quadGeometry = new THREE.PlaneGeometry(2, 2)
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { tColor: { value: target.texture }, tDepth: { value: target.depthTexture }, tFig: { value: figures.texture }, tFigDepth: { value: figures.depthTexture }, texel: { value: new THREE.Vector2() }, near: { value: 0.1 }, far: { value: 1000 }, unproject: { value: new THREE.Matrix4() }, halfBoard: { value: 4.5 } },
      depthTest: false,
      depthWrite: false,
    })
    const prime = new THREE.Mesh(quadGeometry, new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: PRIME,
      uniforms: { tDepth: { value: target.depthTexture } },
      depthFunc: THREE.AlwaysDepth, // always drawn, and writes the depth it carries
      colorWrite: false,
    }))
    prime.frustumCulled = false
    const quad = new THREE.Mesh(quadGeometry, material)
    quad.frustumCulled = false
    return { target, figures, prime, material, quad, camera: new THREE.Camera(), lights: [] as THREE.Light[], speck: new THREE.WebGLRenderTarget(1, 1) }
  }, [])
  useEffect(() => () => { pass.target.dispose(); pass.figures.dispose(); pass.speck.dispose(); pass.material.dispose(); pass.prime.material.dispose(); pass.quad.geometry.dispose() }, [pass])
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
    pass.figures.setSize(w, h)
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

    // The clean group alone, on a clear ground, behind the scenery's depth and lit by the same lights.
    const alpha = gl.getClearAlpha()
    gl.getClearColor(CLEAR)
    gl.setRenderTarget(pass.figures)
    gl.setClearColor(0x000000, 0)
    gl.clear()
    gl.autoClear = false
    gl.render(pass.prime, pass.camera)
    if (clean) {
      camera.layers.set(CLEAN_LAYER)
      gl.render(scene, camera)
    }
    gl.autoClear = autoClear
    gl.setClearColor(CLEAR, alpha)

    // Both, painted, onto the screen.
    gl.setRenderTarget(null)
    pass.material.uniforms.unproject.value.multiplyMatrices(view.matrixWorld, view.projectionMatrixInverse)
    gl.render(pass.quad, pass.camera)
    camera.layers.mask = mask
    gl.shadowMap.autoUpdate = autoUpdate
  }, 1)
  return null
}

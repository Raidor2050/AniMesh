import { createProgram, createQuadVAO, createFBO, createFBOScaled, resizeFBO, disposeFBO, VERT_SRC } from '../core/WebGL'
import { AudioSnapshot, ShaderDefinition, AudioMapping } from '../utils/types'
import { FeatureGraph, DEFAULT_PROFILE, legacyToRoutes, Route, ParamRanges, MACRO_IDS } from '../mappings/featureGraph'
import { audioDataBridge, useUIStore } from '../state/stores'
import { ProgramCache } from './programCache'
import { createStageState, stepStage } from './stageFx'
import { createPointerState, stepPointer } from './pointerFx'
import { stepAdaptive, createAdaptiveState, AdaptiveState } from './adaptive'

/** Stable id for an audio mapping, shared with the EQ Mapping panel toggle. */
function mappingId(m: AudioMapping): string {
  return `${m.signal}->${m.param}`
}

// Typed locally: lib.dom in this TS version omits the WebGL2 timer-query
// extension interface on some platforms.
interface ExtDisjointTimerQueryWebGL2 {
  QUERY_RESULT_AVAILABLE: number
  QUERY_RESULT: number
  TIME_ELAPSED_EXT: number
}

// Kawase-style bloom blur (D12/D31). Runs on the half-resolution bloom chain
// FBOs: the extract pass downsam-ples the full-res scene while gating to the
// brights (uRadius 0.5 + uThreshold), then three widening passes accumulate the
// glow. uIntensity (from the mapped `bloom` knob) scales the extract only.
const KAWASE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTexture;
uniform vec2 uTexel;
uniform float uRadius;
uniform float uThreshold;
uniform float uIntensity;
out vec4 fragColor;
void main() {
  vec2 o = uTexel * uRadius;
  vec4 c = texture(uTexture, vUv) * 4.0;
  c += texture(uTexture, vUv + vec2( o.x,  o.y));
  c += texture(uTexture, vUv + vec2(-o.x,  o.y));
  c += texture(uTexture, vUv + vec2( o.x, -o.y));
  c += texture(uTexture, vUv + vec2(-o.x, -o.y));
  vec4 acc = c * 0.125;
  float lum = dot(acc.rgb, vec3(0.2126, 0.7152, 0.0722));
  float gate = smoothstep(uThreshold, uThreshold + 0.15, lum);
  fragColor = clamp(acc * gate * uIntensity, 0.0, 2.0);
}`

// Final grade + universal music response. Runs after every shader, so all of
// them share the same camera moves, spectrum ripple, kick punch, shockwave,
// sparks, echo trails and hue-preserving highlight rolloff. uFx (the Motion
// macro) scales the choreography; uReact = 0 under reduced motion.
const COMPOSITE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomStrength;
uniform float uSaturation;
uniform float uBrightness;
uniform float uIntensity;
uniform float uHueShift;
uniform float uZoom;
uniform float uTime;
uniform float uKick;
uniform float uBassLevel;
uniform float uTrebleLevel;
uniform float uEnergy;
uniform float uRingAge;
uniform float uRingAmp;
uniform float uReact;
uniform vec2 uResolution;
uniform sampler2D uLast;
uniform sampler2D uAudio;
uniform float uFx;
uniform float uAngle;
uniform float uSway;
uniform float uMove;
uniform float uMoveAmt;
uniform float uSegments;
uniform float uDrop;
uniform float uTrail;
uniform float uHueDrift;
uniform float uSeed;
// xy position, z hover strength, w hold strength
uniform vec4 uPointer;
// xy position, z age in seconds
uniform vec3 uRipples[4];
out vec4 fragColor;
mat3 hueRotate(float a) {
  float c = cos(a), s = sin(a);
  mat3 m3 = mat3(0.299,0.299,0.299, 0.587,0.587,0.587, 0.114,0.114,0.114);
  mat3 a3 = mat3(0.701,-0.299,-0.300, -0.587,0.413,-0.588, -0.114,-0.114,0.886);
  mat3 b3 = mat3(0.168,-0.328,1.250, 0.330,0.035,-1.050, -0.497,0.292,-0.203);
  return m3 + c*a3 + s*b3;
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
// mirrored repeat, so camera moves never expose an edge
vec2 mirrorUv(vec2 uv) { return 1.0 - abs(1.0 - mod(uv, 2.0)); }
vec2 moveWarp(vec2 q) {
  float r = length(q);
  if (uMove < 1.5) {
    float seg = 6.28318 / max(uSegments, 3.0);
    float a = abs(mod(atan(q.y, q.x) + uSway * 0.5, seg) - seg * 0.5);
    return vec2(cos(a), sin(a)) * r;
  }
  if (uMove < 2.5) return rot((1.0 - smoothstep(0.0, 0.9, r)) * 3.0 * sin(uSway * 1.3)) * q;
  if (uMove < 3.5) return rot(uSway * 0.35) * (abs(rot(uSway * 0.2) * q) - 0.18);
  float t = abs(fract(log(max(r, 0.02)) * 0.9 - uSway * 0.45) * 2.0 - 1.0);
  return q / max(r, 0.02) * (0.08 + 0.44 * t);
}
void main() {
  float fx = uFx * uReact;
  vec2 asp = uResolution / max(min(uResolution.x, uResolution.y), 1.0);
  vec2 p = vUv - 0.5;
  // pointer lens: magnifies and swirls around the cursor or finger
  vec2 sq = p * asp;
  vec2 mp = (uPointer.xy - 0.5) * asp;
  vec2 md = sq - mp;
  float lens = exp(-dot(md, md) * 14.0) * uPointer.z;
  sq = mp + rot(lens * (0.9 + 2.4 * uPointer.w) * uReact) * md * (1.0 - 0.3 * lens * uReact);
  // click / tap ripples push the picture outward
  float ripple = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 rd = sq - (uRipples[i].xy - 0.5) * asp;
    float len = length(rd);
    float rb = (len - uRipples[i].z * 0.9) * 14.0;
    float rw = exp(-rb * rb) * exp(-uRipples[i].z * 2.2) * step(uRipples[i].z, 1.75);
    sq -= rd / max(len, 1e-4) * rw * 0.05 * uReact;
    ripple += rw;
  }
  p = sq / asp;
  // kick punch (zooms inward only, so edges never smear)
  p *= (1.0 - 0.045 * uKick * uReact) / max(uZoom, 1.0);
  // camera: beat-kicked spin and a slow drifting sway
  vec2 q = rot(uAngle * fx) * (p * asp) * (1.0 - 0.06 * fx);
  q += vec2(sin(uSway * 0.9), cos(uSway * 0.7)) * 0.018 * fx;
  // the live spectrum ripples the picture outward from the centre
  float rad = length(q);
  float bin = abs(atan(q.x, q.y)) / 3.14159;
  float spec = texture(uAudio, vec2(0.01 + bin * bin * 0.6, 0.25)).r;
  q *= 1.0 - fx * 0.10 * spec * spec * smoothstep(0.02, 0.4, rad);
  p = q / asp;
  // beat shockwave
  float d = length(q);
  float band = (d - uRingAge * 1.5) * 12.0;
  float wave = exp(-band * band) * uRingAmp * uReact;
  p -= (q / max(d, 1e-4)) / asp * wave * (0.022 + 0.03 * fx);
  vec2 uv = mirrorUv(p + 0.5);
  // chromatic split: highs shimmer, kicks tear
  vec2 off = p * (0.006 * uTrebleLevel + 0.014 * uKick) * uReact;
  vec3 color = vec3(texture(uScene, uv + off).r, texture(uScene, uv).g, texture(uScene, uv - off).b);
  if (any(isnan(color)) || any(isinf(color))) color = vec3(0.0);
  color = max(color, vec3(0.0));
  vec3 bloom = texture(uBloom, uv).rgb;
  // phrase move: kaleidoscope, swirl, mirror quad or tunnel
  float amt = uMoveAmt * min(fx, 1.0);
  if (amt > 0.001) {
    vec2 mv = mirrorUv(moveWarp(p * asp) / asp + 0.5);
    color = mix(color, max(texture(uScene, mv).rgb, vec3(0.0)), amt);
    bloom = mix(bloom, texture(uBloom, mv).rgb, amt);
  }
  color += bloom * uBloomStrength * (0.55 + 0.9 * uKick * uReact + 0.3 * uBassLevel * uReact);
  color += vec3(wave) * 0.10 * (0.3 + color);
  // user grading (sliders and audio routes), applied exactly once
  float exposure = clamp(sqrt(max(uBrightness * uIntensity, 0.0)), 0.0, 1.8);
  color *= exposure * (1.04 + (0.22 * uKick + 0.10 * uEnergy + 0.08 * uTrebleLevel - 0.08) * uReact);
  color = max(hueRotate(uHueShift + uHueDrift * fx) * color, vec3(0.0));
  float gray = dot(color, vec3(0.299, 0.587, 0.114));
  color = max(mix(vec3(gray), color, uSaturation * 1.08), vec3(0.0));
  // hue-preserving shoulder: hot areas keep their colour instead of going white
  float peak = max(color.r, max(color.g, color.b));
  if (peak > 0.72) {
    float mapped = 0.72 + 0.26 * (1.0 - exp(-(peak - 0.72) / 0.6));
    color *= mapped / peak;
  }
  // soft contrast and vignette that opens up on the kick
  color = mix(color, color * color * (3.0 - 2.0 * color), 0.22);
  color *= 1.0 - 0.30 * smoothstep(0.35, 1.05, length(vUv - 0.5) * 1.3) * (1.0 - 0.6 * uKick);
  // light under the pointer and along each ripple
  vec3 touch = 0.55 + 0.45 * cos(uTime * 1.5 + uPointer.x * 4.0 + vec3(0.0, 2.1, 4.2));
  color += touch * (ripple * 0.35 + exp(-dot(md, md) * 60.0) * uPointer.z * (0.10 + 0.25 * uPointer.w));
  // sparks thrown out by each beat
  float age = uRingAge;
  if (fx > 0.0 && age < 0.7 && uRingAmp > 0.01) {
    vec2 sp = (vUv - 0.5) * asp;
    float cell = floor((atan(sp.y, sp.x) / 6.28318 + 0.5) * 48.0);
    float h = fract(sin(cell * 91.7 + uSeed * 13.1) * 43758.5453);
    float h2 = fract(h * 57.31);
    float a = ((cell + 0.2 + 0.6 * h2) / 48.0 - 0.5) * 6.28318;
    vec2 pos = vec2(cos(a), sin(a)) * (0.08 + age * (0.5 + 0.9 * h));
    float spark = exp(-dot(sp - pos, sp - pos) * 26000.0) * step(0.45, h2) * (1.0 - age / 0.7);
    vec3 tint = 0.55 + 0.45 * cos(6.28318 * (h + uHueDrift * 0.15 + vec3(0.0, 0.33, 0.67)));
    color += tint * spark * 1.6 * fx;
  }
  // drop: one tinted bloom of light (rate limited in stageFx)
  color += (0.5 + 0.5 * cos(uHueDrift + vec3(0.0, 2.1, 4.2))) * uDrop * 0.22 * fx * (0.25 + color);
  // echo trails: bright shapes leave rainbow tails that spiral outward.
  // max() never exceeds its inputs, so the feedback cannot blow out.
  if (uTrail > 0.0 && fx > 0.0) {
    vec2 tp = rot(0.012 * sin(uSway) + 0.008) * ((vUv - 0.5) * asp) * (0.975 - 0.02 * uKick);
    vec3 last = texture(uLast, tp / asp + 0.5).rgb;
    last = clamp(hueRotate(0.07) * last, 0.0, 1.0) * uTrail * min(fx, 1.0);
    color = max(color, last - 2.0 / 255.0);
  }
  color += (fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  fragColor = vec4(color, 1.0);
}`

// Dual-source crossfade mixer (D3). `uProgress` is eased (smoothstep) so the
// blend never snaps, and both feeds are full-resolution scene FBOs.
const BLEND_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform float uProgress;
out vec4 fragColor;
void main() {
  vec4 a = texture(uFrom, vUv);
  vec4 b = texture(uTo, vUv);
  fragColor = mix(a, b, uProgress);
}`

const FALLBACK_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform float uTime;
uniform vec2 uResolution;
out vec4 fragColor;
void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5*uResolution) / min(uResolution.x, uResolution.y);
  vec3 col = 0.5 + 0.5*cos(uTime + vec3(0.0, 2.1, 4.2) + uv.xyx * 2.0);
  fragColor = vec4(col, 1.0);
}`

const COMPOSITE_UNIFORMS = [
  'uScene', 'uBloom', 'uBloomStrength', 'uSaturation', 'uBrightness', 'uIntensity', 'uHueShift', 'uZoom',
  'uTime', 'uKick', 'uBassLevel', 'uTrebleLevel', 'uEnergy', 'uRingAge', 'uRingAmp', 'uReact', 'uResolution', 'uLast', 'uAudio', 'uFx', 'uAngle', 'uSway', 'uMove',
  'uMoveAmt', 'uSegments', 'uDrop', 'uTrail', 'uHueDrift', 'uSeed', 'uPointer', 'uRipples[0]',
]

// Audio routes into these are damped for built-in shader mappings: a raw bass
// route could otherwise more than double the zoom on every kick.
const DAMPED_TARGETS: Record<string, number> = { scale: 0.25, distortion: 0.6, intensity: 0.5, brightness: 0.5, hueShift: 0.3 }

function shaderRoutesOf(mappings: AudioMapping[], ranges: ParamRanges): Route[] {
  return legacyToRoutes(mappings.map(m => ({ ...m, amount: m.amount * (DAMPED_TARGETS[m.param] ?? 1) })), ranges, 'shader')
}

// Shader crossfade duration in seconds (D03 spec range is 0.4â€“1.2s).
const CROSSFADE_SECONDS = 0.7

export class Renderer {
  private gl: WebGL2RenderingContext
  private canvas: HTMLCanvasElement
  private program: WebGLProgram | null = null
  private vao: WebGLVertexArrayObject | null = null
  private vaoBuffer: WebGLBuffer | null = null

  private fboA: { framebuffer: WebGLFramebuffer; texture: WebGLTexture } | null = null
  private fboB: { framebuffer: WebGLFramebuffer; texture: WebGLTexture } | null = null
  private fboC: { framebuffer: WebGLFramebuffer; texture: WebGLTexture } | null = null
  // Half-resolution Kawase bloom chain (D12/D31)
  private fboD: { framebuffer: WebGLFramebuffer; texture: WebGLTexture } | null = null
  private fboE: { framebuffer: WebGLFramebuffer; texture: WebGLTexture } | null = null
  private bloomFinalTex: WebGLTexture | null = null

  private bloomProgram: WebGLProgram | null = null
  private compositeProgram: WebGLProgram | null = null
  private blendProgram: WebGLProgram | null = null
  private bloomLocs: { uTexture: WebGLUniformLocation | null; uTexel: WebGLUniformLocation | null; uRadius: WebGLUniformLocation | null; uThreshold: WebGLUniformLocation | null; uIntensity: WebGLUniformLocation | null } | null = null
  private compositeLocs: Record<string, WebGLUniformLocation | null> | null = null
  private blendLocs: { uFrom: WebGLUniformLocation | null; uTo: WebGLUniformLocation | null; uProgress: WebGLUniformLocation | null } | null = null

  private cache!: ProgramCache

  private graph = new FeatureGraph()
  private ranges: ParamRanges = {}
  private customRoutes = { key: '', routes: [] as Route[] }
  private currentShader: ShaderDefinition | null = null
  private uniforms: Map<string, WebGLUniformLocation> = new Map()
  private baseParams: Record<string, number> = {}

  private transition: {
    from: WebGLProgram
    fromUniforms: Map<string, WebGLUniformLocation>
    frac: number
  } | null = null

  // Reduced-motion freeze (D29): uTime is locked to the first frame value.
  private frozenTime: number | null = null

  // Frame feedback (uPrev) and live audio texture (uAudio) for shaders that ask
  private feedbackTex: WebGLTexture | null = null
  private feedbackSize = ''
  private audioTex: WebGLTexture | null = null
  private audioBytes = new Uint8Array(1024)

  private clock: number | null = null
  private stage = createStageState()
  /** written by CanvasLayer's pointer listeners */
  readonly pointer = createPointerState()
  // previous composited frame, for echo trails
  private lastTex: WebGLTexture | null = null
  private lastSize = ''
  private frameDt = 1 / 60
  private react = { kick: 0, bass: 0, treble: 0, energy: 0, ringAge: 10, ringAmp: 0, ringStrength: 0 }

  private dpr = 1
  private width = 0
  private height = 0
  private lastDpr = 1
  private lastW = 0
  private lastH = 0
  private fps = 0
  private frameCount = 0
  private lastFpsTime = 0
  private lastFrameTime = 0
  private hasPostFx = false
  private hasBloom = false

  // Adaptive resolution scaling (D30)
  private adaptive: AdaptiveState = createAdaptiveState()
  private adaptiveScale = 1
  // EXT_disjoint_timer_query GPU timing (D30) — two slots so a result is
  // always readable one frame behind while the next frame is measured.
  private extTiming: ExtDisjointTimerQueryWebGL2 | null = null
  private timingQueries: WebGLQuery[] = []
  private timingQueryIndex = 0
  private timingPending = [false, false]
  private timingActive = false
  private gpuSampleMs = 0
  private frameStartMs = 0

  private lastError: string | null = null

  constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas
    this.gl = gl
    this.cache = new ProgramCache(gl)
    this.graph.setProfile(DEFAULT_PROFILE)

    const quadResult = createQuadVAO(gl)
    if (quadResult) {
      this.vao = quadResult.vao
      this.vaoBuffer = quadResult.buffer
    }

    const w = canvas.width || 1
    const h = canvas.height || 1

    this.fboA = createFBO(gl, w, h)
    this.fboB = createFBO(gl, w, h)
    this.fboC = this.fboA && this.fboB ? createFBO(gl, w, h) : null
    // Half-res bloom chain — separate from the scene FBOs so the blur passes
    // never pay 4× fill rate. Degrades to "no bloom" (composite identity) if it
    // fails to allocate.
    this.fboD = createFBOScaled(gl, w, h, 0.5)
    this.fboE = createFBOScaled(gl, w, h, 0.5)

    if (this.fboA && this.fboB && this.fboC) {
      const bloomProg = createProgram(gl, VERT_SRC, KAWASE_FRAG)
      const compositeProg = createProgram(gl, VERT_SRC, COMPOSITE_FRAG)
      const blendProg = createProgram(gl, VERT_SRC, BLEND_FRAG)
      if (bloomProg && compositeProg && blendProg) {
        this.bloomProgram = bloomProg
        this.compositeProgram = compositeProg
        this.blendProgram = blendProg
        this.bloomLocs = {
          uTexture: gl.getUniformLocation(bloomProg, 'uTexture'),
          uTexel: gl.getUniformLocation(bloomProg, 'uTexel'),
          uRadius: gl.getUniformLocation(bloomProg, 'uRadius'),
          uThreshold: gl.getUniformLocation(bloomProg, 'uThreshold'),
          uIntensity: gl.getUniformLocation(bloomProg, 'uIntensity'),
        }
        this.hasBloom = Boolean(this.fboD && this.fboE && this.bloomLocs)
        this.compositeLocs = {}
        for (const n of COMPOSITE_UNIFORMS) this.compositeLocs[n] = gl.getUniformLocation(compositeProg, n)
        this.blendLocs = {
          uFrom: gl.getUniformLocation(blendProg, 'uFrom'),
          uTo: gl.getUniformLocation(blendProg, 'uTo'),
          uProgress: gl.getUniformLocation(blendProg, 'uProgress'),
        }
        this.hasPostFx = true
      }
    }

    // Boot program = cached fallback so the very first setShader can
    // crossfade in from the safety pattern instead of hard-switching.
    this.program = this.cache.get(VERT_SRC, FALLBACK_FRAG)
    this.uniforms = this.collectUniforms(this.program)

    this.initGpuTiming()
  }

  resize(w: number, h: number, dpr: number) {
    this.width = w
    this.lastW = w
    this.lastH = h
    this.lastDpr = dpr
    this.height = h
    // Cap DPR: 2.0 desktop, 1.5 mobile â€” research-backed for <14ms frame budget
    const isMobile = typeof navigator !== 'undefined' && /Mobi|Android|iPhone/i.test(navigator.userAgent)
    this.dpr = Math.min(dpr, isMobile ? 1.5 : 2.0) * this.adaptiveScale
    const rw = Math.floor(w * this.dpr)
    const rh = Math.floor(h * this.dpr)
    this.canvas.width = rw
    this.canvas.height = rh
    this.canvas.style.width = `${w}px`
    this.canvas.style.height = `${h}px`

    const { gl } = this
    const okA = this.fboA ? resizeFBO(gl, this.fboA, rw, rh) : true
    const okB = this.fboB ? resizeFBO(gl, this.fboB, rw, rh) : true
    const okC = this.fboC ? resizeFBO(gl, this.fboC, rw, rh) : true
    if (!okA || !okB || !okC) {
      // FBO reallocation failed (e.g. texture size exceeded) â€” degrade to
      // direct-to-screen rendering instead of silently binding an incomplete FBO.
      this.hasPostFx = false
      this.transition = null
      if (this.fboA) disposeFBO(gl, this.fboA)
      if (this.fboB) disposeFBO(gl, this.fboB)
      if (this.fboC) disposeFBO(gl, this.fboC)
      this.fboA = null
      this.fboB = null
      this.fboC = null
    }

    // Reallocate the half-res bloom chain in lockstep (still 0.5x of the new
    // resolution). A failure only drops the bloom glow, never the main path.
    const bw = Math.max(1, rw >> 1)
    const bh = Math.max(1, rh >> 1)
    const okD = this.fboD ? resizeFBO(gl, this.fboD, bw, bh) : false
    const okE = this.fboE ? resizeFBO(gl, this.fboE, bw, bh) : false
    if (this.fboD || this.fboE) {
      if (!okD || !okE) {
        if (this.fboD) disposeFBO(gl, this.fboD)
        if (this.fboE) disposeFBO(gl, this.fboE)
        this.fboD = null
        this.fboE = null
      }
      this.hasBloom = Boolean(this.fboD && this.fboE && this.bloomProgram && this.bloomLocs)
    }
  }

  setShader(def: ShaderDefinition) {
    const { gl } = this
    const vert = def.vertex ?? VERT_SRC
    gl.useProgram(null) // predictable linker state between switches
    const prevProgram = this.program // retain across a double-compile failure

    let prog: WebGLProgram | null = null
    let ok = false
    try {
      prog = this.cache.get(vert, def.fragment)
      if (prog) ok = true
    } catch (e) {
      this.lastError = e instanceof Error ? e.message : String(e)
      console.error('Shader compile failed:', e, `(${def.name})`)
    }

    if (!ok) {
      this.lastError = this.lastError ?? 'Shader compile returned null'
      try {
        prog = this.cache.get(VERT_SRC, FALLBACK_FRAG)
      } catch (e2) {
        this.lastError = `${this.lastError}; fallback also failed: ${e2 instanceof Error ? e2.message : String(e2)}`
        console.error('Shader fallback compile failed, retaining previous program:', e2, `(${def.name})`)
      }
      this.currentShader = null
    } else {
      this.currentShader = def
    }

    // A driver that rejects both target and fallback still keeps rendering
    // (previous program stays live) instead of throwing through to React.
    if (!prog) {
      this.lastError = `${this.lastError ?? 'Shader compile failed'}; retained previous program`
      prog = prevProgram
    }

    const prevUniforms = this.uniforms
    this.feedbackSize = '' // next feedback shader starts from a clean frame

    this.program = prog
    this.uniforms = this.collectUniforms(prog)
    this.baseParams = ok ? { ...def.defaults } : {}

    // Queue a crossfade (D3) when the full post pipeline is up. The old
    // program rendering continues with its own scene pass, blending into the
    // new one over CROSSFADE_SECONDS. Program lifetime stays with the cache.
    // Reduced-motion (D29) disables crossfades â€” hard switch, no motion.
    const reducedMotion = useUIStore.getState().reducedMotion
    if (this.hasPostFx && this.fboC && prevProgram && prevProgram !== prog && !reducedMotion) {
      this.transition = { from: prevProgram, fromUniforms: prevUniforms, frac: 0 }
    } else {
      this.transition = null
    }

    // Build param ranges (range-aware route amounts are fractions of these).
    this.ranges = {}
    for (const p of def.params ?? []) {
      if (typeof p.min === 'number' && typeof p.max === 'number') {
        this.ranges[p.id] = [p.min, p.max]
      }
    }
    // Composite/browser names that routes may target but which aren't shader params
    const compositeSpans: [string, [number, number]][] = [
      ['bloom', [0, 1.5]], ['bloomStrength', [0, 1.5]], ['zoom', [0.1, 2]],
      ['uZoom', [0.1, 2]], ['uBass', [0, 1]], ['uMid', [0, 1]], ['uTreble', [0, 1]],
    ]
    for (const [id, span] of compositeSpans) {
      if (!this.ranges[id]) this.ranges[id] = span
    }

    // Per-shader routes (legacy AudioMapping conversion keeps exact parity)
    this.graph.setShaderRoutes(shaderRoutesOf(def.audioMappings ?? [], this.ranges))
    this.graph.setParamRanges(this.ranges)
    this.customRoutes.key = ''
    this.graph.reset()
  }

  getLastError(): string | null { return this.lastError }

  /**
   * Best-effort idle pre-warm (D2/D6): compile adjacent catalog entries into
   * the LRU cache so browsing next/prev is near-instant. A shader this driver
   * rejects is skipped, not fatal — the visible path (setShader) still applies
   * its fallback and the user never sees a crash panel.
   */
  warmShader(def: ShaderDefinition) {
    try {
      this.cache.warm(def.vertex ?? VERT_SRC, def.fragment)
    } catch (e) {
      this.lastError = e instanceof Error ? e.message : String(e)
      console.error('Shader warm failed (skipped):', e, `(${def.name})`)
    }
  }

  /**
   * Has the given shader been pre-compiled already? (perf overlay / QA tooling)
   */
  hasShader(def: ShaderDefinition): boolean {
    return this.cache.has(def.vertex ?? VERT_SRC, def.fragment)
  }

  render(audio: AudioSnapshot, time: number, mouse: [number, number], customMappings?: AudioMapping[], userParams?: Record<string, number>, disabledMappings?: string[]) {
    const { gl, width, height } = this
    if (!this.program || width === 0 || height === 0 || !this.vao) return

    const now = performance.now()
    this.frameStartMs = now
    this.gpuBegin()
    // Clamp dt so decays/animations don't snap after a hidden tab or long stall.
    const dt = this.lastFrameTime > 0 ? Math.min((now - this.lastFrameTime) / 1000, 0.1) : 1 / 60
    this.lastFrameTime = now

    const rw = Math.floor(width * this.dpr)
    const rh = Math.floor(height * this.dpr)
    const res: [number, number] = [rw, rh]
    // Half-resolution bloom chain dims (Kawase runs at 0.5x fill rate).
    const bw = Math.max(1, rw >> 1)
    const bh = Math.max(1, rh >> 1)

    // Reduced motion (D29): freeze uTime (and cancel in-flight crossfades).
    const reducedMotion = useUIStore.getState().reducedMotion
    if (reducedMotion) {
      this.frozenTime = this.frozenTime ?? time
      this.transition = null
    } else {
      this.frozenTime = null
    }
    const renderTime = reducedMotion ? this.frozenTime ?? time : time

    // MacroBar (D26): ref-bridge â†’ graph profile, read every frame (no React).
    const profileMacros = this.graph.getProfile().macros
    for (const id of MACRO_IDS) {
      const v = audioDataBridge.macros[id]
      if (v !== undefined) profileMacros[id] = v
    }

    const mergedBase = userParams ? { ...this.baseParams, ...userParams } : this.baseParams

    // Custom routes (EQ panel) are rebuilt only when the mapping list changes.
    // A disabled mapping id <signal>-><param> drops it from both built-in and
    // custom routes so the user can take that param over manually.
    const mappingKey = `${customMappings?.length ?? 0}:${(disabledMappings ?? []).join(',')}`
    if (mappingKey !== this.customRoutes.key) {
      this.customRoutes.key = mappingKey
      const enabled = (m: AudioMapping) => !disabledMappings?.includes(mappingId(m))
      const builtin = this.currentShader ? (this.currentShader.audioMappings ?? []).filter(enabled) : []
      this.customRoutes.routes = legacyToRoutes((customMappings ?? []).filter(enabled), this.ranges, 'custom')
      this.graph.setShaderRoutes(shaderRoutesOf(builtin, this.ranges))
      this.graph.setCustomRoutes(this.customRoutes.routes)
      // Mute global profile routes for any param the user disabled, so that
      // param is fully manual rather than still shimmed by the global mapper.
      const disabledTargets = new Set<string>()
      for (const d of disabledMappings ?? []) {
        const target = d.split('->')[1]
        if (target) disabledTargets.add(target)
      }
      this.graph.setDisabledTargets(disabledTargets)
    }

    this.graph.setBaseParams(mergedBase)
    const graphOut = this.graph.applySnapshot(audio, dt)
    const mapped: Record<string, number> = { ...mergedBase, ...graphOut }

    stepPointer(this.pointer, dt)
    // a tap kicks every shader's beat response, not just the composite
    if (this.pointer.tapped) {
      this.pointer.tapped = false
      this.react.kick = Math.max(this.react.kick, 0.8)
    }
    this.updateReact(audio, mapped.speed ?? 1, dt, renderTime)
    stepStage(this.stage, audio, dt)
    this.frameDt = dt
    const animTime = reducedMotion ? renderTime : this.clock!
    // With the post pipeline up, grading happens once in the composite and speed
    // is already folded into the clock, so shaders see neutral values.
    const sceneParams = this.hasPostFx
      ? { ...mapped, speed: 1, intensity: 1, brightness: 1, hueShift: 0, saturation: 1 }
      : mapped

    gl.bindVertexArray(this.vao)
    if (this.hasPostFx || this.uniforms.has('uAudio')) this.uploadAudio(audio)

    if (this.hasPostFx && this.fboA && this.fboB && this.fboC && this.bloomProgram && this.blendProgram && this.compositeProgram && this.bloomLocs && this.blendLocs && this.compositeLocs) {
      if (this.transition && this.program && this.transition.from !== this.program) {
        // â”€â”€ Crossfade: dual-scene render (D3) â”€â”€
        const tr = this.transition
        tr.frac = Math.min(1, tr.frac + dt / CROSSFADE_SECONDS)
        const eased = tr.frac * tr.frac * (3.0 - 2.0 * tr.frac)

        // 1. outgoing scene â†’ FBO A
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA.framebuffer)
        gl.viewport(0, 0, rw, rh)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.useProgram(tr.from)
        this.applyUniforms(tr.from, tr.fromUniforms, animTime, audio, sceneParams, res, mouse, 1 - tr.frac)
        this.bindSamplers(tr.fromUniforms, rw, rh)
        gl.drawArrays(gl.TRIANGLES, 0, 6)

        // 2. incoming scene â†’ FBO B
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboB.framebuffer)
        gl.viewport(0, 0, rw, rh)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.useProgram(this.program)
        this.applyUniforms(this.program, this.uniforms, animTime, audio, sceneParams, res, mouse, tr.frac)
        this.bindSamplers(this.uniforms, rw, rh)
        gl.drawArrays(gl.TRIANGLES, 0, 6)
        this.captureFeedback(rw, rh)

        // 3. blend (eased) â†’ FBO C
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboC.framebuffer)
        gl.viewport(0, 0, rw, rh)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.useProgram(this.blendProgram)
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, this.fboA.texture)
        if (this.blendLocs.uFrom) gl.uniform1i(this.blendLocs.uFrom, 0)
        gl.activeTexture(gl.TEXTURE1)
        gl.bindTexture(gl.TEXTURE_2D, this.fboB.texture)
        if (this.blendLocs.uTo) gl.uniform1i(this.blendLocs.uTo, 1)
        if (this.blendLocs.uProgress) gl.uniform1f(this.blendLocs.uProgress, eased)
        gl.drawArrays(gl.TRIANGLES, 0, 6)

        // 4. bloom from the blended scene via the Kawase chain (D12/D31)
        this.runBloomChain(this.fboC.texture, bw, bh, mapped)

        // 5. composite â†’ screen
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.viewport(0, 0, rw, rh)
        gl.clear(gl.COLOR_BUFFER_BIT)
        this.drawComposite(this.fboC.texture, mapped, res, renderTime, reducedMotion)

        gl.activeTexture(gl.TEXTURE0)

        if (tr.frac >= 1) {
          this.transition = null
        }

        // Hint driver: FBO contents consumed, safe to discard tile memory
        const invalidate = [gl.COLOR_ATTACHMENT0]
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA.framebuffer)
        gl.invalidateFramebuffer(gl.FRAMEBUFFER, invalidate)
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboB.framebuffer)
        gl.invalidateFramebuffer(gl.FRAMEBUFFER, invalidate)
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboC.framebuffer)
        gl.invalidateFramebuffer(gl.FRAMEBUFFER, invalidate)
        if (this.fboD) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboD.framebuffer)
          gl.invalidateFramebuffer(gl.FRAMEBUFFER, invalidate)
        }
        if (this.fboE) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboE.framebuffer)
          gl.invalidateFramebuffer(gl.FRAMEBUFFER, invalidate)
        }
      } else {
        this.transition = null
        // Scene pass â†’ FBO A
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA.framebuffer)
        gl.viewport(0, 0, rw, rh)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.useProgram(this.program)
        this.setUniforms(animTime, audio, sceneParams, res, mouse)
        this.bindSamplers(this.uniforms, rw, rh)
        gl.drawArrays(gl.TRIANGLES, 0, 6)
        this.captureFeedback(rw, rh)

        // Kawase bloom chain from the scene (half-res, D12/D31)
        this.runBloomChain(this.fboA.texture, bw, bh, mapped)

        // Composite â†’ screen
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.viewport(0, 0, rw, rh)
        gl.clear(gl.COLOR_BUFFER_BIT)
        this.drawComposite(this.fboA.texture, mapped, res, renderTime, reducedMotion)

        gl.activeTexture(gl.TEXTURE0)

        // Hint driver: FBO contents consumed, safe to discard tile memory
        const invalidate = [gl.COLOR_ATTACHMENT0]
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA.framebuffer)
        gl.invalidateFramebuffer(gl.FRAMEBUFFER, invalidate)
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboB.framebuffer)
        gl.invalidateFramebuffer(gl.FRAMEBUFFER, invalidate)
        if (this.fboD) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboD.framebuffer)
          gl.invalidateFramebuffer(gl.FRAMEBUFFER, invalidate)
        }
        if (this.fboE) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboE.framebuffer)
          gl.invalidateFramebuffer(gl.FRAMEBUFFER, invalidate)
        }
      }
    } else {
      // Direct render to screen (no post-processing / crossfade)
      this.transition = null
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, rw, rh)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.useProgram(this.program)
      this.setUniforms(animTime, audio, sceneParams, res, mouse)
      gl.drawArrays(gl.TRIANGLES, 0, 6)
    }

    gl.bindVertexArray(null)

    this.frameCount++
    if (now - this.lastFpsTime >= 1000) {
      this.fps = this.frameCount
      this.frameCount = 0
      this.lastFpsTime = now
    }

    this.gpuEnd()

    // Adaptive resolution (D30): settle a few frames first so first-frame
    // compile jank never nukes the scale, then let the controller re-gauge.
    if (this.frameCount > 30) {
      const wallMs = now - this.frameStartMs
      this.adaptive = stepAdaptive(this.adaptive, wallMs, this.gpuSampleMs > 0 ? this.gpuSampleMs : undefined, now)
      if (Math.abs(this.adaptive.scale - this.adaptiveScale) > 0.001) {
        this.adaptiveScale = this.adaptive.scale
        this.resize(this.lastW, this.lastH, this.lastDpr)
      }
    }

    // Perf overlay sink (ref-driven DOM, never React state): D12/Agent 4
    audioDataBridge.frameMs = now - this.frameStartMs
    audioDataBridge.gpuMs = this.gpuSampleMs
    audioDataBridge.scale = this.adaptiveScale
    audioDataBridge.resolution = `${rw} x ${rh}`
    audioDataBridge.cacheSize = this.cache.size()
  }

  private drawComposite(scene: WebGLTexture, mapped: Record<string, number>, res: [number, number], time: number, reducedMotion: boolean) {
    const { gl } = this
    const loc = this.compositeLocs!
    const set = (n: string, v: number) => { if (loc[n]) gl.uniform1f(loc[n], v) }
    gl.useProgram(this.compositeProgram)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, scene)
    if (loc.uScene) gl.uniform1i(loc.uScene, 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.hasBloom ? this.bloomFinalTex : null)
    if (loc.uBloom) gl.uniform1i(loc.uBloom, 1)
    if (loc.uResolution) gl.uniform2f(loc.uResolution, res[0], res[1])
    set('uBloomStrength', mapped.bloomStrength ?? 0.6)
    set('uSaturation', Math.max(0, mapped.saturation ?? 1))
    set('uBrightness', Math.max(0, mapped.brightness ?? 1))
    set('uIntensity', Math.max(0, mapped.intensity ?? 1))
    set('uHueShift', mapped.hueShift ?? 0)
    set('uZoom', mapped.zoom ?? 1)
    set('uTime', time)
    set('uKick', this.react.kick)
    set('uBassLevel', this.react.bass)
    set('uTrebleLevel', this.react.treble)
    set('uEnergy', this.react.energy)
    set('uRingAge', this.react.ringAge)
    set('uRingAmp', this.react.ringAmp)
    set('uReact', reducedMotion ? 0 : 1)

    const s = this.stage
    set('uFx', Math.max(0, Math.min(1, audioDataBridge.macros.uMacroMotion ?? 1)))
    set('uAngle', s.angle)
    set('uSway', s.sway)
    set('uMove', s.move)
    set('uMoveAmt', s.moveAmt)
    set('uSegments', s.segments)
    set('uDrop', s.drop)
    set('uHueDrift', s.hue)
    set('uSeed', s.seed % 97)
    const ptr = this.pointer
    if (loc.uPointer) gl.uniform4f(loc.uPointer, ptr.x, ptr.y, ptr.presence, ptr.hold)
    if (loc['uRipples[0]']) gl.uniform3fv(loc['uRipples[0]'], ptr.ripples)

    gl.activeTexture(gl.TEXTURE4)
    const size = `${res[0]}x${res[1]}`
    const fresh = !this.lastTex || this.lastSize !== size
    if (!this.lastTex) this.lastTex = this.makeTexture()
    gl.bindTexture(gl.TEXTURE_2D, this.lastTex)
    if (fresh) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, res[0], res[1], 0, gl.RGB, gl.UNSIGNED_BYTE, null)
      this.lastSize = size
    }
    if (loc.uLast) gl.uniform1i(loc.uLast, 4)
    if (loc.uAudio) gl.uniform1i(loc.uAudio, 3)
    // decay is defined per 60 Hz frame
    set('uTrail', fresh || reducedMotion ? 0 : Math.pow(s.trail, this.frameDt * 60))

    gl.drawArrays(gl.TRIANGLES, 0, 6)
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, res[0], res[1])
    gl.activeTexture(gl.TEXTURE0)
  }

  /**
   * Per-frame musical state shared by every shader: a kick envelope with an
   * audible tail, a beat shockwave, and an integrated animation clock that
   * surges with the music. Integrating (rather than uTime * speed) means a
   * changing speed never makes the picture jump.
   */
  private makeTexture(): WebGLTexture | null {
    const { gl } = this
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return tex
  }

  /** Row 0: spectrum (lower half of the FFT), row 1: waveform. */
  private uploadAudio(audio: AudioSnapshot) {
    const { gl, audioBytes } = this
    for (let i = 0; i < 512; i++) {
      audioBytes[i] = audio.spectrum[i] ?? 0
      audioBytes[512 + i] = Math.max(1, Math.min(255, Math.round(128 + (audio.waveform[i * 2] ?? 0) * 127)))
    }
    gl.activeTexture(gl.TEXTURE3)
    if (!this.audioTex) {
      this.audioTex = this.makeTexture()
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 512, 2, 0, gl.RED, gl.UNSIGNED_BYTE, null)
    }
    gl.bindTexture(gl.TEXTURE_2D, this.audioTex)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 512, 2, gl.RED, gl.UNSIGNED_BYTE, audioBytes)
    gl.activeTexture(gl.TEXTURE0)
  }

  private bindSamplers(unis: Map<string, WebGLUniformLocation>, rw: number, rh: number) {
    const { gl } = this
    const prev = unis.get('uPrev')
    const audio = unis.get('uAudio')
    if (audio) gl.uniform1i(audio, 3)
    if (!prev) return
    gl.activeTexture(gl.TEXTURE2)
    const size = `${rw}x${rh}`
    if (!this.feedbackTex || this.feedbackSize !== size) {
      if (!this.feedbackTex) this.feedbackTex = this.makeTexture()
      gl.bindTexture(gl.TEXTURE_2D, this.feedbackTex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, rw, rh, 0, gl.RGBA, gl.HALF_FLOAT, null)
      this.feedbackSize = size
    }
    gl.bindTexture(gl.TEXTURE_2D, this.feedbackTex)
    gl.uniform1i(prev, 2)
    gl.activeTexture(gl.TEXTURE0)
  }

  /** Copy the just-rendered (still bound) scene so the next frame can read it. */
  private captureFeedback(rw: number, rh: number) {
    const { gl } = this
    if (!this.uniforms.has('uPrev') || !this.feedbackTex) return
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, this.feedbackTex)
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, rw, rh)
    gl.activeTexture(gl.TEXTURE0)
  }

  private updateReact(audio: AudioSnapshot, speed: number, dt: number, time: number) {
    const r = this.react
    const follow = (cur: number, target: number, tau: number) => cur + (target - cur) * (1 - Math.exp(-dt / tau))
    const hit = audio.beatOn ? 0.55 + 0.45 * Math.min(1, audio.bass) : audio.beatIntensity * (0.4 + 0.6 * audio.bass)
    r.kick = Math.max(r.kick * Math.exp(-dt / 0.18), Math.min(1, hit))
    r.bass = follow(r.bass, audio.bass, 0.07)
    r.treble = follow(r.treble, audio.treble, 0.06)
    r.energy = follow(r.energy, audio.volume, 0.25)
    r.ringAge += dt
    if (audio.beatOn && r.ringAge > 0.2) {
      r.ringAge = 0
      r.ringStrength = 0.35 + 0.65 * Math.min(1, audio.bass)
    }
    r.ringAmp = r.ringStrength * Math.exp(-r.ringAge * 3.5)
    if (this.clock === null) this.clock = time
    else this.clock += dt * Math.max(0, speed) * (0.55 + 0.9 * r.energy + 0.5 * r.bass + 1.4 * r.kick + 1.5 * this.pointer.hold)
  }

  private setUniforms(
    time: number,
    audio: AudioSnapshot,
    mapped: Record<string, number>,
    resolution: [number, number],
    mouse: [number, number]
  ) {
    this.applyUniforms(this.program, this.uniforms, time, audio, mapped, resolution, mouse, 1.0)
  }

  /**
   * Kawase blur chain on the half-res bloom FBOs (D12/D31). Extract (downsample
   * + bright gate) → three widening passes. When the chain is unavailable the
   * composite falls back to the scene as its own bloom (identity, no glow).
   */
  private runBloomChain(sceneTex: WebGLTexture, bw: number, bh: number, mapped: Record<string, number>) {
    const { gl } = this
    if (!this.hasBloom || !this.bloomProgram || !this.bloomLocs || !this.fboD || !this.fboE) {
      this.bloomFinalTex = sceneTex
      return
    }
    const bloom = Math.max(0, mapped.bloom ?? 0.55)
    const threshold = Math.max(0.01, mapped.bloomThreshold ?? 0.62)
    // 1. extract brights at half res (radius 0.5, gated)
    this.drawKawase(sceneTex, this.fboD, 0.5, threshold, bloom, bw, bh)
    // 2–4. widen: 1.5 → 3.0 → 6.0 texels, ping-pong D↔E
    this.drawKawase(this.fboD.texture, this.fboE, 1.5, 0, 1, bw, bh)
    this.drawKawase(this.fboE.texture, this.fboD, 3.0, 0, 1, bw, bh)
    this.drawKawase(this.fboD.texture, this.fboE, 6.0, 0, 1, bw, bh)
    this.bloomFinalTex = this.fboE.texture
    gl.bindVertexArray(this.vao)
    gl.activeTexture(gl.TEXTURE0)
  }

  private drawKawase(
    src: WebGLTexture,
    dst: { framebuffer: WebGLFramebuffer; texture: WebGLTexture },
    radius: number,
    threshold: number,
    intensity: number,
    bw: number,
    bh: number
  ) {
    const { gl } = this
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.framebuffer)
    gl.viewport(0, 0, bw, bh)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.useProgram(this.bloomProgram)
    gl.bindVertexArray(this.vao)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, src)
    if (this.bloomLocs!.uTexture) gl.uniform1i(this.bloomLocs!.uTexture, 0)
    if (this.bloomLocs!.uTexel) gl.uniform2f(this.bloomLocs!.uTexel, 1 / bw, 1 / bh)
    if (this.bloomLocs!.uRadius) gl.uniform1f(this.bloomLocs!.uRadius, radius)
    if (this.bloomLocs!.uThreshold) gl.uniform1f(this.bloomLocs!.uThreshold, threshold)
    if (this.bloomLocs!.uIntensity) gl.uniform1f(this.bloomLocs!.uIntensity, intensity)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
  }

  // ——— EXT_disjoint_timer_query GPU timing (D30) ———
  private initGpuTiming() {
    const ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2')
    if (!ext) return
    this.extTiming = ext
    for (let i = 0; i < 2; i++) {
      const q = this.gl.createQuery()
      if (q) this.timingQueries.push(q)
    }
  }

  private gpuBegin() {
    if (!this.extTiming || this.timingQueries.length !== 2) return
    const { gl } = this
    const i = this.timingQueryIndex
    const slot = this.timingQueries[i]
    // A query can only be read after it has been issued; skip while in flight.
    if (this.timingPending[i]) {
      if (!gl.getQueryParameter(slot, gl.QUERY_RESULT_AVAILABLE)) return
      this.gpuSampleMs = (gl.getQueryParameter(slot, gl.QUERY_RESULT) as number) / 1e6
      this.timingPending[i] = false
    }
    gl.beginQuery(this.extTiming.TIME_ELAPSED_EXT, slot)
    this.timingActive = true
  }

  private gpuEnd() {
    if (!this.extTiming || !this.timingActive) return
    this.gl.endQuery(this.extTiming.TIME_ELAPSED_EXT)
    this.timingPending[this.timingQueryIndex] = true
    this.timingActive = false
    this.timingQueryIndex = (this.timingQueryIndex + 1) % 2
  }

  getFrameMs() { return this.frameStartMs > 0 ? performance.now() - this.frameStartMs : 0 }
  getGpuMs() { return this.gpuSampleMs }
  getScale() { return this.adaptiveScale }
  getResolution(): string { return `${Math.floor(this.width * this.dpr)} x ${Math.floor(this.height * this.dpr)}` }
  getCacheSize() { return this.cache.size() }

  private applyUniforms(
    prog: WebGLProgram | null,
    unis: Map<string, WebGLUniformLocation>,
    time: number,
    audio: AudioSnapshot,
    mapped: Record<string, number>,
    resolution: [number, number],
    mouse: [number, number],
    transitionProgress: number
  ) {
    const { gl } = this
    if (!prog) return

    const set = (name: string, ...values: number[]) => {
      const loc = unis.get(name)
      if (!loc) return
      if (values.length === 1) gl.uniform1f(loc, values[0])
      else if (values.length === 2) gl.uniform2f(loc, values[0], values[1])
      else if (values.length === 3) gl.uniform3f(loc, values[0], values[1], values[2])
      else if (values.length === 4) gl.uniform4f(loc, values[0], values[1], values[2], values[3])
    }

    set('uTime', time)
    set('uResolution', resolution[0], resolution[1])
    set('uMouse', mouse[0], mouse[1])
    set('uBass', audio.bass)
    set('uMid', audio.mid)
    set('uTreble', audio.treble)
    set('uVolume', audio.volume)
    set('uBeat', Math.max(audio.beatIntensity, this.react.kick))
    set('uBeatPhase', audio.beatPhase)
    set('uBPM', audio.bpm)
    set('uSub', audio.sub)
    set('uLowMid', audio.lowMid)
    set('uHighMid', audio.highMid)
    set('uSpectralCentroid', audio.spectralCentroid)
    set('uTransitionProgress', transitionProgress)

    for (const [key, value] of Object.entries(mapped)) {
      set(key, value)
    }
  }

  private collectUniforms(prog: WebGLProgram | null): Map<string, WebGLUniformLocation> {
    const m = new Map<string, WebGLUniformLocation>()
    if (!prog) return m
    const { gl } = this
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS) as number
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(prog, i)
      if (info) {
        const loc = gl.getUniformLocation(prog, info.name)
        if (loc) m.set(info.name, loc)
      }
    }
    return m
  }

  getFPS() { return this.fps }
  getCurrentShader() { return this.currentShader }
  dispose() {
    const { gl } = this
    // All shader programs live in the LRU cache (owns lifetime).
    this.cache.dispose()
    if (this.bloomProgram) gl.deleteProgram(this.bloomProgram)
    if (this.compositeProgram) gl.deleteProgram(this.compositeProgram)
    if (this.blendProgram) gl.deleteProgram(this.blendProgram)
    if (this.vao) gl.deleteVertexArray(this.vao)
    if (this.vaoBuffer) gl.deleteBuffer(this.vaoBuffer)
    for (const q of this.timingQueries) gl.deleteQuery(q)
    if (this.feedbackTex) gl.deleteTexture(this.feedbackTex)
    if (this.audioTex) gl.deleteTexture(this.audioTex)
    if (this.lastTex) gl.deleteTexture(this.lastTex)
    this.timingQueries = []
    disposeFBO(gl, this.fboA)
    disposeFBO(gl, this.fboB)
    disposeFBO(gl, this.fboC)
    disposeFBO(gl, this.fboD)
    disposeFBO(gl, this.fboE)
  }
}

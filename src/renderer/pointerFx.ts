/**
 * Mouse / touch state for the composite pass: where the pointer is, how hard it
 * is pressing on the picture, and the ripples left by recent clicks and taps.
 * Pure state, in canvas UV coordinates (origin bottom-left).
 */
export const MAX_RIPPLES = 4
const RIPPLE_SECONDS = 1.8
const IDLE_SECONDS = 2.5
/** How tightly the picture follows the pointer; the lag is about 2 / FOLLOW seconds. */
const FOLLOW = 32

export interface PointerState {
  /** where the pointer really is */
  x: number
  y: number
  /** where the effect is drawn: glides after x/y with no jumps or overshoot */
  sx: number
  sy: number
  vx: number
  vy: number
  down: boolean
  inside: boolean
  still: number
  /** 0..1 strength of the hover lens */
  presence: number
  /** 0..1 how long a press has been held */
  hold: number
  /** x, y, age for each ripple */
  ripples: Float32Array
  next: number
  /** 0..1 kick from a click or tap, with a short attack so it does not snap */
  punch: number
  impulse: number
}

export function createPointerState(): PointerState {
  const ripples = new Float32Array(MAX_RIPPLES * 3)
  for (let i = 0; i < MAX_RIPPLES; i++) ripples[i * 3 + 2] = RIPPLE_SECONDS
  return { x: 0.5, y: 0.5, sx: 0.5, sy: 0.5, vx: 0, vy: 0, down: false, inside: false, still: 0, presence: 0, hold: 0, ripples, next: 0, punch: 0, impulse: 0 }
}

export function movePointer(p: PointerState, x: number, y: number) {
  // nothing on screen yet: appear under the pointer, do not sweep in from the old spot
  if (p.presence < 0.02) {
    p.sx = x
    p.sy = y
    p.vx = 0
    p.vy = 0
  }
  p.x = x
  p.y = y
  p.inside = true
  p.still = 0
}

export function pressPointer(p: PointerState, x: number, y: number) {
  movePointer(p, x, y)
  p.down = true
  p.impulse = 1
  p.ripples.set([x, y, 0], p.next * 3)
  p.next = (p.next + 1) % MAX_RIPPLES
}

/** A lifted finger leaves the screen; a released mouse button keeps hovering. */
export function releasePointer(p: PointerState, stillHovering: boolean) {
  p.down = false
  p.inside = stillHovering
}

/** Mouse interaction switched off: nothing left on screen. */
export function resetPointer(p: PointerState) {
  p.down = false
  p.inside = false
  p.presence = p.hold = p.punch = p.impulse = 0
  for (let i = 2; i < p.ripples.length; i += 3) p.ripples[i] = RIPPLE_SECONDS
}

export function stepPointer(p: PointerState, dt: number) {
  p.still += dt
  const target = p.down ? 1 : p.inside && p.still < IDLE_SECONDS ? 0.6 : 0
  // quick to appear, slow to leave
  p.presence += (target - p.presence) * (1 - Math.exp(-dt / (target > p.presence ? 0.11 : 0.4)))
  // critically damped spring, solved exactly so it feels the same at any frame rate
  const decay = Math.exp(-FOLLOW * dt)
  const dx = p.sx - p.x
  const dy = p.sy - p.y
  const tx = (p.vx + FOLLOW * dx) * dt
  const ty = (p.vy + FOLLOW * dy) * dt
  p.vx = (p.vx - FOLLOW * tx) * decay
  p.vy = (p.vy - FOLLOW * ty) * decay
  p.sx = p.x + (dx + tx) * decay
  p.sy = p.y + (dy + ty) * decay
  p.impulse *= Math.exp(-dt / 0.18)
  p.punch += (p.impulse - p.punch) * (1 - Math.exp(-dt / 0.03))
  p.hold = p.down ? Math.min(1, p.hold + dt / 0.8) : p.hold * Math.exp(-dt / 0.2)
  for (let i = 2; i < p.ripples.length; i += 3) p.ripples[i] = Math.min(RIPPLE_SECONDS, p.ripples[i] + dt)
}

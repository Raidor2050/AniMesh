/**
 * Mouse / touch state for the composite pass: where the pointer is, how hard it
 * is pressing on the picture, and the ripples left by recent clicks and taps.
 * Pure state, in canvas UV coordinates (origin bottom-left).
 */
export const MAX_RIPPLES = 4
const RIPPLE_SECONDS = 1.8
const IDLE_SECONDS = 2.5

export interface PointerState {
  x: number
  y: number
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
  /** set by a new press, consumed by the renderer as a one-off kick */
  tapped: boolean
}

export function createPointerState(): PointerState {
  const ripples = new Float32Array(MAX_RIPPLES * 3)
  for (let i = 0; i < MAX_RIPPLES; i++) ripples[i * 3 + 2] = RIPPLE_SECONDS
  return { x: 0.5, y: 0.5, down: false, inside: false, still: 0, presence: 0, hold: 0, ripples, next: 0, tapped: false }
}

export function movePointer(p: PointerState, x: number, y: number) {
  p.x = x
  p.y = y
  p.inside = true
  p.still = 0
}

export function pressPointer(p: PointerState, x: number, y: number) {
  movePointer(p, x, y)
  p.down = true
  p.tapped = true
  p.ripples.set([x, y, 0], p.next * 3)
  p.next = (p.next + 1) % MAX_RIPPLES
}

/** A lifted finger leaves the screen; a released mouse button keeps hovering. */
export function releasePointer(p: PointerState, stillHovering: boolean) {
  p.down = false
  p.inside = stillHovering
}

export function stepPointer(p: PointerState, dt: number) {
  p.still += dt
  const target = p.down ? 1 : p.inside && p.still < IDLE_SECONDS ? 0.6 : 0
  p.presence += (target - p.presence) * (1 - Math.exp(-dt / 0.15))
  p.hold = p.down ? Math.min(1, p.hold + dt / 0.8) : p.hold * Math.exp(-dt / 0.2)
  for (let i = 2; i < p.ripples.length; i += 3) p.ripples[i] = Math.min(RIPPLE_SECONDS, p.ripples[i] + dt)
}

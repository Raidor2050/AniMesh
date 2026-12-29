/**
 * Choreography for the whole-screen effects layered over every shader: camera
 * spin and sway, beat-phrase "moves", drop detection and echo trails. Pure
 * state so it can be tested without a GL context.
 */
import { AudioSnapshot } from '../utils/types'

/** 1 kaleidoscope, 2 swirl, 3 mirror quad, 4 tunnel */
export const MOVE_COUNT = 4
const BEATS_PER_PHRASE = 16
const MOVE_SECONDS = 2.4
/** Keeps the full-screen flash far below the 3 Hz photosensitivity limit. */
const DROP_COOLDOWN = 4

export interface StageState {
  angle: number
  spinDir: number
  spinVel: number
  sway: number
  beats: number
  move: number
  moveAge: number
  /** 0..1 blend of the current move */
  moveAmt: number
  segments: number
  dropAge: number
  /** 0..1 flash that follows a drop */
  drop: number
  slow: number
  fast: number
  trail: number
  hue: number
  hueTarget: number
  seed: number
}

export function createStageState(): StageState {
  return {
    angle: 0, spinDir: 1, spinVel: 0, sway: 0, beats: 0, move: 0, moveAge: MOVE_SECONDS,
    moveAmt: 0, segments: 6, dropAge: DROP_COOLDOWN, drop: 0, slow: 0, fast: 0, trail: 0,
    hue: 0, hueTarget: 0, seed: 0,
  }
}

function startMove(s: StageState) {
  s.move = (s.move % MOVE_COUNT) + 1
  s.moveAge = 0
  s.segments = [6, 8, 5, 10][s.seed % 4]
}

export function stepStage(s: StageState, audio: AudioSnapshot, dt: number): StageState {
  const ease = (tau: number) => 1 - Math.exp(-dt / tau)
  s.fast += (audio.volume - s.fast) * ease(0.12)
  s.slow += (audio.volume - s.slow) * ease(2.5)
  s.dropAge += dt
  s.moveAge += dt

  const dropped = !audio.silence && s.dropAge >= DROP_COOLDOWN && s.fast - s.slow > 0.16 && s.fast > 0.35

  if (audio.beatOn) {
    s.beats += 1
    s.seed += 1
    s.spinVel = s.spinDir * (0.25 + 0.55 * Math.min(1, audio.bass))
    if (s.beats % 4 === 0) s.spinDir = -s.spinDir
    if (s.beats % BEATS_PER_PHRASE === 0) startMove(s)
    if (s.beats % 16 === 0) s.hueTarget += 0.9
  }
  if (dropped) {
    s.dropAge = 0
    s.spinDir = -s.spinDir
    s.spinVel = s.spinDir * 2.2
    s.hueTarget += 1.4
    startMove(s)
  }

  s.spinVel *= Math.exp(-dt / 0.35)
  s.angle += (s.spinVel + s.spinDir * 0.05 * s.fast) * dt
  s.sway += dt * (0.3 + 1.2 * s.fast)
  s.drop = Math.exp(-s.dropAge / 0.35) * (s.dropAge < DROP_COOLDOWN ? 1 : 0)
  s.hue += (s.hueTarget - s.hue) * ease(0.6)

  // fast attack, slower release, over MOVE_SECONDS
  const u = s.moveAge / MOVE_SECONDS
  s.moveAmt = s.move === 0 || u >= 1 ? 0 : Math.min(1, u / 0.12) * Math.min(1, (1 - u) / 0.45)

  s.trail = audio.silence ? 0.3 : Math.min(0.86, 0.5 + 0.35 * s.fast + 0.2 * s.drop)
  return s
}

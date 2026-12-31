import { describe, it, expect } from 'vitest'
import { createPointerState, movePointer, pressPointer, releasePointer, stepPointer, MAX_RIPPLES } from '../pointerFx'

describe('pointerFx', () => {
  it('records a ripple per tap and recycles the oldest slot', () => {
    const p = createPointerState()
    for (let i = 0; i <= MAX_RIPPLES; i++) pressPointer(p, i / 10, 0.5)
    expect(p.ripples[0]).toBeCloseTo(MAX_RIPPLES / 10)
    expect(p.ripples[2]).toBe(0)
    expect(p.impulse).toBe(1)
  })

  it('builds up while held and fades after a touch lifts', () => {
    const p = createPointerState()
    pressPointer(p, 0.2, 0.8)
    for (let i = 0; i < 60; i++) stepPointer(p, 1 / 60)
    expect(p.hold).toBe(1)
    expect(p.presence).toBeGreaterThan(0.9)
    releasePointer(p, false)
    for (let i = 0; i < 180; i++) stepPointer(p, 1 / 60)
    expect(p.hold).toBeLessThan(0.01)
    expect(p.presence).toBeLessThan(0.01)
  })

  it('glides after the pointer without jumping or overshooting', () => {
    const p = createPointerState()
    movePointer(p, 0.1, 0.5)
    expect(p.sx).toBe(0.1) // first sight: appears there
    for (let i = 0; i < 60; i++) stepPointer(p, 1 / 60)
    movePointer(p, 0.9, 0.5)
    let last = p.sx
    for (let i = 0; i < 60; i++) {
      stepPointer(p, 1 / 60)
      expect(p.sx).toBeGreaterThanOrEqual(last)
      expect(p.sx).toBeLessThanOrEqual(0.9 + 1e-9)
      expect(p.sx - last).toBeLessThan(0.2)
      last = p.sx
    }
    expect(p.sx).toBeCloseTo(0.9, 4)
  })

  it('follows the same path at any frame rate', () => {
    const run = (fps: number) => {
      const p = createPointerState()
      movePointer(p, 0.2, 0.2)
      for (let i = 0; i < fps; i++) stepPointer(p, 1 / fps)
      movePointer(p, 0.8, 0.6)
      for (let i = 0; i < fps / 10; i++) stepPointer(p, 1 / fps)
      return p.sx
    }
    expect(run(30)).toBeCloseTo(run(120), 6)
  })
})

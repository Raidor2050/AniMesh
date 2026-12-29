import { describe, it, expect } from 'vitest'
import { createPointerState, pressPointer, releasePointer, stepPointer, MAX_RIPPLES } from '../pointerFx'

describe('pointerFx', () => {
  it('records a ripple per tap and recycles the oldest slot', () => {
    const p = createPointerState()
    for (let i = 0; i <= MAX_RIPPLES; i++) pressPointer(p, i / 10, 0.5)
    expect(p.ripples[0]).toBeCloseTo(MAX_RIPPLES / 10)
    expect(p.ripples[2]).toBe(0)
    expect(p.tapped).toBe(true)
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
})

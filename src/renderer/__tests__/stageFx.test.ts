import { describe, it, expect } from 'vitest'
import { createStageState, stepStage, MOVE_COUNT } from '../stageFx'
import { AudioSnapshot } from '../../utils/types'

const snap = (p: Partial<AudioSnapshot>) => ({ volume: 0.2, bass: 0.5, beatOn: false, silence: false, ...p }) as AudioSnapshot
const DT = 1 / 60

describe('stageFx', () => {
  it('starts a new move every phrase and cycles through all of them', () => {
    const s = createStageState()
    const seen = new Set<number>()
    for (let beat = 1; beat <= 64; beat++) {
      stepStage(s, snap({ beatOn: true }), DT)
      for (let i = 0; i < 28; i++) stepStage(s, snap({}), DT)
      if (s.move) seen.add(s.move)
    }
    expect(seen.size).toBe(MOVE_COUNT)
  })

  it('never flashes more often than the cooldown, even with pumping volume', () => {
    const s = createStageState()
    let drops = 0
    for (let i = 0; i < 60 * 12; i++) {
      stepStage(s, snap({ volume: i % 30 < 15 ? 0 : 1 }), DT)
      if (s.dropAge === 0) drops++
    }
    expect(drops).toBeLessThanOrEqual(3)
  })

  it('settles down in silence', () => {
    const s = createStageState()
    stepStage(s, snap({ beatOn: true }), DT)
    for (let i = 0; i < 600; i++) stepStage(s, snap({ volume: 0, silence: true }), DT)
    expect(s.moveAmt).toBe(0)
    expect(s.drop).toBeLessThan(0.01)
    expect(Math.abs(s.spinVel)).toBeLessThan(0.001)
    expect(s.trail).toBe(0.3)
  })
})

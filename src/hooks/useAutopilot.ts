import { useEffect } from 'react'
import { useUIStore, useShaderStore, audioDataBridge } from '../state/stores'
import { autopilotNext } from '../state/shaderActions'

/**
 * Changes the visual every N beats, in full screen or when Auto is on. Reads the
 * beat counter through rAF so nothing per-frame goes through React.
 */
export function useAutopilot() {
  const immersive = useUIStore(s => s.immersive)
  const autopilot = useUIStore(s => s.autopilot)
  const beats = useUIStore(s => s.autoCycleBeats)

  const syncedAt = useUIStore(s => s.syncedAt)

  useEffect(() => {
    if (!(immersive || autopilot) || beats === 0) return
    let last = audioDataBridge.snapshot.beatCount
    let since = 0
    let shown = useShaderStore.getState().activeVisual?.id
    let raf = 0
    const loop = () => {
      raf = requestAnimationFrame(loop)
      const b = audioDataBridge.snapshot.beatCount
      if (b === last) return
      last = b
      // a change made by hand restarts the count, so it is not yanked away
      const current = useShaderStore.getState().activeVisual?.id
      if (current !== shown) { shown = current; since = 0 }
      if (++since < beats) return
      since = 0
      autopilotNext()
      shown = useShaderStore.getState().activeVisual?.id
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [immersive, autopilot, beats, syncedAt])
}

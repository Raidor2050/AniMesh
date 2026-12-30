import { useEffect, useRef } from 'react'
import { useUIStore, useShaderStore, useAudioStore, audioDataBridge, BEAT_COUNTS } from '../state/stores'
import { syncPcAudio, hearsPc } from '../audio/syncPcAudio'

/**
 * The beat-synced change picker: how many beats each visual stays on screen.
 * The countdown is written straight to the DOM, never through React state.
 */
export function BeatSync({ className = '' }: { className?: string }) {
  const beats = useUIStore(s => s.autoCycleBeats)
  const running = useUIStore(s => s.autopilot || s.immersive)
  const syncBeats = useUIStore(s => s.syncBeats)
  const live = useAudioStore(s => hearsPc(s.sourceType))
  const syncedAt = useUIStore(s => s.syncedAt)
  const active = running ? beats : 0
  const countRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const el = countRef.current
    if (!el) return
    el.textContent = ''
    if (!active) return
    let start = audioDataBridge.snapshot.beatCount
    let shown = useShaderStore.getState().activeVisual?.id
    const timer = window.setInterval(() => {
      const now = audioDataBridge.snapshot.beatCount
      const visual = useShaderStore.getState().activeVisual?.id
      // a new visual restarts the count, as the autopilot does
      if (visual !== shown || now - start >= active) { start = now; shown = visual }
      el.textContent = String(active - (now - start))
    }, 120)
    return () => window.clearInterval(timer)
  }, [active, syncedAt])

  return (
    <div className={`beat-sync ${className}`} role="group" aria-label="Change visuals every so many beats">
      <span className="beat-label">Beats</span>
      {BEAT_COUNTS.map(n => (
        <button key={n} aria-pressed={active === n} onClick={() => syncBeats(n)} title={n ? `Change every ${n} beats` : 'Do not change automatically'}>
          {n || 'Off'}
        </button>
      ))}
      <span ref={countRef} className="beat-count" title="Beats until the next change" />
      <button
        className={`beat-resync${live ? ' live' : ''}`}
        onClick={syncPcAudio}
        title={live ? 'Following your PC audio. Press to restart the beat count here (S)' : 'Sync the beat changes to your PC audio (S)'}
      >
        {live ? '● PC audio' : 'Sync PC audio'}
      </button>
    </div>
  )
}

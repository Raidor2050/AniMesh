import { useEffect, useRef } from 'react'
import { useUIStore, useShaderStore, audioDataBridge, InspectorTab } from '../state/stores'
import { randomVisual, cycleVisual } from '../state/shaderActions'
import { AudioInitBar } from './AudioInitPanel'
import { Icon, IconName } from './Icon'
import { BeatSync } from './BeatSync'

const TABS: { id: InspectorTab; label: string; icon: IconName }[] = [
  { id: 'tune', label: 'Tune', icon: 'sliders' },
  { id: 'react', label: 'React', icon: 'pulse' },
  { id: 'scope', label: 'Scope', icon: 'wave' },
]

/** Six audio bars, driven straight through the DOM so React never re-renders. */
function Meter() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let raf = 0
    let last = 0
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop)
      if (t - last < 50 || !ref.current) return
      last = t
      const s = audioDataBridge.snapshot
      const levels = [s.sub, s.bass, s.lowMid, s.mid, s.highMid, s.treble]
      const bars = ref.current.children as HTMLCollectionOf<HTMLElement>
      levels.forEach((v, i) => { bars[i].style.transform = `scaleY(${Math.max(0.12, Math.min(1, v))})` })
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <div ref={ref} className="meter" aria-hidden="true">
      <i /><i /><i /><i /><i /><i />
    </div>
  )
}

/** The single control surface: transport, library, inspector tabs, audio. */
export function Dock() {
  const name = useShaderStore(s => s.activeVisual?.name ?? '')
  const isObject = useShaderStore(s => s.activeVisual?.kind === 'svg')
  const browserOpen = useUIStore(s => s.browserOpen)
  const tab = useUIStore(s => s.inspectorTab)
  const toggleBrowser = useUIStore(s => s.toggleBrowser)
  const toggleInspectorTab = useUIStore(s => s.toggleInspectorTab)
  const toggleImmersive = useUIStore(s => s.toggleImmersive)
  const autopilot = useUIStore(s => s.autopilot)
  const toggleAutopilot = useUIStore(s => s.toggleAutopilot)

  return (
    <div className="dock-wrap chrome">
      <BeatSync />
      <nav className="dock" aria-label="Main controls">
        <div className="dock-group">
          <button className="dock-btn" onClick={() => cycleVisual(-1)} aria-label="Previous visual" title="Previous ([)">
            <Icon name="prev" />
          </button>
          <button className="dock-title" data-tour="name" onClick={toggleBrowser} title="Open library (?)">
            {isObject && <span className="tag">OBJ</span>}
            <span>{name}</span>
          </button>
          <button className="dock-btn" onClick={() => cycleVisual(1)} aria-label="Next visual" title="Next (])">
            <Icon name="next" />
          </button>
          <button className="dock-btn" onClick={randomVisual} aria-label="Random visual" title="Random (Space)">
            <Icon name="shuffle" />
          </button>
          <button className="dock-btn" aria-pressed={autopilot} onClick={toggleAutopilot} aria-label="Auto change on the beat" title="Auto: change on the beat (favourites play as a playlist)">
            <span className="auto-label">AUTO</span>
          </button>
        </div>

        <div className="dock-group">
          <button className="dock-btn labelled" data-tour="library" aria-pressed={browserOpen} onClick={toggleBrowser} title="Library (?)">
            <Icon name="grid" /><span>Library</span>
          </button>
          <div className="dock-group" data-tour="inspector">
            {TABS.map(t => (
              <button key={t.id} className="dock-btn labelled" aria-pressed={tab === t.id} onClick={() => toggleInspectorTab(t.id)}>
                <Icon name={t.icon} /><span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="dock-group">
          <Meter />
          <div data-tour="audio">
            <AudioInitBar docked />
          </div>
          <button className="dock-btn" data-tour="fullscreen" onClick={toggleImmersive} aria-label="Fullscreen" title="Fullscreen (F)">
            <Icon name="expand" />
          </button>
        </div>
      </nav>
    </div>
  )
}

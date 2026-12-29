import { useRef } from 'react'
import { audioDataBridge } from '../state/stores'
import { DEFAULT_PROFILE, MACRO_IDS, MacroId } from '../mappings/featureGraph'
import { announce } from '../a11y/announcer'

/**
 * MacroBar (D26) — the five semantic knobs (Energy / Complexity / Motion /
 * Musicality / Atmosphere). Writes straight into the ref bridge; the renderer
 * reads it every frame. Inputs are uncontrolled and the value labels are
 * written straight to the DOM, so dragging never re-renders React.
 */
export function MacroBar() {
  const inputs = useRef<Record<string, HTMLInputElement | null>>({})
  const labels = useRef<Record<string, HTMLOutputElement | null>>({})

  const setMacro = (id: MacroId, v: number) => {
    const value = Math.max(0, Math.min(1, v))
    audioDataBridge.macros[id] = value
    const out = labels.current[id]
    if (out) out.textContent = value.toFixed(2)
  }

  const reset = () => {
    for (const id of MACRO_IDS) {
      setMacro(id, DEFAULT_PROFILE.macros[id] ?? 1)
      const el = inputs.current[id]
      if (el) el.value = String(audioDataBridge.macros[id])
    }
    announce('Macro bar reset')
  }

  return (
    <section className="section" role="group" aria-label="Audio macros">
      <div className="section-head">
        <span>Feel</span>
        <button onClick={reset} aria-label="Reset macros">Reset</button>
      </div>
      {MACRO_IDS.map(id => {
        const def = DEFAULT_PROFILE.macroDefs.find(d => d.id === id)
        const value = audioDataBridge.macros[id] ?? 1
        return (
          <label key={id} className="macro" title={def?.description ?? ''}>
            <span>{def?.label ?? id}</span>
            <input
              ref={el => { inputs.current[id] = el }}
              type="range"
              defaultValue={value}
              min={0}
              max={1}
              step={0.02}
              aria-label={`${def?.label ?? id} macro`}
              onChange={e => setMacro(id, parseFloat(e.target.value))}
            />
            <output ref={el => { labels.current[id] = el }}>{value.toFixed(2)}</output>
          </label>
        )
      })}
    </section>
  )
}

import { useUIStore, InspectorTab } from '../state/stores'
import { ParameterPanel } from './ParameterPanel'
import { EQMappingPanel } from './EQMappingPanel'
import { MacroBar } from './MacroBar'
import { StreamGraph } from './StreamGraph'
import { Icon } from './Icon'

const TABS: { id: InspectorTab; label: string }[] = [
  { id: 'tune', label: 'Tune' },
  { id: 'react', label: 'React' },
  { id: 'scope', label: 'Scope' },
]

/**
 * One docked drawer for everything that used to float over the canvas. Only the
 * open tab is mounted, so hidden panels cost nothing per frame.
 */
export function Inspector() {
  const tab = useUIStore(s => s.inspectorTab)
  const setTab = useUIStore(s => s.setInspectorTab)
  if (!tab) return null
  return (
    <aside className="inspector" aria-label="Inspector">
      <header className="inspector-tabs">
        <div role="tablist">
          {TABS.map(t => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </div>
        <button className="inspector-close" onClick={() => setTab(null)} aria-label="Close inspector" title="Close (P)">
          <Icon name="close" />
        </button>
      </header>
      <div className="inspector-body" role="tabpanel">
        {tab === 'tune' && <ParameterPanel />}
        {tab === 'react' && <><MacroBar /><EQMappingPanel /></>}
        {tab === 'scope' && <StreamGraph />}
      </div>
    </aside>
  )
}

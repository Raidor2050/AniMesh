import { motion } from 'motion/react'
import { useUIStore } from '../state/stores'
import { useSettings, Settings } from '../state/settings'
import { useUpdates } from '../state/updates'
import { isDesktop, DOWNLOAD_URL } from '../desktop'
import { Icon } from './Icon'

const STYLES: { id: Settings['transitionStyle']; label: string }[] = [
  { id: 'melt', label: 'Melt' },
  { id: 'fade', label: 'Crossfade' },
  { id: 'cut', label: 'Cut' },
]
const BEATS = [0, 4, 8, 16, 32] as const

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="set-row">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
    </label>
  )
}

function Updates() {
  const status = useUpdates(s => s.status)
  const autoCheck = useSettings(s => s.autoCheckUpdates)
  const set = useSettings(s => s.set)
  const app = window.animeshDesktop

  if (!isDesktop || !app) {
    return (
      <>
        <p className="set-note">This web version is always the latest; reload the page to get changes. The Windows app hears all your PC sound and updates itself from this menu.</p>
        <div className="set-row">
          <span>Version {__APP_VERSION__}</span>
          <a className="set-action" href={DOWNLOAD_URL}>Get the Windows app</a>
        </div>
      </>
    )
  }

  const message = {
    idle: '',
    checking: 'Checking…',
    latest: 'You have the latest version.',
    available: status.state === 'available' ? `Version ${status.version} is available.` : '',
    downloading: status.state === 'downloading' ? `Downloading… ${status.percent}%` : '',
    ready: status.state === 'ready' ? `Version ${status.version} is ready to install.` : '',
    error: status.state === 'error' ? status.message : '',
  }[status.state]

  return (
    <>
      <div className="set-row">
        <span>Version {__APP_VERSION__}</span>
        {status.state === 'available' && <button className="set-action" onClick={app.downloadUpdate}>Download update</button>}
        {status.state === 'ready' && <button className="set-action" onClick={app.installUpdate}>Restart and install</button>}
        {status.state !== 'available' && status.state !== 'ready' && (
          <button className="set-action" onClick={app.checkForUpdates} disabled={status.state === 'checking' || status.state === 'downloading'}>Check for updates</button>
        )}
      </div>
      {status.state === 'downloading' && <progress className="set-progress" max={100} value={status.percent} />}
      <p className="set-note" role="status">{message}</p>
      <Toggle label="Check for updates on launch" checked={autoCheck} onChange={v => set({ autoCheckUpdates: v })} />
    </>
  )
}

export function SettingsMenu() {
  const close = useUIStore(s => s.toggleSettings)
  const beats = useUIStore(s => s.autoCycleBeats)
  const setBeats = useUIStore(s => s.setAutoCycleBeats)
  const autopilot = useUIStore(s => s.autopilot)
  const toggleAutopilot = useUIStore(s => s.toggleAutopilot)
  const perf = useUIStore(s => s.perfVisible)
  const togglePerf = useUIStore(s => s.togglePerf)
  const { transitionStyle, transitionSeconds, autoListen, set } = useSettings()

  return (
    <motion.div
      className="lib-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      onPointerDown={e => { if (e.target === e.currentTarget) close() }}
    >
      <motion.div
        className="lib settings"
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        initial={{ scale: 0.9, y: 24 }}
        animate={{ scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
      >
        <header className="lib-head">
          <h2>Settings</h2>
          <button className="dock-btn" onClick={close} aria-label="Close settings" title="Close (Esc)" autoFocus>
            <Icon name="close" />
          </button>
        </header>
        <div className="settings-body">
          <h3>Transitions (Space)</h3>
          <div className="set-row">
            <span>Style</span>
            <div className="seg" role="group" aria-label="Transition style">
              {STYLES.map(s => (
                <button key={s.id} aria-pressed={transitionStyle === s.id} onClick={() => set({ transitionStyle: s.id })}>{s.label}</button>
              ))}
            </div>
          </div>
          <label className="set-row">
            <span>Length</span>
            <input type="range" min={0.5} max={6} step={0.5} value={transitionSeconds} disabled={transitionStyle === 'cut'} onChange={e => set({ transitionSeconds: Number(e.target.value) })} />
            <output>{transitionSeconds}s</output>
          </label>

          <h3>Auto change</h3>
          <Toggle label="Change visuals on the beat" checked={autopilot} onChange={toggleAutopilot} />
          <div className="set-row">
            <span>Every</span>
            <div className="seg" role="group" aria-label="Beats between changes">
              {BEATS.map(n => (
                <button key={n} aria-pressed={beats === n} onClick={() => setBeats(n)}>{n || 'Off'}</button>
              ))}
            </div>
          </div>
          <p className="set-note">Counted in beats. Also applies in full screen.</p>

          <h3>General</h3>
          {isDesktop && <Toggle label="Listen to PC sound on launch" checked={autoListen} onChange={v => set({ autoListen: v })} />}
          <Toggle label="Show performance meter" checked={perf} onChange={togglePerf} />

          <h3>Updates</h3>
          <Updates />
        </div>
      </motion.div>
    </motion.div>
  )
}

import { useEffect, useRef } from 'react'
import { useUIStore, audioDataBridge } from '../state/stores'
import { colors, typography, spacing, radii } from '../ui/tokens'
import { BPMControl } from './BPMControl'
import { Icon } from './Icon'
import { useUpdates } from '../state/updates'
import { isDesktop, DOWNLOAD_URL } from '../desktop'

export function TopBar() {
  const toggleBrowser = useUIStore(s => s.toggleBrowser)
  const toggleTutorial = useUIStore(s => s.toggleTutorial)
  const toggleSettings = useUIStore(s => s.toggleSettings)
  const update = useUpdates(s => s.status.state === 'available' || s.status.state === 'ready')
  const fpsRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const interval = setInterval(() => {
      if (fpsRef.current) fpsRef.current.textContent = `${audioDataBridge.fps} fps`
    }, 500)
    return () => clearInterval(interval)
  }, [])

  return (
    <div className="chrome" style={{
      position: 'absolute', top: 0, left: 0, right: 0,
      height: 52, zIndex: 20,
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: `0 ${spacing.scale[4]}px`,
      background: 'linear-gradient(180deg, rgba(0,0,0,0.65) 0%, rgba(0,0,0,0.3) 60%, transparent 100%)',
      pointerEvents: 'none',
    }}>
      {/* Left: Logo + toggle */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, pointerEvents: 'auto' }}>
        <button
          onClick={toggleBrowser}
          style={{
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '4px 8px',
            background: 'transparent',
            border: 'none',
            borderRadius: radii.sm,
            cursor: 'pointer',
            transition: 'background 0.12s ease',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.06)' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}
        >
          <svg width="22" height="22" viewBox="0 0 100 100" style={{
            filter: 'drop-shadow(0 0 6px rgba(99,102,241,0.5))',
          }}>
            <polygon points="50,10 85,75 15,75" fill="none" stroke="#6366F1" strokeWidth="5" strokeLinejoin="round" />
            <polygon points="50,30 68,65 32,65" fill="none" stroke="#818CF8" strokeWidth="4" strokeLinejoin="round" />
          </svg>
          <span style={{
            fontFamily: typography.families.mono,
            fontSize: 13, fontWeight: 700,
            color: colors.text.primary,
            letterSpacing: '-0.03em',
          }}>ANIMESH</span>
        </button>
      </div>

      {/* Right: tempo, frame rate, help */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, pointerEvents: 'auto' }}>
        {!isDesktop && <a className="download-btn" href={DOWNLOAD_URL} title="Download the Windows app">⬇ Windows app</a>}
        <BPMControl />
        <span ref={fpsRef} style={{ fontFamily: typography.families.mono, fontSize: 10, color: colors.text.tertiary, minWidth: 40, textAlign: 'right' }} />
        <button className="dock-btn settings-btn" onClick={toggleSettings} title={update ? 'Settings: update available (,)' : 'Settings (,)'} aria-label="Settings">
          <Icon name="gear" />
          {update && <i className="update-dot" />}
        </button>
        <button className="dock-btn" onClick={toggleTutorial} title="Controls guide (H)" aria-label="Controls guide">?</button>
      </div>
    </div>
  )
}

import { lazy, Suspense, useEffect, useState } from 'react'
import { useUIStore, useShaderStore, useAudioStore } from '../state/stores'
import { BootSequence } from './BootSequence'
import { CanvasLayer } from './CanvasLayer'
import { SvgObjectLayer } from './SvgObjectLayer'
import { TopBar } from './TopBar'
import { AudioInitBar } from './AudioInitPanel'
import { Dock } from './Dock'
import { Inspector } from './Inspector'
import { useIdleChrome } from '../hooks/useIdleChrome'
import { useAutopilot } from '../hooks/useAutopilot'
import { isDesktop } from '../desktop'
import { useSettings } from '../state/settings'
import { syncPcAudio } from '../audio/syncPcAudio'
import '../state/updates'
import { ImmersiveMode } from './ImmersiveMode'
import { Borderless } from './Borderless'
import { A11yAnnouncer } from './A11yAnnouncer'
import { ErrorBoundary } from './ErrorBoundary'
import { PerformanceOverlay } from './PerformanceOverlay'
import { tutorialSeen } from '../state/tutorial'
import { getAudioEngine, connectAudio } from '../audio/audioSingleton'
import { announce } from '../a11y/announcer'
import { randomShader, cycleShader, randomVisual, cycleVisual } from '../state/shaderActions'

// Loaded on first use to keep the first paint light.
const Library = lazy(() => import('./Library').then(m => ({ default: m.Library })))
const ShaderCreator = lazy(() => import('./ShaderCreator').then(m => ({ default: m.ShaderCreator })))
const CommandPalette = lazy(() => import('./CommandPalette').then(m => ({ default: m.CommandPalette })))
const SettingsMenu = lazy(() => import('./SettingsMenu').then(m => ({ default: m.SettingsMenu })))
const TutorialOverlay = lazy(() => import('./TutorialOverlay').then(m => ({ default: m.TutorialOverlay })))

export function App() {
  const browserOpen = useUIStore(s => s.browserOpen)
  const tutorialOpen = useUIStore(s => s.tutorialOpen)
  // stays mounted after first open, so the exit animation and search survive
  const [libraryUsed, setLibraryUsed] = useState(false)
  if (browserOpen && !libraryUsed) setLibraryUsed(true)
  useIdleChrome()
  useAutopilot()
  const bootComplete = useUIStore(s => s.bootComplete)
  const immersive = useUIStore(s => s.immersive)
  const creatorOpen = useUIStore(s => s.creatorOpen)
  const commandPaletteOpen = useUIStore(s => s.commandPaletteOpen)
  const toggleTutorial = useUIStore(s => s.toggleTutorial)
  const settingsOpen = useUIStore(s => s.settingsOpen)
  const borderless = useUIStore(s => s.borderless)

  // Windows app: start listening to the PC without a click
  useEffect(() => {
    if (!bootComplete || !isDesktop) return
    if (useSettings.getState().autoCheckUpdates) window.animeshDesktop?.checkForUpdates()
    if (!useSettings.getState().autoListen) return
    const start = async () => {
      if (await connectAudio('system')) useAudioStore.getState().setSourceType('system')
    }
    window.addEventListener('animesh:autostart', start, { once: true })
    window.animeshDesktop?.ready()
    return () => window.removeEventListener('animesh:autostart', start)
  }, [bootComplete])

  // First-run: show the controls tour once boot sequence completes.
  useEffect(() => {
    if (bootComplete && !tutorialSeen()) {
      toggleTutorial()
    }
  }, [bootComplete, toggleTutorial])

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const store = useUIStore.getState()
      const target = e.target as HTMLElement
      const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA'

      if (e.key === 'Escape') {
        if (store.borderless) store.setBorderless(false)
        else if (store.settingsOpen) store.toggleSettings()
        else if (store.commandPaletteOpen) store.toggleCommandPalette()
        else if (store.creatorOpen) store.toggleCreator()
        else if (store.browserOpen) store.toggleBrowser()
        else if (store.immersive) store.toggleImmersive()
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        store.toggleCommandPalette()
      }
      // Undo (D27): preset/param/shader history
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z') && !isInput) {
        e.preventDefault()
        const had = useShaderStore.getState().history.length > 0
        useShaderStore.getState().undo()
        if (had) announce('Undo applied')
      }
      // Immersive-only shortcuts: arrows shuffle across the FULL visual library
      // (shaders AND SVG pattern objects — Phase-25). Space is handled globally
      // below so it also works in normal mode.
      if (store.immersive && !isInput && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          e.preventDefault()
          cycleVisual(1)
          return
        }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault()
          cycleVisual(-1)
          return
        }
      }
      // Global shortcuts (not in input fields, and not over the settings menu,
      // where Space has to press the focused button)
      if (!isInput && !store.settingsOpen && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === ',') store.toggleSettings()
        if (e.key === 'b') store.setBorderless(!store.borderless)
        if (e.key === 's' && !e.repeat) syncPcAudio()
        // Space: shuffle across shaders AND SVG objects — works in normal and
        // immersive modes (crossfade handled by the renderer transition queue).
        if (e.code === 'Space') {
          if (useAudioStore.getState().bpmMode === 'tap') {
            // Space is reserved for BPM tapping when tap mode is active.
            return
          }
          e.preventDefault()
          if (!e.repeat) randomVisual()
          return
        }
        if (e.key === '?') store.toggleBrowser()
        if (e.key === 'n') store.toggleCreator()
        if (e.key === 'f') store.toggleImmersive()
        if (e.key === 'p') store.toggleInspector()
        // Controls tour (also reopened via the ? button in the top bar)
        if (e.key === 'h') store.toggleTutorial()
        // Perf overlay (D12): ref-driven DOM meter for the frame budget audit
        if (e.key === 'g') store.togglePerf()
        // [ and ] cycle shaders from anywhere
        if (e.key === '[') { e.preventDefault(); cycleShader(-1) }
        if (e.key === ']') { e.preventDefault(); cycleShader(1) }
        if (e.key.toLowerCase() === 'r') { e.preventDefault(); randomShader() }
        if (e.key.toLowerCase() === 'd') {
          e.preventDefault()
          const audio = getAudioEngine()
          if (audio.getSourceType() === 'demo') {
            audio.setSource('none')
          } else {
            audio.setSource('demo')
          }
        }
        if (e.key.toLowerCase() === 't') {
          e.preventDefault()
          const audio = getAudioEngine()
          audio.tap()
        }
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [])

  return (
    <ErrorBoundary panel="root" variant="root">
      <div style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden', background: '#000' }}>
        {!bootComplete && <BootSequence />}
        <ErrorBoundary panel="canvas" variant="panel">
          <CanvasLayer />
          <SvgObjectLayer />
        </ErrorBoundary>
        {borderless ? <Borderless /> : <ImmersiveMode />}
        {bootComplete && !immersive && <TopBar />}
        {bootComplete && !immersive && <Dock />}
        {bootComplete && !immersive && <Inspector />}
        {bootComplete && immersive && !borderless && <AudioInitBar />}
        <Suspense fallback={null}>
          {bootComplete && libraryUsed && !immersive && <Library />}
          {bootComplete && creatorOpen && !immersive && <ShaderCreator />}
          {commandPaletteOpen && <CommandPalette />}
          {bootComplete && settingsOpen && <SettingsMenu />}
          {bootComplete && tutorialOpen && <TutorialOverlay />}
        </Suspense>
        {!borderless && <PerformanceOverlay />}
        <A11yAnnouncer />
      </div>
    </ErrorBoundary>
  )
}

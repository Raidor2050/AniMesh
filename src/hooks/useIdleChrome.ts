import { useEffect } from 'react'
import { useUIStore, useAudioStore } from '../state/stores'

const IDLE_MS = 4000

/**
 * While music plays and nothing is open, fade the chrome after a few idle
 * seconds. Toggles one attribute on <html>, so React never re-renders for it.
 */
export function useIdleChrome() {
  useEffect(() => {
    const root = document.documentElement
    let timer = 0
    const busy = () => {
      const ui = useUIStore.getState()
      return useAudioStore.getState().sourceType === 'none' ||
        Boolean(ui.inspectorTab) || ui.browserOpen || ui.creatorOpen || ui.tutorialOpen || ui.commandPaletteOpen
    }
    const wake = () => {
      delete root.dataset.idle
      window.clearTimeout(timer)
      timer = window.setTimeout(() => { if (!busy()) root.dataset.idle = '' }, IDLE_MS)
    }
    const events = ['pointermove', 'pointerdown', 'keydown'] as const
    events.forEach(e => window.addEventListener(e, wake, { passive: true }))
    const unsubscribe = [useUIStore.subscribe(wake), useAudioStore.subscribe(wake)]
    wake()
    return () => {
      window.clearTimeout(timer)
      delete root.dataset.idle
      events.forEach(e => window.removeEventListener(e, wake))
      unsubscribe.forEach(u => u())
    }
  }, [])
}

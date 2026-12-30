import { useUIStore, useAudioStore } from '../state/stores'
import { setBpmMode } from './audioSingleton'

/** The audio panel listens for this and connects the PC's own sound. */
export const CONNECT_PC_AUDIO = 'animesh:connect-pc-audio'

export const hearsPc = (source: string) => source === 'system' || source === 'device'

/**
 * The Sync button: beat changes follow the PC's audio. Connects it if needed,
 * follows its tempo and starts the beat count from this moment.
 */
export function syncPcAudio() {
  setBpmMode('auto')
  useAudioStore.getState().setBpmMode('auto')
  if (!hearsPc(useAudioStore.getState().sourceType)) {
    // the panel carries the setup help, so it must not be hidden behind Settings
    if (useUIStore.getState().settingsOpen) useUIStore.getState().toggleSettings()
    // dispatched straight from the click: capturing needs the user gesture
    window.dispatchEvent(new Event(CONNECT_PC_AUDIO))
  }
  useUIStore.getState().resync()
}

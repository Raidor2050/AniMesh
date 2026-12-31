import { create } from 'zustand'

/** Preferences that survive a restart. */
export interface Settings {
  transitionStyle: 'melt' | 'fade' | 'cut'
  transitionSeconds: number
  /** the mouse and touch bend the picture */
  mouseInteraction: boolean
  /** Windows app: start listening to the PC as soon as it opens */
  autoListen: boolean
  /** Windows app: look for a new version on launch */
  autoCheckUpdates: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  transitionStyle: 'melt',
  transitionSeconds: 2,
  mouseInteraction: true,
  autoListen: true,
  autoCheckUpdates: true,
}

const KEY = 'animesh-settings'

function load(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export const useSettings = create<Settings & { set: (patch: Partial<Settings>) => void }>((set, get) => ({
  ...load(),
  set: (patch) => {
    set(patch)
    const { set: _, ...values } = get()
    try { localStorage.setItem(KEY, JSON.stringify(values)) } catch {}
  },
}))

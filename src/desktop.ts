/** Where the Windows app's updater is up to. */
export type UpdateStatus =
  | { state: 'idle' | 'checking' | 'latest' }
  | { state: 'available' | 'ready'; version: string }
  | { state: 'downloading'; percent: number }
  | { state: 'error'; message: string }

/** Bridge the Windows app exposes (desktop/preload.cjs); absent in a browser. */
declare global {
  interface Window {
    animeshDesktop?: {
      ready: () => void
      checkForUpdates: () => void
      downloadUpdate: () => void
      installUpdate: () => void
      onUpdate: (listener: (status: UpdateStatus) => void) => void
    }
  }
}

export const isDesktop = typeof window !== 'undefined' && !!window.animeshDesktop

export const DOWNLOAD_URL = 'https://github.com/Raidor2050/AniMesh/releases/latest/download/AniMesh-Setup.exe'

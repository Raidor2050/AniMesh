/** Bridge the Windows app exposes (desktop/preload.cjs); absent in a browser. */
declare global {
  interface Window {
    animeshDesktop?: { ready: () => void }
  }
}

export const isDesktop = typeof window !== 'undefined' && !!window.animeshDesktop

export const DOWNLOAD_URL = 'https://github.com/Raidor2050/AniMesh/releases/latest/download/AniMesh-Setup.exe'

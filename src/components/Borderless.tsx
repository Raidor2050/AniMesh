import { useEffect } from 'react'
import { useUIStore } from '../state/stores'

/** Full screen with nothing on it: no window frame, no controls, no cursor. */
export function Borderless() {
  const setBorderless = useUIStore(s => s.setBorderless)

  useEffect(() => {
    const left = () => { if (!document.fullscreenElement) setBorderless(false) }
    // refused (some phones): the controls are still hidden inside the window
    document.documentElement.requestFullscreen?.()
      .then(() => document.addEventListener('fullscreenchange', left))
      .catch(() => {})

    let timer = 0
    const wake = () => {
      document.body.style.cursor = 'default'
      window.clearTimeout(timer)
      timer = window.setTimeout(() => { document.body.style.cursor = 'none' }, 1500)
    }
    wake()
    window.addEventListener('pointermove', wake)
    return () => {
      document.removeEventListener('fullscreenchange', left)
      window.removeEventListener('pointermove', wake)
      window.clearTimeout(timer)
      document.body.style.cursor = ''
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [setBorderless])

  return <p className="borderless-hint" role="status">Press Esc to bring the controls back</p>
}

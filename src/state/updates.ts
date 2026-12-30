import { create } from 'zustand'
import type { UpdateStatus } from '../desktop'

export const useUpdates = create<{ status: UpdateStatus }>(() => ({ status: { state: 'idle' } }))

if (typeof window !== 'undefined') {
  window.animeshDesktop?.onUpdate(status => useUpdates.setState({ status }))
}

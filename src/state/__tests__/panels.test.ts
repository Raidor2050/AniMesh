import { describe, it, expect, beforeEach } from 'vitest'
import { useUIStore } from '../stores'

describe('inspector', () => {
  beforeEach(() => useUIStore.setState({ inspectorTab: null }))

  it('opens on Tune and closes again', () => {
    useUIStore.getState().toggleInspector()
    expect(useUIStore.getState().inspectorTab).toBe('tune')
    useUIStore.getState().toggleInspector()
    expect(useUIStore.getState().inspectorTab).toBeNull()
  })

  it('switches tabs, and pressing the open tab closes it', () => {
    useUIStore.getState().toggleInspectorTab('react')
    useUIStore.getState().toggleInspectorTab('scope')
    expect(useUIStore.getState().inspectorTab).toBe('scope')
    useUIStore.getState().toggleInspectorTab('scope')
    expect(useUIStore.getState().inspectorTab).toBeNull()
  })
})

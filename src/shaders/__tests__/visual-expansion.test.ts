import { describe, it, expect } from 'vitest'
import { SHADER_LIBRARY } from '../library'
import { SVG_OBJECTS, getSvgCount } from '../../objects/svgObjects'
import { VISUAL_LIBRARY, getVisualById, isSvg, searchVisuals } from '../visualLibrary'
import { CATEGORIES, TIERS } from '../catalog'
import { SvgLayoutKey } from '../../utils/types'

const LAYOUT_KEYS: SvgLayoutKey[] = [
  'rings', 'rose', 'spiro', 'lissajous', 'polarSpectrum', 'radialBars',
  'waveform', 'mandala', 'orbits', 'flowDash', 'grid', 'petals',
]

describe('Phase-25 visual expansion', () => {
  it('SVG object ids are unique and never collide with shader ids', () => {
    const svgIds = SVG_OBJECTS.map(o => o.id)
    expect(new Set(svgIds).size).toBe(svgIds.length)
    const shaderIds = new Set(SHADER_LIBRARY.map(s => s.id))
    for (const id of svgIds) expect(shaderIds.has(id)).toBe(false)
  })

  it('keeps one SVG object per layout', () => {
    expect(getSvgCount()).toBe(12)
    for (const layout of LAYOUT_KEYS) {
      const ofLayout = SVG_OBJECTS.filter(o => o.layout === layout)
      expect(ofLayout.length, layout).toBe(1)
    }
  })

  it('SVG objects carry valid category, tier, layout and mapping metadata', () => {
    for (const o of SVG_OBJECTS) {
      expect(CATEGORIES).toContain(o.category)
      expect(TIERS).toContain(o.performanceTier)
      expect(LAYOUT_KEYS).toContain(o.layout)
      for (const m of o.audioMappings) expect(o.defaults).toHaveProperty(m.param)
      expect(o.defaults).toHaveProperty('count')
    }
  })

  it('lists shaders only, never drawn SVG objects', () => {
    expect(VISUAL_LIBRARY).toEqual(SHADER_LIBRARY)
    expect(getVisualById(SVG_OBJECTS[0].id)).toBeUndefined()
    expect(searchVisuals('svg').some(isSvg)).toBe(false)
  })

})
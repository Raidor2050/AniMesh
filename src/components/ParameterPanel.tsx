import { useShaderStore } from '../state/stores'
import { useState } from 'react'
import { colors, typography, spacing, radii } from '../ui/tokens'
import { ParameterSchema } from '../utils/types'
import { getPresets, ShaderPreset } from '../shaders/heroPresets'
import { announce } from '../a11y/announcer'

function randomizeParams(paramDefs: ParameterSchema[]): Record<string, number> {
  const result: Record<string, number> = {}
  for (const p of paramDefs) {
    const range = p.max - p.min
    const raw = p.min + Math.random() * range
    const snapped = Math.round(raw / p.step) * p.step
    result[p.id] = Math.max(p.min, Math.min(p.max, parseFloat(snapped.toFixed(4))))
  }
  return result
}

const MAIN_PARAMS = ['speed', 'intensity', 'hueShift', 'brightness']

export function ParameterPanel() {
  const activeShader = useShaderStore(s => s.activeShader)
  const params = useShaderStore(s => s.params)
  const setParam = useShaderStore(s => s.setParam)
  const setParams = useShaderStore(s => s.setParams)
  const savedChips = useShaderStore(s => s.savedChips)
  const commitParams = useShaderStore(s => s.commitParams)
  const saveChip = useShaderStore(s => s.saveChip)
  const removeChip = useShaderStore(s => s.removeChip)
  const [savingChip, setSavingChip] = useState(false)
  const [chipName, setChipName] = useState('')

  const [showAll, setShowAll] = useState(false)

  const builtin = activeShader ? getPresets(activeShader.id, activeShader.params.map(p => p.id)) : []
  const chips: ShaderPreset[] = activeShader
    ? [...builtin, ...(savedChips[activeShader.id] ?? [])]
    : []

  const applyPreset = (preset: ShaderPreset) => {
    if (!activeShader) return
    commitParams({ ...activeShader.defaults, ...preset.params })
    announce(`Preset ${preset.name} applied`)
  }

  const confirmSave = () => {
    if (chipName.trim() && activeShader) {
      saveChip(chipName, useShaderStore.getState().params)
    }
    setChipName('')
    setSavingChip(false)
  }

  if (!activeShader) return null

  const paramDefs = activeShader.params
  if (paramDefs.length === 0) return <p className="section">This visual has no parameters.</p>

  // the few controls that change the look most; the rest sit behind "More"
  const mainParams = MAIN_PARAMS.flatMap(id => paramDefs.filter(p => p.id === id))
  const shown = showAll || mainParams.length === 0 ? paramDefs : mainParams
  const audioParams = shown.filter(p => p.group === 'audio')
  const visualParams = shown.filter(p => p.group !== 'audio')

  return (
    <div className="section">
      <div className="section-head">
        <span>Sound and look</span>
        <span style={{ display: 'flex', gap: 12 }}>
          <button onClick={() => setParams(randomizeParams(paramDefs))} aria-label="Randomize parameters">Randomize</button>
          <button onClick={() => setParams({ ...activeShader.defaults })} aria-label="Reset parameters">Reset</button>
        </span>
      </div>
            {/* Preset chips (D27) — instant recall + undo (Ctrl+Z) */}
            {(chips.length > 0 || savingChip) && (
              <div style={{ marginBottom: spacing.scale[4] }}>
                <div style={{
                  fontSize: 9,
                  fontFamily: typography.families.mono,
                  color: colors.text.disabled,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  marginBottom: spacing.scale[2],
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                }}>
                  <span>Presets</span>
                  {!savingChip && (
                    <button
                      onClick={() => setSavingChip(true)}
                      aria-label="Save current parameters as a preset"
                      title="Save preset"
                      style={{
                        background: 'transparent', border: 'none', cursor: 'pointer',
                        color: colors.text.disabled, fontSize: 12, padding: '2px 4px',
                      }}
                    >+ chip</button>
                  )}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {savingChip && (
                    <input
                      autoFocus
                      value={chipName}
                      onChange={e => setChipName(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') confirmSave()
                        if (e.key === 'Escape') setSavingChip(false)
                      }}
                      onBlur={() => { if (!chipName.trim()) setSavingChip(false) }}
                      placeholder="preset name…"
                      aria-label="Preset name"
                      style={{
                        background: colors.surface.primary,
                        border: `1px solid ${colors.surface.secondary}`,
                        color: colors.text.primary,
                        fontFamily: typography.families.mono,
                        fontSize: 10,
                        padding: '4px 7px',
                        borderRadius: radii.sm,
                        width: 90,
                        outline: 'none',
                      }}
                    />
                  )}
                  {chips.map((preset, i) => (
                    <span key={`${preset.name}-${i}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <button
                        onClick={() => applyPreset(preset)}
                        aria-label={`Apply preset ${preset.name}`}
                        title={preset.name}
                        style={{
                          background: colors.accent.subtle,
                          border: 'none',
                          borderRadius: radii.sm,
                          color: preset.custom ? colors.accent.hover : colors.text.secondary,
                          fontFamily: typography.families.mono,
                          fontSize: 10,
                          padding: '4px 8px',
                          cursor: 'pointer',
                        }}
                      >{preset.name}</button>
                      {preset.custom && (
                        <button
                          onClick={() => { if (activeShader) removeChip(activeShader.id, i - builtin.length) }}
                          aria-label={`Delete preset ${preset.name}`}
                          title="Delete preset"
                          style={{
                            background: 'transparent', border: 'none', cursor: 'pointer',
                            color: colors.text.disabled, fontSize: 10, padding: 0,
                          }}
                        >×</button>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Visual params */}
            {visualParams.length > 0 && (
              <div style={{ marginBottom: spacing.scale[4] }}>
                {visualParams.map(param => (
                  <ParamSlider
                    key={param.id}
                    param={param}
                    value={params[param.id] ?? param.default}
                    onChange={v => setParam(param.id, v)}
                  />
                ))}
              </div>
            )}

            {/* Audio-reactive params */}
            {audioParams.length > 0 && (
              <div>
                <div style={{
                  fontSize: 9,
                  fontFamily: typography.families.mono,
                  color: colors.text.disabled,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  marginBottom: spacing.scale[2],
                  display: 'flex', alignItems: 'center', gap: 5,
                }}>
                  <div style={{
                    width: 5, height: 5, borderRadius: '50%',
                    background: colors.accent.primary,
                    boxShadow: `0 0 6px ${colors.accent.glow}`,
                    animation: 'pulse-glow 2s ease-in-out infinite',
                  }} />
                  Audio-Reactive
                </div>
                {audioParams.map(param => (
                  <ParamSlider
                    key={param.id}
                    param={param}
                    value={params[param.id] ?? param.default}
                    onChange={v => setParam(param.id, v)}
                    isAudio
                  />
                ))}
              </div>
            )}
      {mainParams.length > 0 && paramDefs.length > mainParams.length && (
        <button className="param-more" onClick={() => setShowAll(v => !v)} aria-expanded={showAll}>
          {showAll ? 'Fewer controls' : `More controls (${paramDefs.length - mainParams.length})`}
        </button>
      )}
    </div>
  )
}

function ParamSlider({
  param, value, onChange, isAudio = false
}: {
  param: { id: string; label: string; min: number; max: number; default: number; step: number }
  value: number
  onChange: (v: number) => void
  isAudio?: boolean
}) {
  const isAtDefault = Math.abs(value - param.default) < param.step * 0.5

  return (
    <div style={{ marginBottom: spacing.scale[3] }}>
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        marginBottom: 4,
      }}>
        <span
          onDoubleClick={(e) => { e.preventDefault(); onChange(param.default) }}
          style={{
            fontSize: 11,
            color: isAudio ? colors.accent.hover : colors.text.secondary,
            fontFamily: typography.families.sans,
            fontWeight: 500,
            cursor: isAtDefault ? 'default' : 'pointer',
            opacity: isAtDefault ? 1 : 0.9,
          }}
          title="Double-click to reset to default"
        >{param.label}</span>
        <span style={{
          fontSize: 10,
          color: isAtDefault ? colors.text.disabled : colors.accent.primary,
          fontFamily: typography.families.mono,
          fontWeight: 500,
          minWidth: 32, textAlign: 'right',
        }}>{value.toFixed(2)}</span>
      </div>
      <input
        type="range"
        min={param.min}
        max={param.max}
        step={param.step}
        value={value}
        onChange={e => onChange(parseFloat(e.target.value))}
        style={{ width: '100%' }}
      />
    </div>
  )
}

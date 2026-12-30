import { describe, it, expect } from 'vitest'
import { toInputs, preferredInput } from '../devices'

const dev = (deviceId: string, label: string, kind: MediaDeviceKind = 'audioinput') => ({ deviceId, label, kind })

describe('audio input devices', () => {
  const inputs = toInputs([
    dev('default', 'Default - Microphone (USB)'),
    dev('mic', 'Microphone (USB)'),
    dev('mix', 'Stereo Mix (Realtek(R) Audio)'),
    dev('vb', 'CABLE Output (VB-Audio Virtual Cable)'),
    dev('spk', 'Speakers', 'audiooutput'),
  ])

  it('lists real inputs only, PC-sound devices first', () => {
    expect(inputs.map(i => i.id)).toEqual(['mix', 'vb', 'mic'])
  })

  it('picks a loopback device and never falls back to a microphone', () => {
    expect(preferredInput(inputs)?.id).toBe('mix')
    expect(preferredInput(toInputs([dev('mic', 'Microphone')]))).toBeUndefined()
  })
})

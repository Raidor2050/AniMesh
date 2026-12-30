/**
 * Finding an input that carries the computer's own sound, so no screen share is
 * needed: the sound card's loopback ("Stereo Mix") or a virtual audio cable.
 */
const LOOPBACK = /stereo mix|what u hear|wave out|loopback|cable output|voicemeeter|blackhole|soundflower|monitor of/i
const SAVED = 'animesh-input-device'

export interface AudioInput {
  id: string
  label: string
  loopback: boolean
}

export function toInputs(devices: Pick<MediaDeviceInfo, 'kind' | 'deviceId' | 'label'>[]): AudioInput[] {
  return devices
    // "default" and "communications" are aliases of a device already listed
    .filter(d => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications')
    .map((d, i) => ({ id: d.deviceId, label: d.label || `Input ${i + 1}`, loopback: LOOPBACK.test(d.label) }))
    .sort((a, b) => Number(b.loopback) - Number(a.loopback))
}

/** Asks for microphone permission once, because labels are hidden until then. */
export async function listAudioInputs(): Promise<AudioInput[]> {
  const probe = await navigator.mediaDevices.getUserMedia({ audio: true })
  probe.getTracks().forEach(t => t.stop())
  return toInputs(await navigator.mediaDevices.enumerateDevices())
}

/** The input used last time, else the first that looks like PC sound. */
export function preferredInput(inputs: AudioInput[]): AudioInput | undefined {
  let saved: string | null = null
  try { saved = localStorage.getItem(SAVED) } catch {}
  return inputs.find(i => i.id === saved) ?? inputs.find(i => i.loopback)
}

export function rememberInput(id: string) {
  try { localStorage.setItem(SAVED, id) } catch {}
}

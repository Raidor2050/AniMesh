/**
 * Finding an input that carries the computer's own sound, so no screen share is
 * needed: the sound card's loopback ("Stereo Mix") or a virtual audio cable.
 */
const LOOPBACK = /stereo mix|what u hear|wave out|loopback|cable output|voicemeeter|blackhole|soundflower|monitor of/i
// AniMesh listens to the computer, never the room. ("Microsoft" is not a mic.)
const MICROPHONE = /micro(?!soft)|mikro|\bmic\b|webcam|camera|headset/i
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
    .filter(i => i.loopback || !MICROPHONE.test(i.label))
    .sort((a, b) => Number(b.loopback) - Number(a.loopback))
}

/**
 * Browsers hide device names until audio input is allowed, so the first time
 * this opens an input and closes it at once, without listening to it.
 */
export async function listAudioInputs(): Promise<AudioInput[]> {
  let devices = await navigator.mediaDevices.enumerateDevices()
  if (!devices.some(d => d.kind === 'audioinput' && d.label)) {
    const probe = await navigator.mediaDevices.getUserMedia({ audio: true })
    probe.getTracks().forEach(t => t.stop())
    devices = await navigator.mediaDevices.enumerateDevices()
  }
  return toInputs(devices)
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

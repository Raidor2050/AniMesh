import { AudioEngine, AudioSourceType, BPMMode } from '../audio/AudioEngine'
import type { EngineMode } from '../utils/types'

let engine: AudioEngine | null = null

export function getAudioEngine(): AudioEngine {
  if (!engine) engine = new AudioEngine()
  return engine
}

export async function connectAudio(type: AudioSourceType, file?: File, deviceId?: string): Promise<boolean> {
  const eng = getAudioEngine()
  try {
    return await eng.setSource(type, file, deviceId)
  } catch (e) {
    console.warn('Audio connection failed:', e)
    return false
  }
}

export function setBpmMode(mode: BPMMode) {
  getAudioEngine().setBpmMode(mode)
}

export function setManualBpm(bpm: number) {
  getAudioEngine().setManualBpm(bpm)
}

export function getManualBpm(): number {
  return getAudioEngine().getManualBpm()
}

export function tapTempo(): number | null {
  return getAudioEngine().tap()
}

export function getBpmMode(): BPMMode {
  return getAudioEngine().getBpmMode()
}

export function setEngineMode(mode: EngineMode) {
  getAudioEngine().setEngineMode(mode)
}

export function getEngineMode(): EngineMode {
  return getAudioEngine().getEngineMode()
}

export function setOnsetSensitivity(s: number) {
  getAudioEngine().setOnsetSensitivity(s)
}

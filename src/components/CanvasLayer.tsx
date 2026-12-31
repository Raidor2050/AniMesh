import { useRef, useEffect, useState } from 'react'
import { useShaderStore, audioDataBridge } from '../state/stores'
import { initWebGL } from '../core/WebGL'
import { Renderer } from '../renderer/Renderer'
import { movePointer, pressPointer, releasePointer } from '../renderer/pointerFx'
import { SHADER_LIBRARY } from '../shaders/library'
import { SVG_BACKDROP } from '../shaders/visualLibrary'
import { getAudioEngine } from '../audio/audioSingleton'
import { peekRandomVisual } from '../state/shaderActions'
import { useSettings } from '../state/settings'

let warmed: string | null = null

// Idle pre-warm (D2/D6): compile the adjacent catalog entries in the LRU cache
// so browsing next/prev is near-instant (cache hit, no recompile).
function warmNeighbors(renderer: Renderer, around: string) {
  const index = SHADER_LIBRARY.findIndex(s => s.id === around)
  if (index < 0) return
  for (let i = 1; i <= 3; i++) {
    const nextDef = SHADER_LIBRARY[(index + i) % SHADER_LIBRARY.length]
    if (nextDef) renderer.warmShader(nextDef)
  }
}

export function CanvasLayer() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rendererRef = useRef<Renderer | null>(null)
  const mouseRef = useRef<[number, number]>([0, 0])
  const [error, setError] = useState<string | null>(null)

  const activeShader = useShaderStore(s => s.activeShader)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let renderer: Renderer | null = null
    let animFrame = 0
    let disposeListeners: (() => void) | null = null

    const init = () => {
      try {
        const gl = initWebGL(canvas)
        if (!gl) {
          setError('WebGL2 is not supported in this browser')
          return
        }

        renderer = new Renderer(canvas, gl)
        rendererRef.current = renderer
        // Fresh context → stale warm tag must not block the post-restore
        // neighbor pre-warm (Phase 8 context-loss hardening).
        warmed = null

        const resize = () => {
          renderer!.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio)
        }
        resize()
        // dragging a window edge fires many events; one reallocation per frame is enough
        let resizeFrame = 0
        const queueResize = () => {
          if (!resizeFrame) resizeFrame = requestAnimationFrame(() => { resizeFrame = 0; if (renderer) resize() })
        }
        window.addEventListener('resize', queueResize)

        // Store defaults to a random shader; fallback for HMR / edge cases
        const stored = useShaderStore.getState().activeShader
        const fallback = SHADER_LIBRARY[Math.floor(Math.random() * SHADER_LIBRARY.length)] ?? SHADER_LIBRARY[0]
        const current = stored ?? fallback
        if (!stored) useShaderStore.getState().setActiveShader(current)
        renderer.setShader(current)
        warmed = current.id
        // Pre-warm neighbors after the boot frame settles (450ms) — the
        // browser is idle during this window, so compilation is free.
        window.setTimeout(() => {
          if (rendererRef.current && warmed === current.id) warmNeighbors(rendererRef.current, current.id)
        }, 450)

        // Pointer events cover mouse, pen and touch. Only presses that land on
        // the picture itself count, never ones on the controls above it.
        const uv = (e: PointerEvent): [number, number] => [
          e.clientX / window.innerWidth,
          1.0 - e.clientY / window.innerHeight,
        ]
        const handleMove = (e: PointerEvent) => {
          if (!e.isPrimary || !renderer) return
          mouseRef.current = uv(e)
          if (e.target === canvas || renderer.pointer.down) movePointer(renderer.pointer, ...mouseRef.current)
          else renderer.pointer.inside = false
        }
        const handleDown = (e: PointerEvent) => {
          if (!renderer || e.target !== canvas) return
          mouseRef.current = uv(e)
          pressPointer(renderer.pointer, ...mouseRef.current)
        }
        const handleUp = (e: PointerEvent) => {
          if (renderer && e.isPrimary) releasePointer(renderer.pointer, e.pointerType === 'mouse')
        }
        const handleLeave = () => {
          if (renderer) renderer.pointer.inside = false
        }
        window.addEventListener('pointermove', handleMove)
        window.addEventListener('pointerdown', handleDown)
        window.addEventListener('pointerup', handleUp)
        window.addEventListener('pointercancel', handleUp)
        document.documentElement.addEventListener('pointerleave', handleLeave)

        const stop = () => {
          cancelAnimationFrame(animFrame)
          animFrame = 0
          window.removeEventListener('resize', queueResize)
          cancelAnimationFrame(resizeFrame)
          window.removeEventListener('pointermove', handleMove)
          window.removeEventListener('pointerdown', handleDown)
          window.removeEventListener('pointerup', handleUp)
          window.removeEventListener('pointercancel', handleUp)
          document.documentElement.removeEventListener('pointerleave', handleLeave)
          if (renderer) {
            renderer.dispose()
            renderer = null
          }
          rendererRef.current = null
        }

        disposeListeners = stop

        const tick = (timestamp: number) => {
          if (!rendererRef.current) return

          const audio = getAudioEngine()
          const audioSnapshot = audio.tick(timestamp)
          audioDataBridge.snapshot = audioSnapshot

          const visual = useShaderStore.getState().activeVisual
          // SVG pattern objects render on the SVG overlay above; the canvas
          // drops to the ambient backdrop so the vectors read on a living wash.
          const targetShader = visual
            ? (visual.kind === 'svg' ? SVG_BACKDROP : visual)
            : rendererRef.current.getCurrentShader()
          if (targetShader && targetShader !== rendererRef.current.getCurrentShader()) {
            rendererRef.current.setShader(targetShader)
          }

          const customMappings = useShaderStore.getState().customAudioMappings
          const disabledMappings = useShaderStore.getState().disabledMappings
          const userParams = useShaderStore.getState().params
          rendererRef.current.render(audioSnapshot, audioSnapshot.time, mouseRef.current, customMappings, userParams, disabledMappings, timestamp)
          audioDataBridge.fps = rendererRef.current.getFPS()

          animFrame = requestAnimationFrame(tick)
        }
        animFrame = requestAnimationFrame(tick)
      } catch (e) {
        console.error('Renderer init failed:', e)
        setError(`Renderer init failed: ${e instanceof Error ? e.message : String(e)}`)
      }
    }

    init()

    // Recover from GPU resets: on context loss tear the renderer down (the rAF
    // loop stops because rendererRef.current is nulled); on restore rebuild it.
    const handleLost = (e: Event) => {
      e.preventDefault()
      disposeListeners?.()
    }
    const handleRestored = () => {
      init()
    }
    canvas.addEventListener('webglcontextlost', handleLost)
    canvas.addEventListener('webglcontextrestored', handleRestored)

    return () => {
      canvas.removeEventListener('webglcontextlost', handleLost)
      canvas.removeEventListener('webglcontextrestored', handleRestored)
      disposeListeners?.()
    }
  }, [])

  useEffect(() => {
    if (activeShader && rendererRef.current && activeShader !== rendererRef.current.getCurrentShader()) {
      rendererRef.current.setShader(activeShader)
      warmed = activeShader.id
    }
  }, [activeShader])

  // Compiling stalls a frame, so it waits until the blend has finished.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const renderer = rendererRef.current
      if (!renderer || !activeShader) return
      const next = peekRandomVisual()
      if (next && next.kind !== 'svg') renderer.warmShader(next)
      warmNeighbors(renderer, activeShader.id)
    }, useSettings.getState().transitionSeconds * 1000 + 400)
    return () => window.clearTimeout(timer)
  }, [activeShader])

  if (error) {
    return (
      <div style={{
        position: 'absolute', inset: 0, zIndex: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: '#000', color: '#ff4444',
        fontFamily: '"JetBrains Mono", monospace', fontSize: '13px',
        padding: '20px', textAlign: 'center',
      }}>
        {error}
      </div>
    )
  }

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        zIndex: 0,
        // drags play with the visual instead of scrolling or zooming the page
        touchAction: 'none',
      }}
    />
  )
}

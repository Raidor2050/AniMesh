import { useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useShaderStore } from '../state/stores'
import { useSettings } from '../state/settings'
import { SvgObjectDefinition } from '../utils/types'
import { mountSvgObject } from '../objects/svgCore'

/** One mounted object; it keeps animating while it fades out. */
function SvgVisual({ def, seconds }: { def: SvgObjectDefinition; seconds: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => (ref.current ? mountSvgObject(ref.current, def) : undefined), [def])
  return (
    <motion.div
      ref={ref}
      aria-hidden
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: seconds, ease: 'easeInOut' }}
      style={{ position: 'absolute', inset: 0, zIndex: 1, pointerEvents: 'none', overflow: 'hidden' }}
    />
  )
}

/**
 * Renders the active SVG pattern object above the WebGL canvas. The mount
 * lifecycle is owned by svgCore (which writes attributes via rAF + the audio
 * bridge — zero React churn per AGENTS rules).
 */
export function SvgObjectLayer() {
  const activeVisual = useShaderStore(s => s.activeVisual)
  const seconds = useSettings(s => (s.transitionStyle === 'cut' ? 0 : s.transitionSeconds))
  return (
    <AnimatePresence>
      {activeVisual?.kind === 'svg' && (
        <SvgVisual key={activeVisual.id} def={activeVisual as SvgObjectDefinition} seconds={seconds} />
      )}
    </AnimatePresence>
  )
}

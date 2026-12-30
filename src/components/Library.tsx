import { useState, useMemo, useEffect, useRef } from 'react'
import type { CSSProperties } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { useUIStore, useShaderStore } from '../state/stores'
import { ShaderCategory, Visual, CATEGORY_LABELS } from '../utils/types'
import { VISUAL_LIBRARY, searchVisuals, onlyShaders, getVisualById } from '../shaders/visualLibrary'
import { LayoutGlyph } from '../objects/LayoutGlyph'
import { useShaderPreview, requestPreviews } from '../hooks/useShaderPreview'
import { Icon } from './Icon'

const CATEGORIES: (ShaderCategory | 'favorites' | 'recent' | 'objects')[] = [
  'favorites', 'recent', 'objects', 'fractals', 'vj', 'geometric', 'liquid',
  'cosmic', 'synthwave', 'abstract', 'minimal', 'particle', 'milkdrop', 'psychedelic',
]

const CATEGORY_ICONS: Record<string, string> = {
  fractals: '✦', vj: '◎', geometric: '◇', liquid: '≈',
  cosmic: '✧', synthwave: '▶', abstract: '◆', minimal: '○', particle: '∴',
  favorites: '★', recent: '◷', objects: '▦', milkdrop: '≋', psychedelic: '❋',
}

const CATEGORY_GRADIENTS: Record<string, [string, string, string]> = {
  fractals: ['#312e81', '#4338ca', '#6366f1'],
  vj: ['#1e1b4b', '#581c87', '#7c3aed'],
  geometric: ['#0c4a6e', '#0369a1', '#0ea5e9'],
  liquid: ['#164e63', '#0891b2', '#22d3ee'],
  cosmic: ['#3b0764', '#9333ea', '#c084fc'],
  synthwave: ['#831843', '#db2777', '#f472b6'],
  abstract: ['#1c1917', '#44403c', '#a8a29e'],
  minimal: ['#18181b', '#27272a', '#71717a'],
  particle: ['#14532d', '#16a34a', '#4ade80'],
  milkdrop: ['#1a1a2e', '#16213e', '#0f3460'],
  psychedelic: ['#4a044e', '#a21caf', '#e879f9'],
  favorites: ['#78350f', '#d97706', '#fbbf24'],
  recent: ['#1e293b', '#475569', '#94a3b8'],
  objects: ['#064e3b', '#10b981', '#34d399'],
}

function hashString(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash |= 0
  }
  return Math.abs(hash)
}

function hslToHex(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360
  s = Math.max(0, Math.min(100, s)) / 100
  l = Math.max(0, Math.min(100, l)) / 100
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs((h / 60) % 2 - 1))
  const m = l - c / 2
  let r = 0, g = 0, b = 0
  if (h < 60) { r = c; g = x } else if (h < 120) { r = x; g = c }
  else if (h < 180) { g = c; b = x } else if (h < 240) { g = x; b = c }
  else if (h < 300) { r = x; b = c } else { r = c; b = x }
  const toHex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

function hexToHsl(hex: string): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16) / 255
  const g = parseInt(hex.slice(3, 5), 16) / 255
  const b = parseInt(hex.slice(5, 7), 16) / 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l * 100]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) * 60
    : max === g ? ((b - r) / d + 2) * 60
    : ((r - g) / d + 4) * 60
  return [h, s * 100, l * 100]
}

function shiftHue(hex: string, degrees: number): string {
  const [h, s, l] = hexToHsl(hex)
  return hslToHex(h + degrees, s, l)
}

function shaderPreviewGradient(shader: Visual): string {
  const cat = CATEGORY_GRADIENTS[shader.category] || CATEGORY_GRADIENTS.abstract
  const h = hashString(shader.id)
  const hueShift = (h % 90) - 45
  const angle = 100 + (h % 160)
  const c1 = shiftHue(cat[0], hueShift)
  const c2 = shiftHue(cat[1], hueShift * 0.7)
  const c3 = shiftHue(cat[2], hueShift * 1.3)
  return `linear-gradient(${angle}deg, ${c1} 0%, ${c2} ${35 + (h % 20)}%, ${c3} 100%)`
}

type Filter = 'all' | (typeof CATEGORIES)[number]

/** Cards added per scroll step, so opening never renders 1,000+ at once. */
const PAGE = 48

function labelOf(f: Filter): string {
  if (f === 'all') return 'All'
  if (f === 'favorites') return 'Favorites'
  if (f === 'recent') return 'Recent'
  if (f === 'objects') return 'Objects'
  return CATEGORY_LABELS[f as ShaderCategory] || f
}

function VisualCard({ visual, index, isActive, isFav, onSelect, onToggleFavorite }: {
  visual: Visual
  index: number
  isActive: boolean
  isFav: boolean
  onSelect: () => void
  onToggleFavorite: () => void
}) {
  const gradient = useMemo(() => shaderPreviewGradient(visual), [visual])
  const previewUrl = useShaderPreview(visual.id)

  return (
    // A div, not a <button>: the favorite star inside is itself a button.
    <div
      role="button"
      tabIndex={0}
      className="lib-card"
      aria-pressed={isActive}
      title={visual.name}
      style={{ '--i': index % PAGE } as CSSProperties}
      onClick={onSelect}
      onKeyDown={e => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          e.stopPropagation()
          onSelect()
        }
      }}
    >
      <div className="lib-art" style={{ background: gradient }}>
        {previewUrl && <img src={previewUrl} alt="" draggable={false} />}
        {!previewUrl && visual.kind === 'svg' && <LayoutGlyph layout={visual.layout} size={40} opacity={0.7} />}
        <button
          className="lib-fav"
          data-on={isFav}
          onClick={e => { e.stopPropagation(); onToggleFavorite() }}
          aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
        >★</button>
      </div>
      <span className="lib-name">{visual.name}</span>
    </div>
  )
}

/** The visual library: an animated pop-up in the middle of the screen. */
export function Library() {
  const open = useUIStore(s => s.browserOpen)
  const toggleBrowser = useUIStore(s => s.toggleBrowser)
  const activeVisual = useShaderStore(s => s.activeVisual)
  const setActiveVisual = useShaderStore(s => s.setActiveVisual)
  const favorites = useShaderStore(s => s.favorites)
  const recent = useShaderStore(s => s.recent)
  const toggleFavorite = useShaderStore(s => s.toggleFavorite)

  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [limit, setLimit] = useState(PAGE)
  const searchRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const results = useMemo(() => {
    const found: Visual[] = search ? searchVisuals(search) : VISUAL_LIBRARY
    if (filter === 'all') return found
    if (filter === 'favorites') return found.filter(v => favorites.includes(v.id))
    if (filter === 'recent') {
      const ids = new Set(found.map(v => v.id))
      return recent.map(id => getVisualById(id)).filter((v): v is Visual => Boolean(v) && ids.has(v!.id))
    }
    if (filter === 'objects') return found.filter(v => v.kind === 'svg')
    if (filter === 'milkdrop') return found.filter(v => v.tags.includes('milkdrop'))
    return found.filter(v => v.category === filter)
  }, [search, filter, favorites, recent])

  const shown = useMemo(() => results.slice(0, limit), [results, limit])

  useEffect(() => {
    if (open) requestPreviews(onlyShaders(shown))
  }, [open, shown])

  // a new search or category starts from the top
  useEffect(() => {
    setLimit(PAGE)
    scrollRef.current?.scrollTo(0, 0)
  }, [search, filter])

  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => searchRef.current?.focus(), 150)
    return () => clearTimeout(t)
  }, [open])

  const pick = (v: Visual) => {
    setActiveVisual(v)
    toggleBrowser()
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="lib-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onPointerDown={e => { if (e.target === e.currentTarget) toggleBrowser() }}
        >
          <motion.div
            className="lib"
            role="dialog"
            aria-modal="true"
            aria-label="Visual library"
            initial={{ scale: 0.82, y: 40, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.9, y: 24, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
          >
            <header className="lib-head">
              <h2>Library <small>{results.length}</small></h2>
              <input
                ref={searchRef}
                type="search"
                placeholder="Search visuals..."
                aria-label="Search shaders"
                value={search}
                onChange={e => setSearch(e.target.value)}
                onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); if (search) setSearch(''); else toggleBrowser() } }}
              />
              <button className="dock-btn" onClick={toggleBrowser} aria-label="Close library" title="Close (Esc)">
                <Icon name="close" />
              </button>
            </header>

            <div className="lib-chips" role="group" aria-label="Categories">
              {(['all', ...CATEGORIES] as Filter[]).map(f => (
                <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                  {f !== 'all' && <span aria-hidden="true">{CATEGORY_ICONS[f]}</span>}
                  {labelOf(f)}
                </button>
              ))}
            </div>

            <div
              ref={scrollRef}
              className="lib-scroll"
              onScroll={e => {
                const el = e.currentTarget
                if (el.scrollHeight - el.scrollTop - el.clientHeight < 400 && limit < results.length) setLimit(l => l + PAGE)
              }}
            >
              {/* keyed so the cards replay their entrance when the category changes */}
              <div className="lib-grid" key={filter}>
                {shown.map((v, i) => (
                  <VisualCard
                    key={v.id}
                    visual={v}
                    index={i}
                    isActive={activeVisual?.id === v.id}
                    isFav={favorites.includes(v.id)}
                    onSelect={() => pick(v)}
                    onToggleFavorite={() => toggleFavorite(v.id)}
                  />
                ))}
              </div>
              {results.length === 0 && <p className="lib-empty">Nothing here yet.</p>}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

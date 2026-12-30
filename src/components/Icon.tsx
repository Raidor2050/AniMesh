const PATHS = {
  prev: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  shuffle: 'M3 7h3c5 0 7 10 12 10h3M3 17h3c2 0 3.5-1.6 4.7-3.5M14 9c1.100-1.300 2.400-2 4-2h3M18 4l3 3-3 3M18 14l3 3-3 3',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h11M19 18h1M16 4v4M10 10v4M17 16v4',
  pulse: 'M3 12h4l3-8 4 16 3-8h4',
  wave: 'M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4',
  expand: 'M8 3H5a2 2 0 00-2 2v3M21 8V5a2 2 0 00-2-2h-3M16 21h3a2 2 0 002-2v-3M3 16v3a2 2 0 002 2h3',
  close: 'M6 6l12 12M18 6L6 18',
  gear: 'M12 9a3 3 0 100 6 3 3 0 000-6zM10.5 3h3l.5 2.4 1.700.7 2.100-1.300 2.100 2.100-1.300 2.100.7 1.700 2.400.5v3l-2.400.5-.7 1.700 1.300 2.100-2.100 2.100-2.100-1.300-1.700.7-.5 2.400h-3l-.5-2.400-1.700-.7-2.100 1.300-2.100-2.100 1.300-2.100-.7-1.700L3 13.500v-3l2.400-.5.7-1.700-1.300-2.100 2.100-2.100 2.100 1.300 1.700-.7z',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name }: { name: IconName }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}

# AniMesh

**Audio-Reactive Shader Laboratory & VJ Visualizer**

A browser-based instrument for electronic music visualization. AniMesh captures audio in real time and drives GLSL shaders through frequency analysis, beat detection, and smooth musical interpolation — creating a hypnotic, responsive visual experience.

**Live:** https://raidor2050.github.io/AniMesh/

[![Download for Windows](https://img.shields.io/badge/Download-AniMesh%20for%20Windows-6366F1?style=for-the-badge&logo=windows)](https://github.com/Raidor2050/AniMesh/releases/latest/download/AniMesh-Setup.exe)

### Windows app

Hears your PC sound as soon as it opens: no Stereo Mix, cables or screen sharing.

- **F11** full screen, **Ctrl+Shift+M** move to the next display (projector, TV)
- **AUTO** changes visuals on the beat; starred visuals play as your playlist
- **Borderless full screen** (Settings, or `B`): only the visuals, no window frame, controls or cursor
- **Beat sync**: a new visual every 4, 8, 16, 32 or 64 beats; **Sync PC audio** (or `S`) makes the changes follow whatever your computer is playing
- **Settings** (gear icon, or `,`): transition style and length, and **in-app updates** (version 1.1.0 and later; from 1.0.0, download the new installer once)
- Keeps the screen awake and keeps animating while you work in other windows

The installer is not code-signed, so Windows SmartScreen may warn: choose **More info → Run anyway**.
Build it yourself: `npm ci && npm run build`, then `cd desktop && npm ci && npm run dist`.

---

## Connect your PC audio

Open the live link, press **Connect Audio Source**, then pick one:

| Option | Setup | Works in |
|--------|-------|----------|
| **PC sound** | Once per computer (below) | Desktop browsers |
| **Share** | None: pick a playing tab and switch on tab audio | Chrome, Edge |
| **Mic** | None: hears your speakers in the room | All, phones too |
| **File** | None | All |

One-time setup for **PC sound**, needed because a website cannot read speaker output on its own:

- **Windows:** enable **Stereo Mix** (`mmsys.cpl` → Recording → Show Disabled Devices), or install [VB-CABLE](https://vb-audio.com/Cable/)
- **Mac:** install [BlackHole](https://existential.audio/blackhole/) and play through a Multi-Output Device that includes it
- **Linux:** use Firefox and pick the "Monitor of" input

Allow microphone access when asked: browsers treat every audio input that way. Audio is analysed on your device and never uploaded.

---

## Features

### The AniMesh Core
A fullscreen WebGL2 shader canvas that responds to music in real time. Every shader is audio-reactive, driven by 6-band frequency analysis and beat detection tuned for electronic music (120-140 BPM).

### Audio Engine
- **PC sound** — react to whatever your computer plays, without screen sharing (see below)
- **Microphone input** — analyze live audio from any mic
- **Share** — capture a browser tab, or the screen's audio where the browser offers it
- **Audio file** — upload any music file
- **Demo mode** — procedural audio for testing
- Energy-based beat detection with adaptive threshold
- 6-band frequency extraction: sub, bass, low-mid, mid, high-mid, treble
- Per-band ADSR smoothing envelopes

### Shader Library
40+ shaders across 9 categories:
- **Fractals** — Mandelbrot, Julia, Kaleidoscope, Menger, Sierpinski
- **VJ** — Tunnels, Radial Bursts, Spectrum, Waveforms, Strobes, Psychedelic
- **Geometric** — Grids, Voronoi, Mandala, Cellular
- **Liquid** — Fluid Distortion, Metaballs, Ink, Mercury
- **Cosmic** — Nebula, Black Hole, Galaxy, Aurora
- **Synthwave** — Horizon, City, Retrowave
- **Abstract** — Domain Warp, Interference, Plasma, Noise, Mesh
- **Particle** — Galaxy, Trails, Stardust
- **Minimal** — Pulse Circle, Lines, Breathing Light, Zen Circle, Concentric

### Shader Creator
A 5-step wizard for non-programmers:
1. **Mood** — Calm, Energetic, Dark, Cosmic, Organic, Chaotic
2. **Movement** — Flow, Pulse, Spiral, Drift, Burst, Orbit
3. **Intensity** — Subtle to Overwhelming
4. **Palette** — Neon, Pastel, Monochrome, Sunset, Ocean, Custom
5. **Generate** — Creates a unique shader with poetic naming

### Audio Mapping System
Connect audio signals to visual parameters:
- Bass → distortion, scale
- Kick → pulse, impact
- Treble → sparkle, particles
- Energy → brightness

### Shader Browser
- Masonry grid with live previews
- Category filtering and search
- Favorites (localStorage)
- Recently used shaders
- Keyboard shortcut: `B`

### Immersive Mode
Fullscreen shader with proximity-reveal HUD:
- Mouse near edge → controls fade in
- Mouse away → pure visual experience
- Keyboard: `←→` cycle shaders, `F` toggle, `ESC` exit

### Performance
- Raw WebGL2 rendering (no framework overhead)
- <14ms frame budget at 60 FPS
- Adaptive resolution scaling
- Total bundle: ~105KB gzipped

---

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `?` | Toggle Library |
| `N` | Open Shader Creator |
| `F` | Toggle Immersive Mode |
| `Ctrl+K` | Command Palette |
| `ESC` | Close active panel/overlay |
| `←` `→` | Cycle shaders (immersive) |
| `Space` | Blend into a random visual |
| `,` | Settings |
| `B` | Borderless full screen |
| `S` | Sync to PC audio |

---

## Tech Stack

- **TypeScript** + **Vite 6** — fast builds, ESM
- **React 18** — UI shell only, refs for all GL updates
- **Raw WebGL2** — maximum shader control
- **Web Audio API** — AnalyserNode with FFT
- **Zustand** — minimal state management
- **motion** — spring animations for panels

---

## Development

```bash
# Install dependencies
npm install

# Start dev server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

---

## Deployment

Built for GitHub Pages as a static SPA with hash routing.

```bash
npm run build
# Deploy dist/ to GitHub Pages
```

---

## Architecture

```
src/
├── core/          WebGL2 context, shader compiler, FBO manager
├── audio/         AudioContext, beat detection, band extraction
├── shaders/       Shader definitions, GLSL chunks, composition
├── renderer/      Render loop, post-processing, quality management
├── mappings/      Audio→visual mapping engine
├── components/    React UI (panels, controls, overlays)
├── ui/            Design tokens, CSS, animation presets
├── state/         Zustand stores (ui, shader, audio)
└── utils/         Math helpers, type definitions
```

---

## Audio-Reactive Mapping

| Audio Signal | Visual Effect | Genre Fit |
|-------------|---------------|-----------|
| Bass | Distortion, warp, scale | All electronic |
| Kick | Pulse, impact, flash | Techno, House |
| Snare | Particle burst | DnB, Breakbeat |
| Hi-hat | Fine sparkle, noise | House, Trance |
| Mid | Organic deformation | Trance, Progressive |
| Treble | Sparkle, particles | EDM, Festival |
| Beat | Scene transitions | All |
| Volume | Overall brightness | All |

---

## License

MIT

---

## Acknowledgments

Built with research from 30+ open-source repositories including LYGIA Shader Library, pmndrs/postprocessing, GL Transitions, Hydra Synth, Shader Park, Butterchurn, and Codrops Interactive Particles.

import { describe, expect, it } from 'vitest'
import {
  along,
  bandSpan,
  brightestPoints,
  drawnBox,
  foamSpecks,
  inside,
  newPatch,
  newRipple,
  newStreak,
  patchAlpha,
  pointOnWater,
  readMotion,
  rippleState,
  seeded,
  shoreSwing,
  stepPatches,
  stepRipples,
  stepStreaks,
  stepSurf,
  surfBrightness,
  surfParticles,
  toScreen,
  twinkleStars,
  twinkleState,
} from './motion.js'

const river = readMotion({ kind: 'river', water: [[0.4, 0.2], [0.6, 0.2], [0.9, 1], [0.1, 1]], flow: [0, 2], ripples: [[0.5, 0.6]] })

describe('a theme\'s living water', () => {
  it('reads a good block and ignores a bad one', () => {
    const surf = readMotion({ kind: 'surf', crests: [[[0, 0.6], [1, 0.5]], [[0, 2], [1, 1]]], color: '#5FD8FF', count: 9999 })
    expect(surf.crests).toHaveLength(1)
    expect(surf.count).toBe(240)
    expect(surf.color).toBe('#5FD8FF')
    expect(readMotion({ kind: 'surf', crests: [] })).toBeNull()
    expect(readMotion({ kind: 'river', water: [[0, 0], [1, 1]] })).toBeNull()
    expect(readMotion({ kind: 'fireworks' })).toBeNull()
    expect(readMotion(null)).toBeNull()
    expect(river.flow).toEqual({ x: 0, y: 1 })
    expect(river.color).toBe('#e8f7c8')
    expect(river.count).toBe(90)
  })

  it('maps picture fractions through the cover box', () => {
    expect(toScreen({ x: 0.5, y: 0.25 }, { x: -100, y: 0, width: 2000, height: 1000 })).toEqual({ x: 900, y: 250 })
  })

  it('knows what is on the water', () => {
    expect(inside({ x: 0.5, y: 0.6 }, river.water)).toBe(true)
    expect(inside({ x: 0.05, y: 0.3 }, river.water)).toBe(false)
    const random = seeded(7)
    for (let i = 0; i < 50; i++) expect(inside(pointOnWater(river.water, random), river.water)).toBe(true)
  })

  it('walks a crest by its length', () => {
    const line = [{ x: 0, y: 0 }, { x: 0.3, y: 0 }, { x: 0.3, y: 0.1 }]
    expect(along(line, 0)).toEqual({ x: 0, y: 0 })
    expect(along(line, 0.5)).toEqual({ x: 0.2, y: 0 })
    expect(along(line, 1).y).toBeCloseTo(0.1)
  })

  it('lets the surf ride its crests, wrap around and glow', () => {
    const surf = readMotion({ kind: 'surf', crests: [[[0, 0.6], [1, 0.5]]], count: 20 })
    const particles = surfParticles(surf, seeded(3))
    expect(particles).toHaveLength(20)
    for (let i = 0; i < 400; i++) stepSurf(particles, 1)
    for (const p of particles) {
      expect(p.t).toBeGreaterThanOrEqual(0)
      expect(p.t).toBeLessThanOrEqual(1)
      const b = surfBrightness(p, 12.3)
      expect(b).toBeGreaterThanOrEqual(0)
      expect(b).toBeLessThanOrEqual(1)
    }
  })

  it('keeps the streaks on the water as they flow', () => {
    const random = seeded(11)
    const streaks = Array.from({ length: 30 }, () => newStreak(river, random))
    for (let i = 0; i < 200; i++) stepStreaks(streaks, river, 1 / 30, random)
    for (const s of streaks) expect(inside(s, river.water)).toBe(true)
  })

  it('lets a ripple spread, fade and go', () => {
    let ripples = [newRipple({ x: 0.5, y: 0.6 }, seeded(2))]
    const first = rippleState(ripples[0])
    ripples = stepRipples(ripples, 1)
    const later = rippleState(ripples[0])
    expect(later.radius).toBeGreaterThan(first.radius)
    expect(later.alpha).toBeLessThan(first.alpha)
    expect(stepRipples(ripples, 10)).toEqual([])
  })

  it('rolls a band of light along each crest and lights the points it passes', () => {
    let seen = 0
    for (let s = 0; s < 12; s += 0.25) {
      const span = bandSpan(0, s)
      if (!span) continue
      seen += 1
      expect(span.from).toBeGreaterThanOrEqual(0)
      expect(span.to).toBeLessThanOrEqual(1)
      expect(span.to).toBeGreaterThan(span.from)
    }
    expect(seen).toBeGreaterThan(10)
    const point = { crest: 0, t: 0.5, phase: 0 }
    // the band sits at t 0.5 at 4.2 s (seconds / 6 - 0.2 = 0.5)
    expect(surfBrightness(point, 4.2)).toBeGreaterThan(surfBrightness(point, 0.5))
  })

  it('lets sun patches drift on the water and breathe', () => {
    const random = seeded(5)
    const patches = Array.from({ length: 10 }, () => newPatch(river, random))
    for (let i = 0; i < 300; i++) stepPatches(patches, river, 1 / 30, random)
    for (const p of patches) {
      expect(inside(p, river.water)).toBe(true)
      expect(patchAlpha(p)).toBeGreaterThanOrEqual(0)
      expect(patchAlpha(p)).toBeLessThanOrEqual(1)
    }
  })

  it('reads a shore and washes its foam in quickly and back slowly', () => {
    const shore = readMotion({ kind: 'shore', line: [[0.4, 1], [1, 0.5]], toward: [1, -1], reach: 5 })
    expect(shore.reach).toBe(0.1)
    expect(shore.toward.x).toBeCloseTo(Math.SQRT1_2)
    expect(readMotion({ kind: 'shore', line: [[0.4, 1]] })).toBeNull()
    expect(shoreSwing(0)).toBeCloseTo(0)
    expect(shoreSwing(8 * 0.35)).toBeCloseTo(1)
    expect(shoreSwing(8 * 0.999)).toBeLessThan(0.01)
    expect(shoreSwing(8 * 0.2)).toBeGreaterThan(shoreSwing(8 * 0.8))
    expect(foamSpecks(shore, seeded(1), 12)).toHaveLength(12)
  })

  it('finds the brightest stars inside the sky, strongest first and spaced apart', () => {
    const width = 20
    const height = 10
    const grid = new Float32Array(width * height).fill(0.1)
    grid[2 * width + 5] = 0.95 // in the sky
    grid[2 * width + 6] = 0.9 // its neighbour: not a peak
    grid[3 * width + 12] = 0.8 // in the sky
    grid[8 * width + 10] = 1 // below the sky: left out
    const sky = readMotion({ kind: 'twinkle', area: [[0, 0], [1, 0], [1, 0.5], [0, 0.5]] }).area
    const stars = brightestPoints(grid, width, height, sky, 10)
    expect(stars.map((s) => [Math.round(s.x * width - 0.5), Math.round(s.y * height - 0.5)])).toEqual([[5, 2], [12, 3]])
    expect(brightestPoints(grid, width, height, sky, 1)).toHaveLength(1)
    const lit = twinkleStars(stars, seeded(4))
    for (const s of lit) {
      for (let t = 0; t < 10; t += 0.5) {
        const v = twinkleState(s, t)
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThanOrEqual(1)
      }
    }
  })
})

describe('the part of the window a river draws on', () => {
  const layer = { width: 1440, height: 762 }
  // the wallpaper's cover box may be wider or taller than the window
  const covers = [{ x: 0, y: -24, width: 1440, height: 810 }, { x: -160, y: 0, width: 1760, height: 990 }, { x: 0, y: -60, width: 900, height: 1600 }]
  const river = (more = {}) => readMotion({ kind: 'river', color: '#e6d4ff', count: 90, flow: [0.02, 1], water: [[0.75, 0.3], [0.65, 0.54], [0.5, 0.54], [0.41, 0.3], [0.5, 0.07], [0.65, 0.07]], ripples: [[0.5, 0.42], [0.8, 0.6]], ...more })

  // [the layer, the picture's place, what differs in the theme]: the last is a tall window with fast water low in the
  // picture, where the streaks are longest
  const rains = [
    ...covers.map((rect) => [layer, rect, {}]),
    [{ width: 900, height: 1600 }, { x: 0, y: 0, width: 900, height: 1600 }, { water: [[0.3, 0.4], [0.7, 0.4], [0.7, 0.95], [0.3, 0.95]], ripples: [] }],
  ]

  it('holds every streak, glow and ring of a long rain, whichever way it flows', () => {
    for (const flow of [[0.02, 1], [1, 0], [0, -1]]) {
      for (const [layer, rect, more] of rains) {
        const m = river({ flow, ...more })
        const random = seeded(7)
        const box = drawnBox(m, rect, layer)
        // what ThemeMotion draws, as far as the window shows it, must lie in the box
        let outside = 0
        const look = (x0, y0, x1, y1) => {
          const [a, b, c, d] = [Math.max(0, x0), Math.max(0, y0), Math.min(layer.width, x1), Math.min(layer.height, y1)]
          const seen = a < c && b < d
          if (seen && (a < box.x || b < box.y || c > box.x + box.width || d > box.y + box.height)) outside++
        }
        const streaks = Array.from({ length: 60 }, () => newStreak(m, random)).filter(Boolean)
        const patches = Array.from({ length: 12 }, () => newPatch(m, random)).filter(Boolean)
        let ripples = []
        for (let frame = 0; frame < 900; frame++) {
          stepStreaks(streaks, m, 1 / 30, random)
          stepPatches(patches, m, 1 / 30, random)
          ripples = stepRipples(ripples, 1 / 30)
          if (frame % 20 === 0) ripples.push(...m.ripples.map((at) => newRipple(at, random)), newRipple(pointOnWater(m.water, random), random))
          for (const s of streaks) {
            const head = toScreen(s, rect)
            const near = 0.35 + s.y
            const length = rect.height * 0.02 * near * s.speed
            const [x, y, w] = [head.x - m.flow.x * length, head.y - m.flow.y * length, Math.max(0.8, (rect.width / 1300) * near)]
            look(Math.min(head.x, x) - w, Math.min(head.y, y) - w, Math.max(head.x, x) + w, Math.max(head.y, y) + w)
          }
          for (const p of patches) {
            const at = toScreen(p, rect)
            const r = p.size * rect.width
            look(at.x - r, at.y - r * 0.45, at.x + r, at.y + r * 0.45)
          }
          for (const r of ripples) {
            const at = toScreen(r, rect)
            const rx = rippleState(r).radius * rect.width
            const w = Math.max(0.8, rect.width / 1400)
            look(at.x - rx - w, at.y - rx * 0.32 - w, at.x + rx + w, at.y + rx * 0.32 + w)
          }
        }
        expect(outside, `flow ${flow}, picture ${rect.width} x ${rect.height}`).toBe(0)
      }
    }
  })

  it('is much smaller than the window, in whole pixels, and never reaches out of it', () => {
    const box = drawnBox(river({ ripples: [] }), covers[0], layer)
    expect((box.width * box.height) / (layer.width * layer.height)).toBeLessThan(0.5)
    for (const n of Object.values(box)) expect(Number.isInteger(n)).toBe(true)
    const all = drawnBox(river({ water: [[0, 0], [1, 0], [1, 1], [0, 1]] }), covers[1], layer)
    expect(all).toEqual({ x: 0, y: 0, ...layer })
  })

  it('is the whole window for every other motion, and nothing for water the window does not show', () => {
    expect(drawnBox({ kind: 'surf' }, covers[0], layer)).toEqual({ x: 0, y: 0, ...layer })
    expect(drawnBox(null, covers[0], layer)).toEqual({ x: 0, y: 0, ...layer })
    const gone = drawnBox(river(), { x: 5000, y: 0, width: 1440, height: 810 }, layer)
    expect(gone.width * gone.height).toBe(0)
  })
})

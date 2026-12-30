/**
 * Tunable world state. This is the model: defaults, appearance, and units.
 * The simulator reads these live each tick, so sliders take effect immediately.
 */

export type WorldParams = {
  gravity: number
  drag: number
  restitution: number
  radius: number
  burst: number
  trails: boolean
  grid: boolean
  mitosis: boolean
  colorMerging: boolean
  orbits: boolean
  interballGravity: number
  maxBalls: number
}

export type Ball = {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  r: number
  mass: number
  color: string
  immune: number
  trail: Array<{ x: number; y: number }>
}

export type Bounds = {
  w: number
  h: number
}

export type Aim = {
  x: number
  y: number
  px: number
  py: number
}

export type Blast = {
  x: number
  y: number
  age: number
  duration: number
  maxR: number
}

export type Gloop = {
  ax: number
  ay: number
  ar: number
  bx: number
  by: number
  br: number
  x: number
  y: number
  r: number
  color: string
  targetId: number
  age: number
  duration: number
}

export const ATTRACTOR_SIZES = [100] as const
export type AttractorSize = (typeof ATTRACTOR_SIZES)[number]

export type AttractorFace = 'bowl' | 'repel' | 'hole'

export type Attractor = {
  id: number
  size: AttractorSize
  x: number
  y: number
  face: AttractorFace
}

export const TRAIL_LENGTH = 52
export const TRAIL_SPACING = 4
export const LAUNCH_GAIN = 6.4
export const LAUNCH_MAX = 1750
export const DROP_SLOP = 7
export const BLAST_DURATION = 0.62
export const BLAST_PUSH = 0.85
export const EXPLODE_IMPACT = 3
export const MITOSIS_MIN_RADIUS = 2
export const MITOSIS_IMMUNE = 0.05
export const MERGE_IMMUNE = 0.16
export const MERGE_SLOP = 2
export const GLOOP_DURATION = 0.42

/** UI units → simulation. 10 maps to the previous slider maximum (2800). */
export const GRAVITY_SCALE = 280
export const DRAG_SCALE = 0.12
export const CONTACT_SCALE = 0.1
export const ATTRACTOR_G = 12
export const INTERBALL_SCALE = 12
export const INTERBALL_REPEL_SCALE = 120
export const ATTRACTOR_WARP = 0.62

const MOBILE_FIELD = '(max-width: 720px), (orientation: landscape) and (max-height: 520px)'

/** Placed fields draw and grab at half size on a phone. */
export function fieldScale(): number {
  return typeof window !== 'undefined' && window.matchMedia(MOBILE_FIELD).matches ? 0.5 : 1
}
/** Inward pull of a bowl/hole on a far grid point, as a fraction of attractor size. */
export const WARP_GAIN = ATTRACTOR_WARP * 0.72
export const HOLE_SWALLOW = 0.17

export function warpPoint(
  x: number,
  y: number,
  attractors: readonly Attractor[],
): { x: number; y: number } {
  let wx = x
  let wy = y
  for (const att of attractors) {
    const dx = x - att.x
    const dy = y - att.y
    const d = Math.hypot(dx, dy)
    if (d < 1e-4) continue
    const shrink = (att.size / (d + att.size * 1.6)) * WARP_GAIN
    const sign = att.face === 'repel' ? -1 : 1
    wx -= dx * shrink * sign
    wy -= dy * shrink * sign
  }
  return { x: wx, y: wy }
}

export const PALETTE = [
  '#ff2d1a',
  '#ff7a00',
  '#ffd000',
  '#1ed760',
  '#1a6dff',
  '#4a3aff',
  '#c42cff',
] as const

export function defaultParams(): WorldParams {
  return {
    gravity: 0,
    drag: 5,
    restitution: 7,
    radius: 10,
    burst: 1,
    trails: true,
    grid: true,
    mitosis: false,
    colorMerging: true,
    orbits: false,
    interballGravity: 0,
    maxBalls: 250,
  }
}

/** Quiet the air and walls so circular launch can hold. */
export function applySpacePreset(params: WorldParams): void {
  params.gravity = 0
  params.drag = 0
  params.restitution = 10
  params.trails = true
  params.mitosis = false
  params.colorMerging = true
  params.interballGravity = 0
}

/** Bouncy table: a little drag, springy bounce. */
export function applyPoolPreset(params: WorldParams): void {
  params.gravity = 0
  params.drag = 5
  params.restitution = 7
  params.interballGravity = 0
  params.colorMerging = true
}

export function gravityBowls(attractors: readonly Attractor[]): Attractor[] {
  return attractors.filter((att) => att.face === 'bowl')
}

export function cycleFace(face: AttractorFace): AttractorFace {
  if (face === 'bowl') return 'repel'
  if (face === 'repel') return 'hole'
  return 'bowl'
}

export function nearestAttractor(
  attractors: readonly Attractor[],
  x: number,
  y: number,
): Attractor | null {
  let best: Attractor | null = null
  let bestDist = Infinity
  for (const att of attractors) {
    const dist = Math.hypot(att.x - x, att.y - y)
    if (dist < bestDist) {
      best = att
      bestDist = dist
    }
  }
  return best
}

export function primaryAttractor(attractors: readonly Attractor[]): Attractor | null {
  if (attractors.length === 0) return null
  return attractors.reduce((best, att) => (att.size > best.size ? att : best))
}

export function attractorMass(size: number): number {
  return size * size * size
}

/** Acceleration on a ball from one bowl. dx/dy in the integrator are att − ball. */
export function attractorAccel(att: Attractor, bx: number, by: number): { ax: number; ay: number } {
  const dx = att.x - bx
  const dy = att.y - by
  const r2 = dx * dx + dy * dy
  const r = Math.sqrt(r2)
  if (r < 1e-4) return { ax: 0, ay: 0 }
  let ax: number
  let ay: number
  if (r < att.size) {
    const k = ATTRACTOR_G
    ax = dx * k
    ay = dy * k
  } else {
    const g = ATTRACTOR_G * attractorMass(att.size) / (r2 * r)
    ax = dx * g
    ay = dy * g
  }
  if (att.face === 'repel') {
    ax = -ax
    ay = -ay
  }
  return { ax, ay }
}

/** Softened circular speed matching the bowl pull in the integrator. */
export function circularSpeed(att: Attractor, x: number, y: number): number {
  const r = Math.hypot(x - att.x, y - att.y)
  if (r < 1e-4) return 0
  const { ax, ay } = attractorAccel(att, x, y)
  return Math.sqrt(Math.max(0, Math.hypot(ax, ay) * r))
}

export function orbitRadiusRange(
  att: Attractor,
  bounds: Bounds,
  ballR: number,
): { minR: number; maxR: number } {
  const minR = ballR + 8
  const room = Math.min(att.x, att.y, bounds.w - att.x, bounds.h - att.y) - ballR - 8
  const maxR = Math.max(ballR + 8, room)
  return { minR: Math.min(minR, maxR), maxR }
}

export function launchFromAim(aim: Aim): { vx: number; vy: number } {
  const dx = aim.x - aim.px
  const dy = aim.y - aim.py
  const pull = Math.hypot(dx, dy)
  if (pull < DROP_SLOP) return { vx: 0, vy: 0 }
  let vx = dx * LAUNCH_GAIN
  let vy = dy * LAUNCH_GAIN
  const speed = Math.hypot(vx, vy)
  if (speed > LAUNCH_MAX) {
    const k = LAUNCH_MAX / speed
    vx *= k
    vy *= k
  }
  return { vx, vy }
}

export function clampOrbitPoint(
  att: Attractor,
  bounds: Bounds,
  x: number,
  y: number,
  ballR: number,
): { x: number; y: number; r: number } {
  const { minR, maxR } = orbitRadiusRange(att, bounds, ballR)
  let dx = x - att.x
  let dy = y - att.y
  let dist = Math.hypot(dx, dy)
  if (dist < 1e-4) {
    dx = 1
    dy = 0
    dist = 1
  }
  const r = Math.min(maxR, Math.max(minR, dist))
  return {
    x: att.x + (dx / dist) * r,
    y: att.y + (dy / dist) * r,
    r,
  }
}

export function planOrbit(
  att: Attractor,
  bounds: Bounds,
  x: number,
  y: number,
  px: number,
  py: number,
  ballR: number,
): { x: number; y: number; vx: number; vy: number; r: number } {
  const placed = clampOrbitPoint(att, bounds, x, y, ballR)
  const speed = circularSpeed(att, placed.x, placed.y)
  const tx = -(placed.y - att.y) / placed.r
  const ty = (placed.x - att.x) / placed.r
  const pullX = x - px
  const pullY = y - py
  const pull = Math.hypot(pullX, pullY)
  const cross = (placed.x - att.x) * pullY - (placed.y - att.y) * pullX
  const sense = pull < DROP_SLOP || cross >= 0 ? 1 : -1
  return {
    x: placed.x,
    y: placed.y,
    vx: tx * speed * sense,
    vy: ty * speed * sense,
    r: placed.r,
  }
}

export function massFor(radius: number): number {
  const scale = radius / 12
  return Math.max(0.2, scale * scale)
}

export function formatParam(_key: keyof WorldParams, value: number | boolean): string {
  if (typeof value === 'boolean') return value ? 'on' : 'off'
  return String(Math.round(Number(value)))
}

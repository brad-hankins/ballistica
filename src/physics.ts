import {
  BLAST_DURATION,
  BLAST_PUSH,
  CONTACT_SCALE,
  DRAG_SCALE,
  EXPLODE_IMPACT,
  fieldScale,
  GLOOP_DURATION,
  INTERBALL_SCALE,
  INTERBALL_REPEL_SCALE,
  GRAVITY_SCALE,
  HOLE_SWALLOW,
  MERGE_IMMUNE,
  MERGE_SLOP,
  MITOSIS_IMMUNE,
  MITOSIS_MIN_RADIUS,
  PALETTE,
  TRAIL_LENGTH,
  TRAIL_SPACING,
  attractorAccel,
  cycleFace,
  gravityBowls,
  launchFromAim,
  massFor,
  nearestAttractor,
  orbitRadiusRange,
  planOrbit,
  primaryAttractor,
  type Aim,
  type Attractor,
  type AttractorSize,
  type Ball,
  type Blast,
  type Bounds,
  type Gloop,
  type WorldParams,
} from './model.ts'

const SUBSTEPS = 8
const SLEEP_SPEED = 18
const REST_SPEED = 80
const CORRECTION_PERCENT = 0.45
const mobileOnLoad = window.matchMedia(
  '(max-width: 720px), (orientation: landscape) and (max-height: 520px)',
).matches

export class Simulator {
  balls: Ball[] = []
  blasts: Blast[] = []
  gloops: Gloop[] = []
  attractors: Attractor[] = []
  running = true
  params: WorldParams
  bounds: Bounds
  onFission?: (energy: number) => void
  onFusion?: (radius: number) => void
  private nextId = 1
  private nextWell = 1
  private colorIndex = 0

  constructor(params: WorldParams, bounds: Bounds) {
    this.params = params
    this.bounds = bounds
  }

  energy(): number {
    let sum = 0
    for (const b of this.balls) {
      sum += 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy)
    }
    return sum
  }

  resize(w: number, h: number): void {
    this.bounds.w = w
    this.bounds.h = h
    for (const b of this.balls) {
      b.x = clamp(b.x, b.r, Math.max(b.r, w - b.r))
      b.y = clamp(b.y, b.r, Math.max(b.r, h - b.r))
    }
    for (const att of this.attractors) {
      att.x = clamp(att.x, 0, w)
      att.y = clamp(att.y, 0, h)
    }
  }

  clear(): void {
    this.balls = []
    this.blasts = []
    this.gloops = []
  }

  clearAttractors(): void {
    this.attractors = []
  }

  seed(): void {
    this.clear()
    const { w, h } = this.bounds
    if (w < 40 || h < 40) return
    if (this.params.orbits) {
      this.seedClockwork()
      return
    }
    const count = 9
    for (let i = 0; i < count; i++) {
      const r = mobileOnLoad ? 4 + Math.random() * 6 : 11 + Math.random() * 15
      this.spawn({
        x: w * (0.18 + 0.64 * Math.random()),
        y: h * (0.1 + 0.22 * Math.random()),
        vx: (Math.random() - 0.5) * 120,
        vy: Math.random() * 40,
        r,
      })
    }
  }

  scatter(): void {
    for (const b of this.balls) {
      b.vx += (Math.random() - 0.5) * 720
      b.vy += -120 - Math.random() * 520
    }
  }

  private seedClockwork(): void {
    const { w, h } = this.bounds
    let att = primaryAttractor(gravityBowls(this.attractors))
    if (!att) att = this.spawnAttractor(100, w * 0.5, h * 0.5)
    const ballR = this.params.radius
    const { minR, maxR } = orbitRadiusRange(att, this.bounds, ballR)
    const seedMax = Math.min(maxR, Math.max(minR, att.size - 4))
    const gap = ballR * 2 + 24
    const nFit = Math.floor((seedMax - minR) / gap) + 1
    const n = Math.max(1, Math.min(7, nFit))
    for (let i = 0; i < n; i++) {
      const orbitR = minR + i * gap
      const angle = i * 2.399 + 0.35
      const x = att.x + Math.cos(angle) * orbitR
      const y = att.y + Math.sin(angle) * orbitR
      const shot = planOrbit(att, this.bounds, x, y, x, y, ballR)
      this.spawn({
        x: shot.x,
        y: shot.y,
        vx: shot.vx,
        vy: shot.vy,
        r: ballR,
      })
    }
  }

  private fireOrbit(aim: Aim): void {
    const att = nearestAttractor(gravityBowls(this.attractors), aim.x, aim.y)
    if (!att) return
    const baseR = this.params.radius
    const shot = planOrbit(att, this.bounds, aim.x, aim.y, aim.px, aim.py, baseR)
    const n = Math.max(1, Math.round(this.params.burst))
    const dx = shot.x - att.x
    const dy = shot.y - att.y
    for (let i = 0; i < n; i++) {
      const a = (i * Math.PI * 2) / n
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      this.spawn({
        x: att.x + dx * ca - dy * sa,
        y: att.y + dx * sa + dy * ca,
        vx: shot.vx * ca - shot.vy * sa,
        vy: shot.vx * sa + shot.vy * ca,
        r: baseR,
      })
    }
    this.enforceCap()
  }

  spawnAttractor(size: AttractorSize, x: number, y: number, face: Attractor['face'] = 'bowl'): Attractor {
    const att: Attractor = { id: this.nextWell++, size, x, y, face }
    this.attractors.push(att)
    return att
  }

  moveAttractor(id: number, x: number, y: number): void {
    const att = this.attractors.find((well) => well.id === id)
    if (!att) return
    att.x = x
    att.y = y
  }

  cycleFace(id: number): void {
    const att = this.attractors.find((well) => well.id === id)
    if (att) att.face = cycleFace(att.face)
  }

  removeAttractor(id: number): void {
    this.attractors = this.attractors.filter((att) => att.id !== id)
  }

  attractorAt(x: number, y: number): Attractor | null {
    let best: Attractor | null = null
    let bestDist = Infinity
    for (const att of this.attractors) {
      const dist = Math.hypot(att.x - x, att.y - y)
      if (dist <= att.size * fieldScale() + 8 && dist < bestDist) {
        best = att
        bestDist = dist
      }
    }
    return best
  }

  fire(aim: Aim): void {
    if (this.params.orbits && gravityBowls(this.attractors).length > 0) {
      this.fireOrbit(aim)
      return
    }
    const { vx, vy } = launchFromAim(aim)
    this.spawnBurst(aim.x, aim.y, vx, vy)
  }

  private spawnBurst(x: number, y: number, vx: number, vy: number): void {
    const n = Math.max(1, Math.round(this.params.burst))
    const baseR = this.params.radius
    for (let i = 0; i < n; i++) {
      const spread = n === 1 ? 0 : (i - (n - 1) / 2) * (baseR * 0.35)
      this.spawn({
        x: x + spread * 0.4,
        y: y + (n === 1 ? 0 : (Math.random() - 0.5) * baseR),
        vx: vx + (n === 1 ? 0 : (Math.random() - 0.5) * 40),
        vy: vy + (n === 1 ? 0 : (Math.random() - 0.5) * 40),
        r: baseR,
      })
    }
    this.enforceCap()
  }

  spawn(init: {
    x: number
    y: number
    vx: number
    vy: number
    r: number
    color?: string
    immune?: number
  }): Ball {
    const r = init.r
    const ball: Ball = {
      id: this.nextId++,
      x: clamp(init.x, r, Math.max(r, this.bounds.w - r)),
      y: clamp(init.y, r, Math.max(r, this.bounds.h - r)),
      vx: init.vx,
      vy: init.vy,
      r,
      mass: massFor(r),
      color: init.color ?? PALETTE[this.colorIndex++ % PALETTE.length],
      immune: init.immune ?? 0,
      trail: [{ x: init.x, y: init.y }],
    }
    this.balls.push(ball)
    return ball
  }

  peekColor(): string {
    return PALETTE[this.colorIndex % PALETTE.length]
  }

  step(dt: number): void {
    const h = dt / SUBSTEPS
    for (let i = 0; i < SUBSTEPS; i++) {
      this.integrate(h)
      this.swallowHoles()
      this.collideWalls()
      this.collideBalls()
    }
    for (const b of this.balls) b.immune = Math.max(0, b.immune - dt)
    this.enforceCap()
    this.recordTrails()
  }

  advanceEffects(dt: number): void {
    for (const blast of this.blasts) blast.age += dt
    this.blasts = this.blasts.filter((blast) => blast.age < blast.duration)
    for (const gloop of this.gloops) {
      gloop.age += dt
      const target = this.balls.find((ball) => ball.id === gloop.targetId)
      if (target) {
        gloop.x = target.x
        gloop.y = target.y
      }
    }
    this.gloops = this.gloops.filter((gloop) => gloop.age < gloop.duration)
    this.enforceCap()
  }

  private integrate(h: number): void {
    const { gravity, drag } = this.params
    const maxSpeed = 1800
    for (const b of this.balls) {
      b.vy += gravity * GRAVITY_SCALE * h
      for (const att of this.attractors) {
        const { ax, ay } = attractorAccel(att, b.x, b.y)
        b.vx += ax * h
        b.vy += ay * h
      }
    }
    if (this.params.interballGravity) this.pullBalls(h)
    for (const b of this.balls) {
      const damp = Math.exp(-drag * DRAG_SCALE * h)
      b.vx *= damp
      b.vy *= damp
      const speed = Math.hypot(b.vx, b.vy)
      if (speed > maxSpeed) {
        const k = maxSpeed / speed
        b.vx *= k
        b.vy *= k
      }
      b.x += b.vx * h
      b.y += b.vy * h
    }
  }

  private swallowHoles(): void {
    const holes = this.attractors.filter((att) => att.face === 'hole')
    if (holes.length === 0) return
    this.balls = this.balls.filter((b) => {
      for (const att of holes) {
        if (Math.hypot(b.x - att.x, b.y - att.y) < att.size * fieldScale() * HOLE_SWALLOW) return false
      }
      return true
    })
  }

  private pullBalls(h: number): void {
    const balls = this.balls
    const n = balls.length
    for (let i = 0; i < n; i++) {
      const a = balls[i]
      if (!a) continue
      const ma = a.r * a.r * a.r
      for (let j = i + 1; j < n; j++) {
        const b = balls[j]
        if (!b) continue
        const dx = b.x - a.x
        const dy = b.y - a.y
        const eps = (a.r + b.r) * 0.35
        const d2 = dx * dx + dy * dy + eps * eps
        const d3 = d2 * Math.sqrt(d2)
        const mb = b.r * b.r * b.r
        const scale =
          this.params.interballGravity < 0 ? INTERBALL_REPEL_SCALE : INTERBALL_SCALE
        const g = scale * this.params.interballGravity / d3 * h
        const ga = g * mb
        const gb = g * ma
        a.vx += dx * ga
        a.vy += dy * ga
        b.vx -= dx * gb
        b.vy -= dy * gb
      }
    }
  }

  private collideWalls(): void {
    const { w, h } = this.bounds
    const e = this.params.restitution * CONTACT_SCALE

    for (const b of this.balls) {
      let supported = false

      if (b.x - b.r < 0) {
        b.x = b.r
        if (b.vx < 0) b.vx = -b.vx * bounce(b.vx, e)
        supported = true
      } else if (b.x + b.r > w) {
        b.x = w - b.r
        if (b.vx > 0) b.vx = -b.vx * bounce(b.vx, e)
        supported = true
      }

      if (b.y - b.r < 0) {
        b.y = b.r
        if (b.vy < 0) b.vy = -b.vy * bounce(b.vy, e)
        supported = true
      } else if (b.y + b.r > h) {
        b.y = h - b.r
        if (b.vy > 0) b.vy = -b.vy * bounce(b.vy, e)
        supported = true
      }

      if (!this.params.mitosis && !this.params.orbits && supported && Math.hypot(b.vx, b.vy) < SLEEP_SPEED) {
        b.vx = 0
        b.vy = 0
      }
    }
  }

  private collideBalls(): void {
    const e = this.params.restitution * CONTACT_SCALE
    const mitosis = this.params.mitosis
    const merging = this.params.colorMerging
    const balls = this.balls
    const n = balls.length
    const doomed = new Set<number>()
    const splits: Ball[] = []
    const pairs: Array<{ a: Ball; b: Ball }> = []

    for (let i = 0; i < n; i++) {
      const a = balls[i]
      if (!a || doomed.has(a.id)) continue
      for (let j = i + 1; j < n; j++) {
        const b = balls[j]
        if (!b || doomed.has(b.id)) continue
        let dx = b.x - a.x
        let dy = b.y - a.y
        let dist = Math.hypot(dx, dy)
        const minDist = a.r + b.r

        if (dist < 1e-8) {
          dx = 1
          dy = 0
          dist = 1
        }
        if (dist >= minDist + (merging ? MERGE_SLOP : 0)) continue

        const nx = dx / dist
        const ny = dy / dist
        const rvx = b.vx - a.vx
        const rvy = b.vy - a.vy
        const velN = rvx * nx + rvy * ny

        if (merging && a.color === b.color && a.immune <= 0 && b.immune <= 0) {
          pairs.push({ a, b })
          doomed.add(a.id)
          doomed.add(b.id)
          break
        }

        if (dist >= minDist) continue

        const canA = a.immune <= 0 && a.r / 2 >= MITOSIS_MIN_RADIUS
        const canB = b.immune <= 0 && b.r / 2 >= MITOSIS_MIN_RADIUS
        if (mitosis && velN < -EXPLODE_IMPACT && (canA || canB)) {
          this.bloom(a, b, doomed)
          if (canA) {
            splits.push(a)
            doomed.add(a.id)
          }
          if (canB) {
            splits.push(b)
            doomed.add(b.id)
          }
          break
        }

        const invA = 1 / a.mass
        const invB = 1 / b.mass
        const invSum = invA + invB

        const overlap = minDist - dist
        const corr = (overlap / invSum) * CORRECTION_PERCENT
        a.x -= nx * corr * invA
        a.y -= ny * corr * invA
        b.x += nx * corr * invB
        b.y += ny * corr * invB

        if (velN >= 0) continue

        const eContact = -velN < REST_SPEED ? 0 : e
        const jn = (-(1 + eContact) * velN) / invSum
        a.vx -= jn * nx * invA
        a.vy -= jn * ny * invA
        b.vx += jn * nx * invB
        b.vy += jn * ny * invB
      }
    }

    if (doomed.size > 0) {
      this.balls = this.balls.filter((ball) => !doomed.has(ball.id))
    }
    for (const pair of pairs) this.merge(pair.a, pair.b)
    for (const parent of splits) this.divide(parent)
    this.enforceCap()
  }

  private bloom(a: Ball, b: Ball, skip: Set<number>): void {
    const x = (a.x * b.r + b.x * a.r) / (a.r + b.r)
    const y = (a.y * b.r + b.y * a.r) / (a.r + b.r)
    const impact = Math.hypot(a.vx - b.vx, a.vy - b.vy)
    const maxR = Math.max(a.r, b.r) * 8 + impact * 0.08
    this.blasts.push({
      x,
      y,
      age: 0,
      duration: BLAST_DURATION,
      maxR,
    })
    this.pushFromBlast(x, y, maxR, impact, skip, a.id, b.id)
    this.onFission?.(pairEnergy(a, b))
  }

  private pushFromBlast(
    x: number,
    y: number,
    maxR: number,
    impact: number,
    skip: Set<number>,
    idA: number,
    idB: number,
  ): void {
    const kick = BLAST_PUSH * (impact + 220)
    for (const ball of this.balls) {
      if (ball.id === idA || ball.id === idB || skip.has(ball.id)) continue
      const dx = ball.x - x
      const dy = ball.y - y
      const d = Math.hypot(dx, dy)
      if (d >= maxR || d < 1e-8) continue
      const falloff = 1 - d / maxR
      const speed = (kick * falloff * falloff) / ball.mass
      ball.vx += (dx / d) * speed
      ball.vy += (dy / d) * speed
    }
  }

  private merge(a: Ball, b: Ball): void {
    const mass = a.mass + b.mass
    const x = (a.x * a.mass + b.x * b.mass) / mass
    const y = (a.y * a.mass + b.y * b.mass) / mass
    const vx = (a.vx * a.mass + b.vx * b.mass) / mass
    const vy = (a.vy * a.mass + b.vy * b.mass) / mass
    const cap = Math.min(this.bounds.w, this.bounds.h) * 0.42
    const r = Math.min(a.r + b.r, cap)
    const child = this.spawn({
      x,
      y,
      vx,
      vy,
      r,
      color: a.color,
      immune: MERGE_IMMUNE,
    })
    child.trail = [{ x, y }]
    this.gloops.push({
      ax: a.x,
      ay: a.y,
      ar: a.r,
      bx: b.x,
      by: b.y,
      br: b.r,
      x: child.x,
      y: child.y,
      r: child.r,
      color: a.color,
      targetId: child.id,
      age: 0,
      duration: GLOOP_DURATION,
    })
    this.onFusion?.(child.r)
  }

  private enforceCap(): void {
    const cap = Math.max(1, Math.round(this.params.maxBalls))
    if (this.balls.length > cap) this.balls.splice(0, this.balls.length - cap)
  }

  private divide(ball: Ball): void {
    const childR = ball.r / 2
    const angle = Math.atan2(ball.vy, ball.vx) + Math.PI / 2
    const tx = Number.isFinite(angle) ? Math.cos(angle) : 1
    const ty = Number.isFinite(angle) ? Math.sin(angle) : 0
    const sep = childR + 2
    const spray = 240 + Math.hypot(ball.vx, ball.vy) * 0.4
    this.spawn({
      x: ball.x + tx * sep,
      y: ball.y + ty * sep,
      vx: ball.vx + tx * spray,
      vy: ball.vy + ty * spray,
      r: childR,
      color: ball.color,
      immune: MITOSIS_IMMUNE,
    })
    this.spawn({
      x: ball.x - tx * sep,
      y: ball.y - ty * sep,
      vx: ball.vx - tx * spray,
      vy: ball.vy - ty * spray,
      r: childR,
      color: ball.color,
      immune: MITOSIS_IMMUNE,
    })
  }

  private recordTrails(): void {
    if (!this.params.trails) return
    for (const b of this.balls) {
      const last = b.trail[b.trail.length - 1]
      if (!last || Math.hypot(b.x - last.x, b.y - last.y) >= TRAIL_SPACING) {
        b.trail.push({ x: b.x, y: b.y })
        if (b.trail.length > TRAIL_LENGTH) b.trail.shift()
      }
    }
  }
}

function bounce(speed: number, restitution: number): number {
  return Math.abs(speed) < REST_SPEED ? 0 : restitution
}

function pairEnergy(a: Ball, b: Ball): number {
  return 0.5 * a.mass * (a.vx * a.vx + a.vy * a.vy) + 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy)
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n))
}

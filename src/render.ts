import { gravityBowls, launchFromAim, nearestAttractor, planOrbit, warpPoint, fieldScale, WARP_GAIN, type Aim, type Attractor, type Blast, type Gloop, type WorldParams } from './model.ts'
import type { Simulator } from './physics.ts'

type Paint = {
  stage: string
  gridA: string
  gridB: string
  ballStroke: string
  aim: string
  aimAccent: string
  arrow: string
  accent: string
  mute: string
  ink: string
}

let paint: Paint = readPaint()

function readPaint(): Paint {
  const s = getComputedStyle(document.documentElement)
  return {
    stage: s.getPropertyValue('--stage').trim() || '#161512',
    gridA: s.getPropertyValue('--grid-a').trim() || 'rgba(232, 224, 208, 0.045)',
    gridB: s.getPropertyValue('--grid-b').trim() || 'rgba(232, 224, 208, 0.09)',
    ballStroke: s.getPropertyValue('--ball-stroke').trim() || 'rgba(18, 16, 12, 0.35)',
    aim: s.getPropertyValue('--aim').trim() || 'rgba(232, 224, 208, 0.55)',
    aimAccent: s.getPropertyValue('--aim-accent').trim() || 'rgba(201, 162, 39, 0.7)',
    arrow: s.getPropertyValue('--arrow').trim() || 'rgba(232, 224, 208, 0.85)',
    accent: s.getPropertyValue('--accent').trim() || '#c9a227',
    mute: s.getPropertyValue('--mute').trim() || '#8a8376',
    ink: s.getPropertyValue('--ink').trim() || '#ece4d6',
  }
}

export function draw(
  ctx: CanvasRenderingContext2D,
  sim: Simulator,
  params: WorldParams,
  aim: Aim | null,
): void {
  const { w, h } = sim.bounds
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = paint.stage
  ctx.fillRect(0, 0, w, h)

  if (params.grid) drawGrid(ctx, w, h, sim.attractors)

  for (const att of sim.attractors) drawAttractor(ctx, att)

  const hiding = new Set<number>()
  for (const gloop of sim.gloops) {
    if (gloop.age < gloop.duration * 0.78) hiding.add(gloop.targetId)
  }

  if (params.trails) {
    for (const b of sim.balls) {
      if (hiding.has(b.id)) continue
      drawTrail(ctx, b.trail, b.color, b.r)
    }
  }

  for (const b of sim.balls) {
    if (hiding.has(b.id)) continue
    drawBall(ctx, b.x, b.y, b.r, b.color)
  }

  for (const gloop of sim.gloops) drawGloop(ctx, gloop)

  for (const blast of sim.blasts) drawBlast(ctx, blast)

  if (aim) {
    if (params.orbits && gravityBowls(sim.attractors).length > 0) {
      drawOrbitAim(ctx, aim, sim, params.radius)
    } else {
      drawAim(ctx, aim, sim.peekColor(), params.radius)
    }
  }
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  attractors: readonly Attractor[],
): void {
  const mobile = window.matchMedia(
    '(max-width: 720px), (orientation: landscape) and (max-height: 520px)',
  ).matches
  const fine = mobile ? 20 : 40
  const coarse = mobile ? 100 : 200
  ctx.save()
  ctx.lineWidth = 1
  if (attractors.length === 0) {
    ctx.beginPath()
    for (let x = 0; x <= w; x += fine) {
      ctx.moveTo(x + 0.5, 0)
      ctx.lineTo(x + 0.5, h)
    }
    for (let y = 0; y <= h; y += fine) {
      ctx.moveTo(0, y + 0.5)
      ctx.lineTo(w, y + 0.5)
    }
    ctx.strokeStyle = paint.gridA
    ctx.stroke()

    ctx.beginPath()
    for (let x = 0; x <= w; x += coarse) {
      ctx.moveTo(x + 0.5, 0)
      ctx.lineTo(x + 0.5, h)
    }
    for (let y = 0; y <= h; y += coarse) {
      ctx.moveTo(0, y + 0.5)
      ctx.lineTo(w, y + 0.5)
    }
    ctx.strokeStyle = paint.gridB
    ctx.stroke()
    ctx.restore()
    return
  }

  const pad = gridOverscan(attractors)
  ctx.strokeStyle = paint.gridA
  strokeWarpedGrid(ctx, w, h, fine, 6, attractors, pad)
  ctx.strokeStyle = paint.gridB
  strokeWarpedGrid(ctx, w, h, coarse, 6, attractors, pad)
  ctx.restore()
}

function gridOverscan(attractors: readonly Attractor[]): number {
  let pull = 0
  for (const att of attractors) {
    if (att.face === 'repel') continue
    pull += att.size * WARP_GAIN
  }
  return Math.ceil(pull) + 80
}

/** 40px lattice on the field; tighter source lines past the edges so warp cannot open a gap. */
function linePositions(len: number, spacing: number, pad: number): number[] {
  const fine = spacing <= 40 ? 8 : spacing
  const start = Math.floor(-pad / fine) * fine
  const end = Math.ceil((len + pad) / fine) * fine
  const xs: number[] = []
  for (let x = start; x <= end; x += fine) {
    if (x >= 0 && x <= len && x % spacing !== 0) continue
    xs.push(x)
  }
  return xs
}

function strokeWarpedGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  spacing: number,
  sample: number,
  attractors: readonly Attractor[],
  pad: number,
): void {
  const xs = linePositions(w, spacing, pad)
  const ys = linePositions(h, spacing, pad)
  const xMin = xs[0] ?? -pad
  const xMax = xs[xs.length - 1] ?? w + pad
  const yMin = ys[0] ?? -pad
  const yMax = ys[ys.length - 1] ?? h + pad

  ctx.beginPath()
  for (const x of xs) {
    let start = true
    for (let y = yMin; y <= yMax; y += sample) {
      const p = warpPoint(x, y, attractors)
      if (start) {
        ctx.moveTo(p.x + 0.5, p.y)
        start = false
      } else ctx.lineTo(p.x + 0.5, p.y)
    }
  }
  for (const y of ys) {
    let start = true
    for (let x = xMin; x <= xMax; x += sample) {
      const p = warpPoint(x, y, attractors)
      if (start) {
        ctx.moveTo(p.x, p.y + 0.5)
        start = false
      } else ctx.lineTo(p.x, p.y + 0.5)
    }
  }
  ctx.stroke()
}

function drawAttractor(ctx: CanvasRenderingContext2D, att: Attractor): void {
  const { x, y } = att
  const s = att.size * fieldScale()
  const accent = paint.accent
  const push = att.face === 'repel'
  const pit = att.face === 'hole'
  ctx.save()

  const haze = ctx.createRadialGradient(x, y, 0, x, y, s * 1.9)
  if (push) {
    haze.addColorStop(0, accent)
    haze.addColorStop(0.14, accent)
    haze.addColorStop(0.28, withAlpha(accent, 0.28))
    haze.addColorStop(0.55, withAlpha(accent, 0.1))
    haze.addColorStop(1, withAlpha(accent, 0))
  } else if (pit) {
    haze.addColorStop(0, '#000000')
    haze.addColorStop(0.08, '#000000')
    haze.addColorStop(0.18, withAlpha(accent, 0.08))
    haze.addColorStop(1, withAlpha(accent, 0))
  } else {
    haze.addColorStop(0, '#000000')
    haze.addColorStop(0.14, '#000000')
    haze.addColorStop(0.28, withAlpha(accent, 0.22))
    haze.addColorStop(0.55, withAlpha(accent, 0.1))
    haze.addColorStop(1, withAlpha(accent, 0))
  }
  ctx.fillStyle = haze
  ctx.beginPath()
  ctx.arc(x, y, s * 1.9, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = accent
  if (pit) {
    const holeRings = [
      { k: 0.4, a: 0.14, w: 1 },
      { k: 0.7, a: 0.3, w: 1.15 },
      { k: 1, a: 0.5, w: 1.5 },
    ]
    for (const ring of holeRings) {
      ctx.globalAlpha = ring.a
      ctx.lineWidth = ring.w
      ctx.beginPath()
      ctx.arc(x, y, s * ring.k, 0, Math.PI * 2)
      ctx.stroke()
    }
  } else {
    for (const k of [0.36, 0.62, 1]) {
      ctx.globalAlpha = 0.18 + (1 - k) * 0.28
      ctx.lineWidth = k === 1 ? 1.6 : 1
      ctx.beginPath()
      ctx.arc(x, y, s * k, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
  ctx.globalAlpha = 1

  ctx.beginPath()
  ctx.arc(x, y, Math.max(3, s * (pit ? 0.17 : 0.18)), 0, Math.PI * 2)
  ctx.fillStyle = push ? accent : '#000000'
  ctx.fill()

  if (push || !pit) {
    const arm = Math.max(2.2, s * 0.055)
    ctx.strokeStyle = push ? withAlpha('#000000', 0.4) : withAlpha(accent, 0.85)
    ctx.lineWidth = Math.max(1, s * 0.012)
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x - arm, y)
    ctx.lineTo(x + arm, y)
    if (push) {
      ctx.moveTo(x, y - arm)
      ctx.lineTo(x, y + arm)
    }
    ctx.stroke()
  }
  ctx.restore()
}

function withAlpha(color: string, alpha: number): string {
  if (color.startsWith('#')) {
    const hex = color.slice(1)
    const n = hex.length === 3
      ? hex.split('').map((c) => c + c).join('')
      : hex
    const r = Number.parseInt(n.slice(0, 2), 16)
    const g = Number.parseInt(n.slice(2, 4), 16)
    const b = Number.parseInt(n.slice(4, 6), 16)
    return `rgba(${r}, ${g}, ${b}, ${alpha})`
  }
  return color
}

function drawTrail(
  ctx: CanvasRenderingContext2D,
  trail: Array<{ x: number; y: number }>,
  color: string,
  r: number,
): void {
  if (trail.length < 2) return
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const n = trail.length
  for (let i = 1; i < n; i++) {
    const t = i / (n - 1)
    ctx.beginPath()
    ctx.moveTo(trail[i - 1].x, trail[i - 1].y)
    ctx.lineTo(trail[i].x, trail[i].y)
    ctx.strokeStyle = color
    ctx.globalAlpha = 0.08 + t * 0.32
    ctx.lineWidth = Math.max(1.2, r * 0.22 * t)
    ctx.stroke()
  }
  ctx.restore()
}

function drawBall(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
): void {
  ctx.save()
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()

  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.strokeStyle = paint.ballStroke
  ctx.lineWidth = Math.max(1, r * 0.06)
  ctx.stroke()

  ctx.beginPath()
  ctx.ellipse(x - r * 0.28, y - r * 0.32, r * 0.38, r * 0.26, -0.45, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.38)'
  ctx.fill()
  ctx.restore()
}

function drawGloop(ctx: CanvasRenderingContext2D, gloop: Gloop): void {
  const t = Math.min(1, gloop.age / gloop.duration)
  const ease = 1 - (1 - t) ** 3
  const ax = gloop.ax + (gloop.x - gloop.ax) * ease
  const ay = gloop.ay + (gloop.y - gloop.ay) * ease
  const bx = gloop.bx + (gloop.x - gloop.bx) * ease
  const by = gloop.by + (gloop.y - gloop.by) * ease
  const ar = gloop.ar + (gloop.r - gloop.ar) * ease
  const br = gloop.br + (gloop.r - gloop.br) * ease
  const pulse = 1 + Math.sin(t * Math.PI) * 0.22
  const mx = (ax + bx) / 2
  const my = (ay + by) / 2

  ctx.save()
  ctx.translate(mx, my)
  ctx.scale(pulse, 1 / Math.sqrt(pulse))
  ctx.translate(-mx, -my)
  ctx.fillStyle = gloop.color
  fillGoo(ctx, ax, ay, ar, bx, by, br)

  ctx.beginPath()
  ctx.ellipse(ax - ar * 0.28, ay - ar * 0.32, ar * 0.34, ar * 0.22, -0.45, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)'
  ctx.fill()
  ctx.restore()
}

function fillGoo(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  r1: number,
  x2: number,
  y2: number,
  r2: number,
): void {
  ctx.beginPath()
  ctx.arc(x1, y1, r1, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(x2, y2, r2, 0, Math.PI * 2)
  ctx.fill()

  const dx = x2 - x1
  const dy = y2 - y1
  const d = Math.hypot(dx, dy)
  if (d < 0.8) return

  const nx = dx / d
  const ny = dy / d
  const px = -ny
  const py = nx
  const pinch = Math.max(0.15, 1 - d / (r1 + r2 + 10))
  const neck = Math.min(r1, r2) * (0.4 + pinch * 0.95)

  ctx.beginPath()
  ctx.moveTo(x1 + px * r1, y1 + py * r1)
  ctx.bezierCurveTo(
    x1 + nx * d * 0.35 + px * neck,
    y1 + ny * d * 0.35 + py * neck,
    x2 - nx * d * 0.35 + px * neck,
    y2 - ny * d * 0.35 + py * neck,
    x2 + px * r2,
    y2 + py * r2,
  )
  ctx.lineTo(x2 - px * r2, y2 - py * r2)
  ctx.bezierCurveTo(
    x2 - nx * d * 0.35 - px * neck,
    y2 - ny * d * 0.35 - py * neck,
    x1 + nx * d * 0.35 - px * neck,
    y1 + ny * d * 0.35 - py * neck,
    x1 - px * r1,
    y1 - py * r1,
  )
  ctx.closePath()
  ctx.fill()
}

function drawBlast(ctx: CanvasRenderingContext2D, blast: Blast): void {
  const t = Math.min(1, blast.age / blast.duration)
  const ease = 1 - (1 - t) * (1 - t)
  const radius = 8 + ease * blast.maxR
  const fade = (1 - t) ** 1.35
  const blurPx = Math.max(14, radius * 0.18)
  const pad = blurPx * 2
  const size = Math.max(2, Math.ceil((radius + pad) * 2))
  const cx = size / 2
  const cy = size / 2

  const layer = blastLayer(size)
  const g = layer.getContext('2d')
  if (!g) return
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.clearRect(0, 0, size, size)
  g.globalCompositeOperation = 'lighter'

  const wash = g.createRadialGradient(cx, cy, 0, cx, cy, radius)
  wash.addColorStop(0, `hsla(48, 100%, 96%, ${0.95 * fade})`)
  wash.addColorStop(0.16, `hsla(8, 95%, 62%, ${0.7 * fade})`)
  wash.addColorStop(0.32, `hsla(42, 95%, 58%, ${0.58 * fade})`)
  wash.addColorStop(0.48, `hsla(118, 75%, 56%, ${0.46 * fade})`)
  wash.addColorStop(0.64, `hsla(192, 88%, 62%, ${0.32 * fade})`)
  wash.addColorStop(0.8, `hsla(268, 82%, 68%, ${0.16 * fade})`)
  wash.addColorStop(1, 'hsla(300, 80%, 70%, 0)')
  g.fillStyle = wash
  g.beginPath()
  g.arc(cx, cy, radius, 0, Math.PI * 2)
  g.fill()

  const inner = radius * (0.22 + t * 0.18)
  const segments = 32
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2
    const a1 = ((i + 1) / segments) * Math.PI * 2
    const hue = (i / segments) * 360 + t * 90
    g.beginPath()
    g.arc(cx, cy, radius * 0.92, a0, a1)
    g.arc(cx, cy, inner, a1, a0, true)
    g.closePath()
    g.fillStyle = `hsla(${hue}, 92%, 62%, ${0.78 * fade})`
    g.fill()
  }

  g.globalCompositeOperation = 'destination-in'
  const veil = g.createRadialGradient(cx, cy, 0, cx, cy, radius)
  veil.addColorStop(0, 'rgba(0,0,0,1)')
  veil.addColorStop(0.52, 'rgba(0,0,0,0.9)')
  veil.addColorStop(0.78, 'rgba(0,0,0,0.28)')
  veil.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = veil
  g.beginPath()
  g.arc(cx, cy, radius, 0, Math.PI * 2)
  g.fill()

  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.filter = `blur(${blurPx}px)`
  ctx.drawImage(layer, blast.x - cx, blast.y - cy)
  ctx.restore()
}

const blastScratch = document.createElement('canvas')

function blastLayer(size: number): HTMLCanvasElement {
  if (blastScratch.width !== size || blastScratch.height !== size) {
    blastScratch.width = size
    blastScratch.height = size
  }
  return blastScratch
}

function drawOrbitAim(
  ctx: CanvasRenderingContext2D,
  aim: Aim,
  sim: Simulator,
  radius: number,
): void {
  const att = nearestAttractor(gravityBowls(sim.attractors), aim.x, aim.y)
  if (!att) {
    drawAim(ctx, aim, sim.peekColor(), radius)
    return
  }
  const shot = planOrbit(att, sim.bounds, aim.x, aim.y, aim.px, aim.py, radius)
  const r = Math.max(4, radius)
  const color = sim.peekColor()

  ctx.save()
  ctx.beginPath()
  ctx.arc(att.x, att.y, shot.r, 0, Math.PI * 2)
  ctx.strokeStyle = paint.aimAccent
  ctx.setLineDash([4, 6])
  ctx.lineWidth = 1.25
  ctx.stroke()
  ctx.setLineDash([])

  ctx.beginPath()
  ctx.arc(shot.x, shot.y, r, 0, Math.PI * 2)
  ctx.fillStyle = withAlpha(color, 0.16)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(shot.x, shot.y, r, 0, Math.PI * 2)
  ctx.strokeStyle = color
  ctx.setLineDash([3, 4])
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.setLineDash([])

  const speed = Math.hypot(shot.vx, shot.vy)
  const mag = speed || 1
  const len = Math.min(200, Math.max(28, speed / 9))
  arrow(ctx, shot.x, shot.y, shot.x + (shot.vx / mag) * len, shot.y + (shot.vy / mag) * len)
  ctx.restore()
}

function drawAim(ctx: CanvasRenderingContext2D, aim: Aim, color: string, radius: number): void {
  const { vx, vy } = launchFromAim(aim)
  const pull = Math.hypot(aim.x - aim.px, aim.y - aim.py)
  const r = Math.max(4, radius)

  ctx.save()
  ctx.beginPath()
  ctx.arc(aim.x, aim.y, r, 0, Math.PI * 2)
  ctx.fillStyle = withAlpha(color, 0.16)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(aim.x, aim.y, r, 0, Math.PI * 2)
  ctx.strokeStyle = color
  ctx.setLineDash([3, 4])
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.setLineDash([])

  ctx.beginPath()
  ctx.moveTo(aim.px, aim.py)
  ctx.lineTo(aim.x, aim.y)
  ctx.strokeStyle = paint.aimAccent
  ctx.lineWidth = 1.5
  ctx.stroke()

  const speed = Math.hypot(vx, vy)
  if (pull > 6 && speed > 0) {
    const len = Math.min(220, speed / 9)
    const mag = speed || 1
    arrow(ctx, aim.x, aim.y, aim.x + (vx / mag) * len, aim.y + (vy / mag) * len)
  }
  ctx.restore()
}

function arrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): void {
  const angle = Math.atan2(y2 - y1, x2 - x1)
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.strokeStyle = paint.arrow
  ctx.lineWidth = 1.75
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(x2, y2)
  ctx.lineTo(x2 - 10 * Math.cos(angle - 0.45), y2 - 10 * Math.sin(angle - 0.45))
  ctx.lineTo(x2 - 10 * Math.cos(angle + 0.45), y2 - 10 * Math.sin(angle + 0.45))
  ctx.closePath()
  ctx.fillStyle = paint.arrow
  ctx.fill()
}

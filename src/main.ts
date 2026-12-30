import './style.css'
import { playFission, playFusion, unlockAudio } from './audio.ts'
import { defaultParams, type Aim, type AttractorFace, type AttractorSize } from './model.ts'
import { Simulator } from './physics.ts'
import { draw } from './render.ts'
import { mountControls } from './ui.ts'

const appEl = document.querySelector<HTMLElement>('#app')
const canvasEl = document.querySelector<HTMLCanvasElement>('#world')
const stageEl = document.querySelector<HTMLElement>('.stage')
if (!appEl || !canvasEl || !stageEl) throw new Error('Missing stage markup')

const app = appEl
const canvas = canvasEl
const stage = stageEl
const context = canvas.getContext('2d')
if (!context) throw new Error('Canvas 2D is unavailable')
const ctx = context

const params = defaultParams()
const sim = new Simulator(params, { w: 1, h: 1 })
sim.onFission = playFission
sim.onFusion = playFusion
const ui = mountControls({ app, params, sim })

window.addEventListener('pointerdown', unlockAudio, { capture: true })
window.addEventListener('keydown', unlockAudio, { capture: true })

let aim: Aim | null = null
let attractorDrag: {
  size: AttractorSize
  face: AttractorFace
  from: 'tray' | 'field'
  id: number | null
  x: number
  y: number
  moved: boolean
} | null = null
const attractorGhost = document.querySelector<HTMLElement>('#attractor-ghost')
const attractorTokens = document.querySelectorAll<HTMLElement>('[data-attractor]')
let wellTap: { id: number; t: number } | null = null
const faceCycles = new Map<number, number>()
let last = performance.now()
let fps = 60
let fpsAccum = 0
let fpsFrames = 0
let seeded = false

function fit(): void {
  const rect = stage.getBoundingClientRect()
  const bar = stage.querySelector('.hud-bar')
  let barH = 0
  if (bar) {
    const pos = getComputedStyle(bar).position
    if (pos !== 'absolute' && pos !== 'fixed') barH = bar.getBoundingClientRect().height
  }
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = Math.max(1, Math.floor(rect.width))
  const h = Math.max(1, Math.floor(rect.height - barH))
  canvas.width = Math.floor(w * dpr)
  canvas.height = Math.floor(h * dpr)
  canvas.style.width = `${w}px`
  canvas.style.height = `${h}px`
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  sim.resize(w, h)
  if (!seeded && w > 40 && h > 40) {
    sim.seed()
    seeded = true
  }
}

function localPoint(event: PointerEvent): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect()
  return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}

canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return
  const p = localPoint(event)
  const att = sim.attractorAt(p.x, p.y)
  if (att) {
    const now = performance.now()
    if (wellTap && wellTap.id === att.id && now - wellTap.t < 400) {
      const n = (faceCycles.get(att.id) ?? 0) + 1
      wellTap = null
      if (n >= 4) {
        faceCycles.delete(att.id)
        sim.removeAttractor(att.id)
      } else {
        faceCycles.set(att.id, n)
        sim.cycleFace(att.id)
      }
      event.preventDefault()
      return
    }
    beginAttractorDrag(att.size, att.face, 'field', event, att.id)
    return
  }
  wellTap = null
  aim = { x: p.x, y: p.y, px: p.x, py: p.y }
  capturePointer(canvas, event)
})

canvas.addEventListener('pointermove', (event) => {
  const p = localPoint(event)
  if (aim) {
    aim.px = p.x
    aim.py = p.y
    return
  }
  if (attractorDrag) return
  canvas.style.cursor = sim.attractorAt(p.x, p.y) ? 'grab' : ''
})

function release(event: PointerEvent): void {
  if (attractorDrag) return
  if (!aim) return
  const p = localPoint(event)
  aim.px = p.x
  aim.py = p.y
  sim.fire(aim)
  aim = null
}

canvas.addEventListener('pointerup', release)
canvas.addEventListener('pointercancel', () => {
  aim = null
})
canvas.addEventListener('dblclick', (event) => {
  event.preventDefault()
})
canvas.addEventListener('contextmenu', (event) => {
  event.preventDefault()
  if (attractorDrag) return
  const p = localPoint(event)
  const att = sim.attractorAt(p.x, p.y)
  if (att) sim.removeAttractor(att.id)
})

for (const token of attractorTokens) {
  token.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    const size = Number(token.dataset.attractor) as AttractorSize
    event.preventDefault()
    beginAttractorDrag(size, tokenFace(token), 'tray', event)
  })
}

function beginAttractorDrag(
  size: AttractorSize,
  face: AttractorFace,
  from: 'tray' | 'field',
  event: PointerEvent,
  id: number | null = null,
): void {
  attractorDrag = { size, face, from, id, x: event.clientX, y: event.clientY, moved: false }
  aim = null
  canvas.style.cursor = 'grabbing'
  capturePointer(event.currentTarget instanceof HTMLElement ? event.currentTarget : canvas, event)
  window.addEventListener('pointermove', onAttractorMove)
  window.addEventListener('pointerup', onAttractorUp)
  window.addEventListener('pointercancel', onAttractorUp)
  onAttractorMove(event)
}

function onAttractorMove(event: PointerEvent): void {
  if (!attractorDrag) return
  if (!attractorDrag.moved) {
    const drift = Math.hypot(event.clientX - attractorDrag.x, event.clientY - attractorDrag.y)
    if (drift > 8) attractorDrag.moved = true
  }
  const zone = zoneAt(event)
  const { size, face, from } = attractorDrag
  if (zone === 'stage') {
    hideAttractorGhost()
    const p = localPoint(event)
    if (attractorDrag.id == null) {
      attractorDrag.id = sim.spawnAttractor(size, p.x, p.y, face).id
    } else {
      sim.moveAttractor(attractorDrag.id, p.x, p.y)
    }
  } else if (from === 'tray') {
    if (attractorDrag.id != null) {
      sim.removeAttractor(attractorDrag.id)
      attractorDrag.id = null
    }
    showAttractorGhost(event, size, face)
  } else {
    hideAttractorGhost()
  }
  syncAttractorTray()
}

function onAttractorUp(event: PointerEvent): void {
  if (!attractorDrag) return
  const { from, id, moved } = attractorDrag
  const zone = zoneAt(event)
  if (id != null && (zone === 'sidebar' || (from === 'tray' && zone !== 'stage'))) {
    sim.removeAttractor(id)
    wellTap = null
  } else if (from === 'field' && id != null && !moved) {
    wellTap = { id, t: performance.now() }
  } else {
    wellTap = null
  }
  attractorDrag = null
  canvas.style.cursor = ''
  hideAttractorGhost()
  syncAttractorTray()
  window.removeEventListener('pointermove', onAttractorMove)
  window.removeEventListener('pointerup', onAttractorUp)
  window.removeEventListener('pointercancel', onAttractorUp)
}

function zoneAt(event: PointerEvent): 'stage' | 'sidebar' | 'other' {
  const el = document.elementFromPoint(event.clientX, event.clientY)
  if (!el) return 'other'
  if (el.closest('#sidebar') || el.closest('#toggle-controls') || el.closest('#dock') || el.closest('#settings')) return 'sidebar'
  if (el.closest('.stage')) return 'stage'
  return 'other'
}

function tokenFace(token: HTMLElement): AttractorFace {
  const face = token.dataset.face
  if (face === 'repel' || face === 'hole') return face
  return 'bowl'
}

function showAttractorGhost(event: PointerEvent, size: AttractorSize, face: AttractorFace): void {
  if (!attractorGhost) return
  const span = size * 0.72
  attractorGhost.hidden = false
  attractorGhost.classList.toggle('is-repel', face === 'repel')
  attractorGhost.classList.toggle('is-hole', face === 'hole')
  attractorGhost.style.width = `${span}px`
  attractorGhost.style.height = `${span}px`
  attractorGhost.style.left = `${event.clientX}px`
  attractorGhost.style.top = `${event.clientY}px`
}

function hideAttractorGhost(): void {
  if (attractorGhost) attractorGhost.hidden = true
}

function syncAttractorTray(): void {
  for (const token of attractorTokens) {
    const size = Number(token.dataset.attractor) as AttractorSize
    const face = tokenFace(token)
    const dragging =
      attractorDrag?.from === 'tray' &&
      attractorDrag.size === size &&
      attractorDrag.face === face
    token.classList.toggle('is-dragging', dragging)
    token.setAttribute('aria-grabbed', dragging ? 'true' : 'false')
  }
}

function capturePointer(el: HTMLElement, event: PointerEvent): void {
  if (!el.setPointerCapture) return
  try {
    el.setPointerCapture(event.pointerId)
  } catch {
    // Synthetic events may not have an active pointer.
  }
}

new ResizeObserver(fit).observe(stage)
fit()

function frame(now: number): void {
  const dt = Math.min((now - last) / 1000, 1 / 30)
  last = now
  fpsAccum += dt
  fpsFrames += 1
  if (fpsAccum >= 0.4) {
    fps = fpsFrames / fpsAccum
    fpsAccum = 0
    fpsFrames = 0
  }
  if (sim.running) sim.step(dt)
  sim.advanceEffects(dt)
  draw(ctx, sim, params, aim)
  ui.refreshHud(fps)
  syncAttractorTray()
  requestAnimationFrame(frame)
}

requestAnimationFrame(frame)

import { applyPoolPreset, applySpacePreset, formatParam, gravityBowls, type WorldParams } from './model.ts'
import { isMuted, setMuted } from './audio.ts'
import type { Simulator } from './physics.ts'

const STORAGE_KEY = 'ballistica.controls'
const MUTE_KEY = 'ballistica.muted'

export function mountControls(opts: {
  app: HTMLElement
  params: WorldParams
  sim: Simulator
}): { refreshHud: (fps: number) => void } {
  const { app, params, sim } = opts
  const playBtn = must('#btn-play')
  const muteBtn = must('#btn-mute')
  const toggleBtn = must('#toggle-controls')
  const toggleLabel = must('.toggle-label')
  const trailsSwitch = must('#trails')
  const gridSwitch = must('#grid')
  const orbitsSwitch = must('#orbits')
  const fissionSwitch = must('#mitosis')
  const fusionSwitch = must('#colorMerging')
  const hint = must('#hint')
  const statBalls = must('#stat-balls')
  const statEnergy = must('#stat-energy')

  for (const input of document.querySelectorAll<HTMLInputElement>('[data-param]')) {
    const key = input.dataset.param as keyof WorldParams
    syncInput(input, params[key])
    syncOutput(input, params)
    input.addEventListener('input', () => {
      const value = input.type === 'checkbox' ? input.checked : Number(input.value)
      ;(params[key] as typeof value) = value
      syncOutput(input, params)
    })
  }

  const stored = localStorage.getItem(STORAGE_KEY)
  if (stored === '0') setCollapsed(true)
  else syncToggle(false)

  bindSwitch(trailsSwitch, params.trails, (on) => {
    params.trails = on
  })
  bindSwitch(gridSwitch, params.grid, (on) => {
    params.grid = on
  })
  bindSwitch(fissionSwitch, params.mitosis, (on) => {
    params.mitosis = on
  })
  bindSwitch(fusionSwitch, params.colorMerging, (on) => {
    params.colorMerging = on
  })
  bindSwitch(orbitsSwitch, params.orbits, (on) => {
    params.orbits = on
    if (on) {
      applySpacePreset(params)
      sim.seed()
    } else {
      applyPoolPreset(params)
      sim.clearAttractors()
      sim.seed()
    }
    paintParams()
    syncModeField(on)
    syncOrbitCopy()
  })

  mountTips()
  mountCoach()

  playBtn.addEventListener('click', () => setRunning(!sim.running))
  muteBtn.addEventListener('click', () => setSoundMuted(!isMuted()))
  must('#btn-refresh').addEventListener('click', () => sim.seed())
  must('#btn-scatter').addEventListener('click', () => sim.scatter())
  toggleBtn.addEventListener('click', () => setCollapsed(!app.classList.contains('is-collapsed')))

  window.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLButtonElement) return
    if (event.key === ' ') {
      event.preventDefault()
      setRunning(!sim.running)
    } else if (event.key === '[' || event.key === 'Escape') {
      setCollapsed(!app.classList.contains('is-collapsed'))
    } else if (event.key === 'r' || event.key === 'R') {
      sim.seed()
    } else if (event.key === 'm' || event.key === 'M') {
      setSoundMuted(!isMuted())
    } else if (event.key === 'c' || event.key === 'C') {
      sim.clear()
    }
  })

  function setRunning(next: boolean): void {
    sim.running = next
    syncPlay()
  }

  function syncPlay(): void {
    const label = sim.running ? 'Pause' : 'Play'
    playBtn.classList.toggle('is-paused', !sim.running)
    playBtn.dataset.tip = sim.running
      ? 'Freeze the balls so you can look around.'
      : 'Start the balls moving again.'
    playBtn.setAttribute('aria-label', label)
    refreshTip(playBtn)
  }

  function setSoundMuted(next: boolean): void {
    setMuted(next)
    syncMute()
    localStorage.setItem(MUTE_KEY, next ? '1' : '0')
  }

  function syncMute(): void {
    const quiet = isMuted()
    muteBtn.classList.toggle('is-muted', quiet)
    muteBtn.setAttribute('aria-pressed', quiet ? 'true' : 'false')
    muteBtn.setAttribute('aria-label', quiet ? 'Unmute' : 'Mute')
    muteBtn.dataset.tip = quiet
      ? 'Turn the pops and gloops back on.'
      : 'Quiet the pops and gloops.'
    refreshTip(muteBtn)
  }

  function setCollapsed(collapsed: boolean): void {
    app.classList.toggle('is-collapsed', collapsed)
    syncToggle(collapsed)
    localStorage.setItem(STORAGE_KEY, collapsed ? '0' : '1')
  }

  function syncToggle(collapsed: boolean): void {
    const label = collapsed ? 'Show' : 'Hide'
    toggleLabel.textContent = label
    toggleBtn.dataset.tip = collapsed
      ? 'Bring the control panel back so you can change things.'
      : 'Tuck this panel away so you can see more of the bouncing balls.'
    toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true')
    toggleBtn.setAttribute('aria-label', label)
    refreshTip(toggleBtn)
  }

  function bindSwitch(el: HTMLElement, on: boolean, set: (next: boolean) => void): void {
    setSwitch(el, on)
    el.addEventListener('click', () => {
      const next = el.getAttribute('aria-checked') !== 'true'
      setSwitch(el, next)
      set(next)
    })
  }

  function setSwitch(el: HTMLElement, on: boolean): void {
    el.setAttribute('aria-checked', on ? 'true' : 'false')
  }

  function syncModeField(orbit: boolean): void {
    const field = document.querySelector('.mode-field')
    field?.classList.toggle('is-orbit', orbit)
    orbitsSwitch.setAttribute('aria-label', orbit ? 'Orbit Mode' : 'Pool Mode')
  }

  function refreshHud(_fps: number): void {
    statBalls.textContent = String(sim.balls.length)
    statEnergy.textContent = formatEnergy(sim.energy())
    hint.hidden = sim.balls.length > 0
    if (sim.balls.length > 0) hint.textContent = ''
    else if (params.orbits) {
      hint.textContent = gravityBowls(sim.attractors).length
        ? 'Click to orbit · refresh for a solar system'
        : 'Drop a bowl, then click to orbit'
    } else {
      hint.textContent = 'Click to drop · drag to fire'
    }
  }

  function paintParams(): void {
    for (const el of document.querySelectorAll<HTMLInputElement>('[data-param]')) {
      const param = el.dataset.param as keyof WorldParams
      syncInput(el, params[param])
      syncOutput(el, params)
    }
    setSwitch(trailsSwitch, params.trails)
    setSwitch(fissionSwitch, params.mitosis)
    setSwitch(fusionSwitch, params.colorMerging)
  }

  function syncOrbitCopy(): void {
    const refresh = must('#btn-refresh')
    refresh.dataset.tip = params.orbits
      ? 'Wipe the balls and build a little solar system around a bowl.'
      : 'Wipe the range clean and start over with a new scatter of balls.'
    refreshTip(refresh)
  }

  syncPlay()
  if (localStorage.getItem(MUTE_KEY) === '0') setMuted(false)
  syncMute()
  syncOrbitCopy()
  syncModeField(params.orbits)
  return { refreshHud }
}

function syncInput(input: HTMLInputElement, value: number | boolean): void {
  if (input.type === 'checkbox') input.checked = Boolean(value)
  else input.value = String(value)
}

function syncOutput(input: HTMLInputElement, params: WorldParams): void {
  const key = input.dataset.param as keyof WorldParams
  const outId = input.dataset.out
  if (!outId) return
  const output = document.getElementById(outId)
  if (output) output.textContent = formatParam(key, params[key])
}

function formatEnergy(n: number): string {
  if (n < 1000) return n.toFixed(0)
  if (n < 1_000_000) return `${(n / 1000).toFixed(1)}k`
  return `${(n / 1_000_000).toFixed(2)}M`
}

function must(selector: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(selector)
  if (!el) throw new Error(`Missing ${selector}`)
  return el
}

function mountCoach(): void {
  const coach = must('#coach')
  const stage = must('.stage')
  const veil = coach.querySelector('.coach-veil')
  const prev = must('#coach-prev')
  const next = must('#coach-next')
  const close = must('#coach-close')
  const help = must('#hud-help')
  const panes = [...coach.querySelectorAll<HTMLElement>('.coach-pane')]
  const last = panes.length - 1
  let step = 0
  let hideTimer = 0
  stage.classList.add('is-coaching')

  function showStep(index: number): void {
    step = Math.max(0, Math.min(last, index))
    coach.dataset.step = String(step)
    prev.hidden = step === 0
    next.hidden = step === last
    for (const pane of panes) {
      const on = Number(pane.dataset.step) === step
      pane.hidden = !on
      pane.classList.remove('is-on')
      if (on) {
        void pane.offsetWidth
        pane.classList.add('is-on')
      }
    }
  }

  function dismiss(): void {
    if (coach.hidden) return
    stage.classList.remove('is-coaching')
    coach.classList.add('is-out')
    window.clearTimeout(hideTimer)
    hideTimer = window.setTimeout(() => {
      coach.hidden = true
    }, 240)
  }

  function openGuide(): void {
    window.clearTimeout(hideTimer)
    coach.hidden = false
    coach.classList.remove('is-out')
    stage.classList.add('is-coaching')
    showStep(0)
  }

  function onVeil(event: Event): void {
    event.preventDefault()
    event.stopPropagation()
    dismiss()
  }

  prev.addEventListener('click', (event) => {
    event.stopPropagation()
    showStep(step - 1)
  })
  next.addEventListener('click', (event) => {
    event.stopPropagation()
    showStep(step + 1)
  })
  close.addEventListener('click', (event) => {
    event.stopPropagation()
    dismiss()
  })
  help.addEventListener('click', (event) => {
    event.stopPropagation()
    openGuide()
  })
  veil?.addEventListener('pointerdown', onVeil)
  veil?.addEventListener('click', onVeil)
  window.addEventListener('keydown', (event) => {
    if (coach.hidden) return
    if (event.key === 'Escape') dismiss()
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      showStep(step + 1)
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      showStep(step - 1)
    }
  })

  showStep(0)
}

let tipEl: HTMLElement | null = null
let tipActive: HTMLElement | null = null

function mountTips(): void {
  const tip = document.createElement('div')
  tip.className = 'tip'
  tip.id = 'control-tip'
  tip.setAttribute('role', 'tooltip')
  document.body.appendChild(tip)
  tipEl = tip

  let showTimer = 0
  let hideTimer = 0

  function show(el: HTMLElement): void {
    const text = el.dataset.tip
    if (!text) return
    window.clearTimeout(hideTimer)
    window.clearTimeout(showTimer)
    showTimer = window.setTimeout(() => {
      tipActive = el
      tip.textContent = text
      tip.dataset.show = '1'
      placeTip(el)
    }, 80)
  }

  function hide(): void {
    window.clearTimeout(showTimer)
    hideTimer = window.setTimeout(() => {
      tip.dataset.show = '0'
      tipActive = null
    }, 40)
  }

  for (const el of document.querySelectorAll<HTMLElement>('[data-tip]')) {
    el.addEventListener('pointerenter', () => show(el))
    el.addEventListener('pointerleave', hide)
    el.addEventListener('focusin', () => show(el))
    el.addEventListener('focusout', hide)
  }

  must('.sidebar-inner').addEventListener(
    'scroll',
    () => {
      if (tipActive && tip.dataset.show === '1') placeTip(tipActive)
    },
    { passive: true },
  )
}

function refreshTip(el: HTMLElement): void {
  if (!tipEl || tipActive !== el || tipEl.dataset.show !== '1') return
  tipEl.textContent = el.dataset.tip ?? ''
  placeTip(el)
}

function placeTip(el: HTMLElement): void {
  if (!tipEl) return
  const r = el.getBoundingClientRect()
  const gap = 10
  const w = tipEl.offsetWidth
  const h = tipEl.offsetHeight
  let left = r.left - w - gap
  let top = r.top + (r.height - h) / 2
  if (left < 8) {
    left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8)
    top = r.bottom + gap
  }
  top = Math.min(Math.max(8, top), window.innerHeight - h - 8)
  tipEl.style.left = `${Math.round(left)}px`
  tipEl.style.top = `${Math.round(top)}px`
}

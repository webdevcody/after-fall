import './interface.css'
import {createReadout, waveLabel} from '../shared/hud.js'

const icons = {
  headphones: 'M3 15v-3a9 9 0 0 1 18 0v3M3 14a2 2 0 0 1 2-2h2v9H5a2 2 0 0 1-2-2Zm18 0a2 2 0 0 0-2-2h-2v9h2a2 2 0 0 0 2-2Z',
  lamp: 'M4 9h9l4-3h3v12h-3l-4-3H4ZM17 7v10M8 12h2',
  crouch: 'M13 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0M4 20h6l-3-6 4-6 3 4h6M7 14h8l2 6'
}
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`
const radiation = `<svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
  <circle cx="16" cy="16" r="3.2"/>
  <path id="af-blade" d="M29 8A15 15 0 0 1 29 23.5L20.4 18.5A5 5 0 0 0 20.4 13.5Z"/>
  <use href="#af-blade" transform="rotate(120 16 16)"/><use href="#af-blade" transform="rotate(-120 16 16)"/>
</svg>`
const bindings = [
  ['Move', 'W A S D'], ['Look', 'Mouse / arrows'], ['Sprint', 'Shift'], ['Crouch', 'C / Ctrl'],
  ['Jump', 'Space'], ['Escape grab / pin', 'Tap Space once'], ['Pick up', 'E'], ['Flashlight', 'F'], ['Pause', 'Esc'],
  ['Attack', 'Left click'], ['Aim', 'RMB / Option / Alt / Z'], ['Reload', 'R'], ['Ranged slot 1', '1'],
  ['Ranged slot 2', '2'], ['Melee slot', '3'], ['Check status', 'Hold Tab'],
  ['Toggle sound', 'M'], ['Toggle HUD', 'H']
]
const button = (id, label, extra = '') =>
  `<button type="button" data-action="${id}" class="af-item"><span>${label}</span>${extra}</button>`
const label = text => `<div class="af-label">${radiation}<span>${text}</span></div>`
const heading = title => `<h1>${title}</h1>`
const back = button('back', 'Back', '<kbd>Esc</kbd>')
const controls = `<dl class="af-bindings">${bindings.map(([name, key]) =>
  `<div><dt>${name}</dt><dd><kbd>${key}</kbd></dd></div>`).join('')}</dl>`
const number = new Intl.NumberFormat('en-US', {maximumFractionDigits:0})
const two = n => String(Math.trunc(n)).padStart(2, '0')
const clock = seconds => Math.floor(seconds / 60) + ':' + two(seconds % 60)
const persistent = `
  <div class="af-screen" hidden>
    <div role="dialog" aria-modal="true" aria-label="Afterfall" class="af-panel"></div>
    <div class="af-footer">${icon('headphones')} Headphones recommended</div>
  </div>
  <div class="af-hud" hidden>
    <div class="af-round">
      <div class="af-counter"><span class="af-wave"></span><span class="af-timer" role="timer" aria-label="Next wave"></span></div>
      <div class="af-progress"><i></i></div>
      <div class="af-hostiles"></div>
    </div>
    <div class="af-tally">
      <div class="af-points">Score <span class="af-score"></span></div>
      <div class="af-kills"></div>
      <div class="af-gain" hidden></div>
    </div>
    <div class="af-reticle" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <div class="af-hit" hidden></div>
    <div class="af-prompt" role="status" hidden><kbd></kbd><span></span></div>
    <div class="af-notice">
      <div role="alert" class="af-warning" hidden></div>
      <div role="status" class="af-incoming" hidden><span></span><strong></strong></div>
      <div role="status" class="af-message"></div>
    </div>
    <div class="af-tip" hidden>Hold <kbd>Tab</kbd> for status <span>·</span> <kbd>Esc</kbd> for controls</div>
    <div class="af-indicators">
      <span class="af-torch" aria-label="Flashlight on">${icon('lamp')}</span>
      <span class="af-low" aria-label="Crouched">${icon('crouch')}</span>
    </div>
    <ol class="af-slots" aria-label="Weapon slots" hidden>
      ${[1,2,3].map(n=>`<li><kbd>${n}</kbd><span></span></li>`).join('')}
    </ol>
    <div class="af-inventory">
      <div class="af-reload"></div>
      <div class="af-ammo"><span class="af-loaded"></span><span class="af-reserve"></span></div>
    </div>
  </div>
  <div class="af-grab" role="alert" aria-atomic="true" hidden>
    <div><strong hidden></strong> <span></span> <kbd>Space</kbd> <span></span></div>
  </div>`

function records({bestScore, bestWave}, newBest) {
  return `<div class="af-record">${newBest ? 'New best' : 'High score'} <b>${number.format(bestScore)}</b>
    <span></span> Top wave <b>${two(bestWave)}</b></div>`
}

function summary(s) {
  const stats = {
    Score: number.format(s.score),
    Wave: two(s.wave),
    Kills: number.format(s.kills),
    Time: clock(s.time)
  }
  return `<dl class="af-summary">${Object.entries(stats).map(([name, value]) =>
    `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>`
}

function menu(s, page, previousBest) {
  if (page === 'controls') return heading('Controls') + controls + back
  if (page === 'settings') return heading('Settings')
    + button('mute', 'Sound', '<output></output>')
    + `<label class="af-item af-slider">Sensitivity
        <input aria-label="Mouse sensitivity" type="range" min="0.2" max="2.5" step="0.05"/>
        <output></output></label>`
    + button('display', 'HUD', '<output></output>')
    + button('motion', 'Reduced motion', '<output></output>')
    + (document.fullscreenEnabled ? button('fullscreen', 'Fullscreen', '<output></output>') : '')
    + back
  if (page === 'quit') return heading('End run?')
    + '<p>Your current run will end.</p>' + button('back', 'Cancel') + button('menu', 'Main menu')
  const options = button('controls', 'Controls') + button('settings', 'Settings')
  if (s.mode === 'paused') return heading('Paused') + summary(s)
    + button('resume', 'Resume') + options + button('quit', 'Main menu')
  if (s.mode === 'dead') return label('Hollow Creek') + heading('Overrun') + summary(s)
    + records(s, s.score > previousBest) + button('retry', 'Try again') + button('menu', 'Main menu')
  return label('Hollow Creek') + heading(`<img src="${import.meta.env.BASE_URL}interface/afterfall.svg" alt="Afterfall"/>`)
    + '<div class="af-tagline">Endless survival</div>'
    + button('start', 'Start run') + options
    + (s.bestWave || s.bestScore ? records(s) : '')
}

const text = (el, value) => {
  if (el.textContent !== String(value)) el.textContent = value
}
const show = (el, visible) => {
  if (el.hidden === Boolean(visible)) el.hidden = !visible
}

export function createInterface(ctx) {
  const {state} = ctx
  const root = document.createElement('div')
  root.className = 'af-root'
  root.innerHTML = persistent
  document.body.append(root)
  const get = name => root.querySelector('.af-' + name)
  const screen = get('screen'), panel = get('panel'), hud = get('hud'), grab = get('grab')
  const [pinLabel,escapeVerb,,escapeInstruction] = grab.firstElementChild.children
  const ui = Object.fromEntries([...hud.querySelectorAll('[class]')].map(el => [el.className.slice(3), el]))
  const key = ui.prompt.querySelector('kbd'), prompt = ui.prompt.querySelector('span')
  const readout = createReadout()
  let previousSlots
  const waveBar = ui.progress.firstElementChild
  let mode, page, active, hudEnabled = true, lastPrompt, lastScore, dragHint = true
  let hitTime = 0, kick = 0, gainTime = 0, gain = 0, previousBest = state.bestScore || 0
  let peek = false, ammoUntil = 0, statusUntil = 0
  const displayKey = 'afterfall.hud.v1'
  let classic = false
  try { classic = localStorage.getItem(displayKey) === 'classic' } catch { /* Storage can be disabled in embeds. */ }
  hud.dataset.style = classic ? 'classic' : 'immersive'
  root.toggleAttribute('data-still', !!state.reducedMotion)

  function select(el, sound = true) {
    const row = el?.closest('.af-item')
    if (!row || row === active) return
    active?.classList.remove('selected')
    active = row
    row.classList.add('selected')
    if (sound) ctx.emit('ui')
  }

  function settings() {
    if (page !== 'settings') return
    const input = panel.querySelector('input')
    input.value = state.sensitivity
    text(panel.querySelector('.af-slider output'), Number(input.value).toFixed(2))
    const sound = panel.querySelector('[data-action="mute"]')
    text(sound.querySelector('output'), state.muted ? 'Off' : 'On')
    text(panel.querySelector('[data-action="display"] output'), classic ? 'Classic' : 'Immersive')
    text(panel.querySelector('[data-action="motion"] output'), state.reducedMotion ? 'On' : 'Off')
    const full = panel.querySelector('[data-action="fullscreen"] output')
    if (full) text(full, document.fullscreenElement ? 'On' : 'Off')
  }

  function open(next = '') {
    const previous = page
    page = next
    panel.dataset.page = page
    panel.innerHTML = menu(state, page, previousBest)
    show(get('footer'), !page && state.mode === 'menu')
    settings()
    const returning = !next && previous && panel.querySelector(`[data-action="${previous}"]`)
    const first = returning || panel.querySelector('button')
    select(first, false)
    first?.focus({preventScroll:true})
    screen.scrollTop = 0
  }

  function syncMode() {
    if (mode === state.mode) return
    mode = state.mode
    peek = false
    root.dataset.mode = mode
    show(screen, mode === 'menu' || mode === 'paused')
    show(hud, mode === 'playing' && hudEnabled)
    show(grab, false)
    const loading = document.querySelector('#loading')
    if (loading) loading.hidden = mode !== 'loading'
    page = ''
    if (!screen.hidden) open()
  }

  function command(action) {
    if (['settings','controls','back','quit'].includes(action)) {
      ctx.emit('ui', {confirm:true})
      open(action === 'back' ? '' : action)
    } else if (action === 'display') {
      classic = !classic
      hudEnabled = true
      hud.dataset.style = classic ? 'classic' : 'immersive'
      try { localStorage.setItem(displayKey, hud.dataset.style) } catch { /* Keep this tab's selection. */ }
      ctx.emit('ui', {confirm:true})
      settings()
    } else if (action === 'motion') {
      ctx.action('reducedMotion', !state.reducedMotion)
      root.toggleAttribute('data-still', !!state.reducedMotion)
      ctx.emit('ui', {confirm:true})
      settings()
    } else if (action === 'fullscreen') {
      const toggle = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
      toggle.catch(() => {
        const label = panel.querySelector('[data-action="fullscreen"] output')
        if (label) text(label, 'Unavailable')
      })
    } else {
      ctx.action(action)
      syncMode()
      settings()
    }
  }

  panel.addEventListener('focusin', e => select(e.target))
  panel.addEventListener('pointermove', e => select(e.target))
  panel.addEventListener('input', e => {
    ctx.action('sensitivity', e.target.valueAsNumber)
    settings()
  })
  panel.addEventListener('click', e => {
    const button = e.target.closest('button')
    if (button) command(button.dataset.action)
  })
  function keydown(e) {
    if (e.metaKey || e.altKey || e.ctrlKey) return
    if (state.mode === 'playing' && e.code === 'Tab') {
      peek = true
      e.preventDefault()
      return
    }
    if (state.mode === 'playing' && e.code === 'KeyH') {
      if (!e.repeat) hudEnabled = !hudEnabled
      if (hudEnabled) statusUntil = state.time + 1.8
      show(hud, hudEnabled)
      e.preventDefault()
      return
    }
    if (screen.hidden || e.defaultPrevented) return
    const items = [...panel.querySelectorAll('button, input')]
    const current = items.findIndex(el => el.closest('.af-item') === active)
    if (e.code === 'Escape' && page) {
      e.preventDefault()
      if (!e.repeat) command('back')
    } else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      e.preventDefault()
      const previous = e.code === 'ArrowUp'
      const item = items[(current + (previous ? -1 : 1) + items.length) % items.length]
      select(item)
      item.focus()
    } else if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault()
      if (!e.repeat && items[current]?.matches('button')) items[current].click()
    }
  }
  function keyup(e) {
    if (e.code === 'Tab') peek = false
  }
  addEventListener('keydown', keydown, true)
  addEventListener('keyup', keyup, true)
  document.addEventListener('fullscreenchange', settings)

  function event(name, data = {}) {
    readout.event(state, name, name === 'leaperPounce' ? state.time + data.contact : undefined)
    if (name === 'mode') syncMode()
    if (name === 'start') {
      previousBest = state.bestScore || 0
      hitTime = kick = gainTime = 0
      ammoUntil = statusUntil = 0
    }
    if (dragHint && ['grab','shot','hurt','swing','death','pause'].includes(name)) dragHint = false
    if (name === 'mute') settings()
    if ((name === 'pickup' && data.type !== 'health') || name === 'weapon' || name === 'reloadEnd' || name === 'empty')
      ammoUntil = state.time + 1.9
    if (name === 'hit' || name === 'kill') {
      hitTime = name === 'kill' ? .25 : .14
      ui.hit.classList.toggle('fatal', name === 'kill')
    }
    if (name === 'shot') {
      kick = .16
      if (state.ammo <= state.capacity * .25) ammoUntil = state.time + 1.45
    }
    if (name === 'score' && data.amount > 0) {
      gain = (gainTime > 0 ? gain : 0) + data.amount
      gainTime = .88
      text(ui.gain, '+' + number.format(gain))
    }
  }

  function counters(s) {
    const seconds = Math.max(0, Math.ceil(s.waveDuration - s.waveTime))
    text(ui.wave, 'Wave ' + two(s.wave))
    text(ui.timer, clock(seconds))
    const scale = `scaleX(${(1 - s.waveProgress).toFixed(3)})`
    if (waveBar.style.transform !== scale) waveBar.style.transform = scale
    ui.round.classList.toggle('urgent', seconds <= 5)
    text(ui.hostiles, s.remaining + ' infected')
    if (lastScore !== s.score) {
      lastScore = s.score
      text(ui.score, number.format(lastScore))
    }
    text(ui.kills, s.kills + (s.kills === 1 ? ' kill' : ' kills'))
    show(ui.gain, gainTime > 0)
  }

  function notices(s, warning) {
    if (lastPrompt !== s.prompt) {
      lastPrompt = s.prompt
      const match = s.prompt.match(/^([A-Z0-9]+)\s*·\s*(.+)$/)
      show(key, match)
      text(key, match?.[1] || '')
      text(prompt, match?.[2] || s.prompt)
    }
    show(ui.prompt, !s.grabbed && !warning?.leap && s.prompt)
    show(ui.warning, warning)
    ui.notice.classList.toggle('pounce', !!warning?.leap)
    if (warning) {
      text(ui.warning, warning.text)
      ui.warning.classList.toggle('urgent', !!warning.urgent)
    }
    const special = s.wave === 2 || s.wave % 4 === 0
    const incoming = s.waveTime < 2.6 && (special || !s.message) && !s.grabbed && !warning
    show(ui.incoming, incoming)
    if (incoming) {
      text(ui.incoming.firstElementChild, waveLabel(s.wave))
      text(ui.incoming.lastElementChild, 'Wave ' + two(s.wave))
    }
    // Some embedded browsers deny pointer lock. Explain the drag fallback once.
    if (s.time >= 5.6 || document.pointerLockElement) dragHint = false
    const drag = dragHint && s.time > 2.6 && !s.prompt
    text(ui.message, s.grabbed || warning || incoming ? '' : s.message || (drag ? 'Drag to look · Click to attack' : ''))
    show(ui.tip, ui.slots.hidden && !warning && !drag && !s.grabbed && !s.prompt && !s.message && s.time < 4.5)
  }

  function contextual(el, remaining) {
    show(el, remaining > 0)
    el.classList.toggle('fading', remaining < .35)
  }

  function update(dt) {
    syncMode()
    const view = readout.update(state, undefined, ctx.input?.keys?.has('Space'))
    // Leave the camera fall unobstructed until the player hits the ground.
    if (mode === 'dead' && screen.hidden && (state.reducedMotion || (state.deathElapsed ?? Infinity) >= 1.05)) {
      show(screen, true)
      open()
    }
    if (mode !== 'playing') return
    hitTime = Math.max(0, hitTime - dt)
    kick = Math.max(0, kick - dt)
    gainTime = Math.max(0, gainTime - dt)
    const s = state
    // The escape control is essential even when the player has hidden their HUD.
    const cue = view.escapeCue
    if (cue) {
      grab.toggleAttribute('data-pinned', !!cue.status)
      show(pinLabel, cue.status)
      text(pinLabel, cue.status)
      text(escapeVerb, cue.verb)
      text(escapeInstruction, cue.instruction)
    }
    show(grab, cue)
    if (!hudEnabled) return
    const status = classic || peek ? Infinity : statusUntil - s.time
    const nextWave = s.waveDuration - s.waveTime
    contextual(ui.round, Math.max(status, nextWave <= 4 ? nextWave : 0))
    contextual(ui.tally, Math.max(status, s.wave > 1 ? 2.6 - s.waveTime : 0))
    contextual(ui.indicators, status)
    const picking = !view.warning?.leap && s.prompt.includes('→')
    contextual(ui.slots, s.grabbed ? 0 : Math.max(status, view.slotTime, picking ? 1 : 0))
    if (view.slots !== previousSlots) {
      previousSlots = view.slots
      for (const item of view.slots) {
        const row = ui.slots.children[item.number - 1]
        text(row.lastElementChild, item.label)
        row.toggleAttribute('data-selected', item.selected)
        row.toggleAttribute('data-held', item.held)
        row.toggleAttribute('data-empty', !item.id)
        row.setAttribute('aria-label', `Slot ${item.number}, ${item.label}${item.held ? ', equipped' : ''}`)
      }
    }
    contextual(ui.inventory, view.melee || s.grabbed ? 0 : s.reloading ? Infinity : Math.max(status, ammoUntil - s.time))
    ui.inventory.classList.toggle('glance', status <= 0 && !s.reloading && !s.prompt && !view.warning?.leap &&
      s.ammo > 0 && s.ammo <= s.capacity * .25)
    counters(s)
    notices(s, view.warning)
    show(ui.hit, classic && hitTime > 0 && !s.grabbed)
    show(ui.reticle, classic && !s.grabbed)
    const spread = s.aiming ? 0 : 6 + (s.running ? 5 : s.moving ? 2 : 0) + Math.round(kick * 54)
    const offset = spread + 'px'
    if (ui.reticle.style.getPropertyValue('--spread') !== offset) {
      ui.reticle.style.setProperty('--spread', offset)
      ui.reticle.classList.toggle('aiming', s.aiming)
    }
    show(ui.torch, s.flashlight)
    show(ui.low, s.crouching)
    text(ui.loaded, s.ammo)
    text(ui.reserve, s.reserve)
    text(ui.reload, s.reloading && !s.grabbed ? 'Reloading' : '')
    ui.ammo.classList.toggle('empty', !s.ammo)
  }

  syncMode()
  return {
    update, event,
    dispose() {
      removeEventListener('keydown', keydown, true)
      removeEventListener('keyup', keyup, true)
      document.removeEventListener('fullscreenchange', settings)
      root.remove()
    }
  }
}

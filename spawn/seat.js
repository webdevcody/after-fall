// One set of input, movement, action and camera integrators per connection.
// Shared actors and pickups belong to the match, never to an individual seat.
import { isMelee, pickupPrompt, playerActions, playerState } from '../shared/campaign.js'
import { leapTiming, roofVisible } from '../shared/leaper.js'
import { regain, strikeGrace } from '../shared/combat.js'
import { move } from '../shared/navigation.js'
import { pursuit } from '../shared/pursuit.js'
import { cameraEye, carriage, collapse, focusPitch } from '../shared/motion.js'
import { handMotion } from '../shared/hand-motion.js'
import { insertBits } from '../shared/reload-motion.js'

const { sin, cos, min, max, hypot, exp, atan2 } = Math
const keys = {
  light: 'KeyF', reload: 'KeyR', fire: 'Mouse0',
  slot1: 'Digit1', slot2: 'Digit2', slot3: 'Digit3', quick: 'KeyQ'
}
const damp = (a, b, k, dt) => b + (a - b) * exp(-k * dt)
const axis = n => Number.isFinite(n) ? max(-1, min(1, n)) : 0
export const distance = (a, b) => hypot(a.x - b.x, a.z - b.z)
export const chest = e => ({ x: e.x, y: e.y + e.scale * (e.crawling ? .39 : 1.23), z: e.z })

export function animate(e, name, time, duration = 0) {
  if (name === e.action && !duration) return
  e.actionAt = time
  e.action = name
  e.until = time + duration
}

export function createSeat(id, seat, initial, { level, clear, supplies, enemies, emit, attack }) {
  const { height } = level
  const feet = {}
  const camera = { position: {}, rotation: {} }
  const s = {
    bestScore: initial.bestScore || 0, bestWave: initial.bestWave || 0,
    reducedMotion: !!initial.reducedMotion
  }
  const input = { pressed: new Set(), aim: false, fire: false }
  const game = {
    id, seat, state: s, feet, camera, reset, pause, update, finish, release, grab, hurt,
    route: pursuit(level), windup: null, protectedUntil: 0,
    get alive() { return s.mode === 'playing' || s.mode === 'paused' },
    get holder() { return holder }
  }
  let holder, jumpSpeed, lastYaw, strideDistance, fallen, rig, focus, motion, actions, pinOffset, pinFocus

  function cue(name, data) {
    rig.event(name)
    motion.event(name, data)
  }

  function actionEvent(name, data) {
    cue(name, data)
    if (name === 'shot') { s.shotAt = s.time; emit(s.weapon, feet, id) }
    if (name === 'swing') { s.swingAt = s.time; s.knifeHit = false; emit(s.weapon, feet, id) }
    if (name === 'weapon') s.weaponAt = s.time
    // Only the referee knows whether a swap finished between snapshots.
    // Pickups and interrupted actions leave the last paint scheme intact.
    if (name === 'reloadEnd') s.insertMask ^= insertBits[data.weapon]
    if (name === 'reload') {
      s.reloadAt = s.time
      s.reloadDuration = data.duration
      emit('reload', feet, id)
    }
  }

  function reset(time, position, respawn = false) {
    const [x, z, heading] = position || level.spawn
    Object.assign(feet, { x, y: height(x, z), z })
    Object.assign(camera.position, { x, y: feet.y + 1.57, z })
    Object.assign(camera.rotation, { x: -.04, y: heading, z: 0 })
    camera.basePitch = -.04
    camera.fov = 82
    Object.assign(s, {
      ...playerState(), flashlight: true, mode: position ? 'playing' : 'menu', time,
      hitAt: -100, hurtAt: -100, shotAt: -100, swingAt: -100, reloadAt: -100, pickupAt: -100, pickupType: '', promptType: '',
      weaponAt: -100, shoveAt: -100, growlAt: -100, growlId: 0, killAt: -100, deathAt: -100,
      respawnAt: respawn ? time : -100, respawnIn: 0, lowGrab: false, pinned: false, knifeHit: false,
      reloadDuration: 0, insertMask: 0, eye: 1.57, pose: {}, roll: 0, deathElapsed: 0,
      coop: true, maxPlayers: 4, teamActive: 0, teamSize: 0, teamWave: 0, teamKills: 0,
      kills: respawn ? s.kills : 0, inertia: null
    })
    game.protectedUntil = time + (position && time > 0 ? 2.5 : 0)
    game.windup = holder = fallen = null
    game.nextGrowl = time + 1.1
    lastYaw = heading
    jumpSpeed = strideDistance = pinOffset = 0
    input.pressed.clear()
    input.fire = input.aim = false
    rig = carriage()
    focus = focusPitch()
    pinFocus = focusPitch()
    motion = handMotion({ camera, state: s, survivors: { visibleThreat } })
    actions = playerActions({
      state: s, input, survivors: { attack: weapon => attack(game, weapon) }, emit: actionEvent
    })
  }

  function pause() {
    if (s.mode === 'paused') s.mode = 'playing'
    else if (s.mode === 'playing') {
      s.mode = 'paused'
      actions.interrupt()
      s.moving = s.running = false
      s.speed = 0
    }
  }

  function grab(e, pin = false) {
    holder = e
    s.grabbed = true
    s.pinned = pin
    s.lowGrab = !!e.crawling
    actions.interrupt()
    cue('grab')
    cue('enemyAttack')
    animate(e, pin ? 'pin' : 'grab', s.time)
    e.attackAt = s.time + (pin ? leapTiming.firstHurt : .9)
  }

  function release(shove = false) {
    if (!holder) return
    const e = holder
    holder = null
    s.grabbed = s.lowGrab = s.pinned = false
    s.prompt = s.promptType = ''
    game.protectedUntil = s.time + (shove ? 1.65 : 1)
    e.attackAt = s.time + 1.99
    if (shove) {
      const strength = (e.mutant ? 6.6 : 8.3) / max(.1, distance(e, feet))
      e.vx = (e.x - feet.x) * strength
      e.vz = (e.z - feet.z) * strength
      animate(e, 'shove', s.time, .97)
      s.shoveAt = s.time
      actions.interrupt(true)
      cue('shove')
      emit('shove', feet, id)
    } else animate(e, 'idle', s.time)
  }

  function hurt(amount) {
    if (!game.alive || s.time < game.protectedUntil) return
    s.health = max(0, s.health - amount)
    s.hurtAt = s.time
    game.protectedUntil = s.time + strikeGrace
    cue('hurt')
    emit(holder ? 'bite' : 'swipe', feet, id)
    if (s.health === 0) {
      release()
      if (game.windup?.leap) {
        game.windup.leap.armed = false
        game.windup.impact = 0
      }
      game.windup = null
      s.mode = 'dead'
      s.deathAt = s.time
      s.prompt = s.promptType = ''
      s.running = s.moving = false
      s.speed = 0
      actions.interrupt()
    }
  }

  function visibleThreat() {
    const p = camera.position, { x: pitch, y: yaw } = camera.rotation
    const ux = -sin(yaw) * cos(pitch), uy = sin(pitch), uz = -cos(yaw) * cos(pitch)
    let nearest = null, range = 12
    for (const e of enemies) {
      if (e.hp <= 0) continue
      const aim = chest(e)
      const dx = e.x - p.x, dy = aim.y - p.y, dz = e.z - p.z
      const d = hypot(dx, dy, dz)
      if (d >= range || dx * ux + dy * uy + dz * uz < .6 * d) continue
      if (!clear(p, aim) && !(e.leap && roofVisible(level, e.leap.roof, p, aim))) continue
      nearest = e
      range = d
    }
    return nearest
  }

  function locomotion(dt, axes, pressed, held, manual) {
    const locked = !!holder
    if (locked) {
      const goal = atan2(feet.x - holder.x, feet.z - holder.z)
      const delta = goal - camera.rotation.y
      camera.rotation.y += atan2(sin(delta), cos(delta)) * (1 - exp(-14 * dt))
      if (!s.pinned) {
        const headY = holder.y + (holder.crawling ? .43 : 1.46) * holder.scale
        camera.basePitch = focus(camera.basePitch, dt, s.lowGrab, headY - camera.position.y, distance(feet, holder))
      }
      if (pressed.jump) release(true)
    } else camera.basePitch = focus(camera.basePitch, dt, false, null, 0, manual)
    s.crouching = !locked && !!held.crouch
    s.running = !locked && !s.crouching && !s.aiming && !!held.sprint
    const speed = s.crouching ? 1.55 : s.aiming ? 1.9 : s.running ? 5.1 : 2.85
    const x = axis(axes.moveX), z = -axis(axes.moveZ)
    const stride = locked ? 0 : dt * speed / max(1, hypot(x, z))
    const yaw = camera.rotation.y, from = { x: feet.x, z: feet.z }
    move(level, feet, (x * cos(yaw) + z * sin(yaw)) * stride, (z * cos(yaw) - x * sin(yaw)) * stride, .22)
    for (const e of enemies) {
      if (e.hp <= 0 || e.leap || e.drop || (e.crawling && camera.position.y - e.y > 2.07)) continue
      const d = distance(feet, e)
      if (d > .001 && d < .5) move(level, feet, (feet.x - e.x) * (.5 / d - 1), (feet.z - e.z) * (.5 / d - 1), .22)
    }
    const travel = distance(from, feet)
    s.speed = travel / max(.001, dt)
    s.moving = s.speed > .08
    s.running &&= s.moving
    const ground = height(feet.x, feet.z)
    if (pressed.jump && !locked && s.grounded && !s.crouching) {
      s.grounded = false
      jumpSpeed = 5.45
      cue('jump')
    }
    if (s.grounded) {
      feet.y = damp(feet.y, ground, 24, dt)
      strideDistance += travel
      const length = s.running ? 1.22 : .9
      if (strideDistance >= length) {
        strideDistance %= length
        cue('step', s)
      }
    } else {
      jumpSpeed -= 15.8 * dt
      feet.y += jumpSpeed * dt
      if (feet.y <= ground && jumpSpeed < 0) {
        s.grounded = true
        feet.y = ground
        strideDistance = 0
        cue('land')
      }
    }
    s.eye = cameraEye(s.eye, s, dt)
    // The bridge sends the last manual tilt even while a player is pinned.
    // Keep it intact and blend the forced view out after the shove.
    if (s.pinned) {
      const range = distance(feet, holder) - .488 * holder.scale
      const dy = holder.y + .74 * holder.scale - camera.position.y
      pinOffset = pinFocus(camera.basePitch + pinOffset, dt, true, dy, range) - camera.basePitch
    } else pinOffset = damp(pinOffset, 0, manual && !locked ? 12 : 6.5, dt)
    const turn = atan2(sin(yaw - lastYaw), cos(yaw - lastYaw)) / max(.001, dt)
    lastYaw = yaw
    const shift = rig.update(s, dt, turn, x)
    Object.assign(camera.position, { x: feet.x, y: feet.y + s.eye + shift.height, z: feet.z })
    camera.rotation.x = camera.basePitch + shift.pitch + pinOffset
    camera.rotation.z = s.roll
    camera.fov = damp(camera.fov, s.aiming ? 56 : s.running && !s.reducedMotion ? 85 : 82, 14, dt)
  }

  function interact(pressed) {
    s.promptType = ''
    s.prompt = holder ? 'SPACE · Shove' : ''
    if (holder) return
    let nearest, reach = 2
    for (const p of supplies) {
      const d = distance(p, feet)
      if (p.readyAt > s.time || d >= reach || (p.type === 'health' && s.health >= 100)) continue
      if (isMelee(p.type) && s.inventory[p.type]) continue
      if (!clear(camera.position, { x: p.x, y: p.floorY + .15, z: p.z })) continue
      nearest = p
      reach = d
    }
    if (!nearest) return
    const kind = nearest.type, refill = !!s.inventory[kind]
    s.prompt = pickupPrompt(s, kind)
    s.promptType = s.prompt ? kind : ''
    if (pressed.collect && actions.collect(nearest) > 0) {
      s.prompt = s.promptType = ''
      s.pickupAt = s.time
      s.pickupType = refill ? 'ammo' : kind
      emit('pickup', feet, id, kind)
    }
  }

  function update(dt, { axes = {}, held = {}, pressed = {}, yaw, pitch, stale } = {}) {
    if (s.mode !== 'playing') return
    if (stale) actions.clearPending()
    const manual = (Number.isFinite(pitch) && Math.abs(pitch - camera.basePitch) > .00001)
      || held.fire || held.aim || pressed.fire
    if (!holder) {
      if (Number.isFinite(yaw)) camera.rotation.y = yaw
      if (Number.isFinite(pitch)) camera.basePitch = max(-1.48, min(1.48, pitch))
    }
    locomotion(dt, axes, pressed, held, manual)
    input.pressed.clear()
    for (const action in keys) if (pressed[action]) input.pressed.add(keys[action])
    input.fire = !!held.fire
    input.aim = !!held.aim
    actions.update(dt)
  }

  function finish(dt, pressed = {}) {
    if (s.mode === 'dead') {
      fallen ??= { y: camera.position.y, pitch: camera.rotation.x, roll: camera.rotation.z }
      s.deathElapsed += dt
      const pose = collapse(fallen, height(feet.x, feet.z), s.deathElapsed, s.reducedMotion)
      camera.position.y = pose.y
      camera.rotation.z = s.roll = pose.roll
      camera.rotation.x = pose.pitch
      return
    }
    if (!game.alive) return
    if (!holder) s.health = regain(s.health, s.time - s.hurtAt, dt)
    if (s.mode === 'playing') {
      interact(pressed)
      s.inertia = motion.update(dt)
    }
  }

  reset(0)
  return game
}

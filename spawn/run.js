// Standalone rules also drive this Spawn player's private, one-seat room.
// Engine bindings live in native/. Positions are metres, +Y up. Camera
// yaw and pitch use radians in the simulation and the Spawn adapter.
import { director, pointsForKill, spawnPicker, waveBonus } from '../shared/director.js'
import { pickupCooldown, playerActions, playerState } from '../shared/campaign.js'
import { move, visible } from '../shared/navigation.js'
import { pursuit } from '../shared/pursuit.js'
import { carriage, collapse, focusPitch } from '../shared/motion.js'
import { handMotion } from '../shared/hand-motion.js'
import { contact } from './contact.js'

const { sin, cos, min, max, hypot, exp, atan2 } = Math
const labels = { health: 'Medical kit', ammo: 'Ammo', scatter: 'Scattergun', carbine: 'Carbine' }
const keys = {
  light: 'KeyF', reload: 'KeyR', cycle: 'KeyQ', fire: 'Mouse0',
  pistol: 'Digit1', knife: 'Digit2', scatter: 'Digit3', carbine: 'Digit4'
}
const spread = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [.8, .8], [.8, -.8], [-.8, .8], [-.8, -.8]]
const distance = (a, b) => hypot(a.x - b.x, a.z - b.z)
const damp = (a, b, k, dt) => b + (a - b) * exp(-k * dt)

export function createRun(layout, random, emit, best = {}) {
  function height(x, z) {
    for (const [left, near, right, far, y] of layout.floors) {
      if (x >= left && x <= right && z >= near && z <= far) return y
    }
    return 0
  }
  const level = { ...layout, height }
  const clear = (a, b) => visible(level, a, b)
  const route = pursuit(level)
  const target = {
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this },
    copy(p) { return this.set(p.x, p.y, p.z) }
  }
  const [x, z, heading] = layout.spawn
  const feet = { x, y: height(x, z), z }
  const camera = { position: { x, y: feet.y + 1.57, z }, rotation: { x: -.04, y: heading, z: 0 },
    basePitch: -.04, fov: 82 }
  const s = {
    ...playerState(), flashlight: true, mode: 'menu', bestScore: best.bestScore || 0, bestWave: best.bestWave || 0,
    hitAt: -100, hurtAt: -100, shotAt: -100, swingAt: -100, reloadAt: -100,
    weaponAt: -100, shoveAt: -100, reloadDuration: 0, eye: 1.57, pose: {},
    roll: 0, deathElapsed: 0, reducedMotion: false
  }
  const enemies = []
  const supplies = layout.pickups.map(p => ({ ...p, readyAt: 0 }))
  const input = { pressed: new Set(), aim: false, fire: false }
  const schedule = director(random)
  const rig = carriage(), focus = focusPitch()
  const motion = handMotion({ camera, state: s, survivors: { visibleThreat } })
  let lastYaw = heading, strideDistance = 0, fallen
  function cue(name, data) {
    rig.event(name)
    motion.event(name, data)
  }
  let holder = null, invulnerableUntil = 0, jumpSpeed = 0, growlAt = 1.1, ambienceAt = 0, serial = 0
  const pickSpawn = spawnPicker({
    level, camera, state: s, visible: clear,
    survivors: { spawn, recycle: (x, z, kind) => spawn(x, z, kind, true) }
  }, random)
  const actions = playerActions({
    state: s, input, survivors: { attack },
    emit(name, data) {
      cue(name, data)
      if (name === 'shot') { s.shotAt = s.time; emit(s.weapon) }
      if (name === 'swing') { s.swingAt = s.time; emit('knife') }
      if (name === 'weapon') s.weaponAt = s.time
      if (name === 'reload') { s.reloadAt = s.time; s.reloadDuration = data.duration; emit('reload') }
    }
  })

  function spawn(x, z, kind, recycle = false) {
    if (enemies.some(e => e.hp > 0 && hypot(e.x - x, e.z - z) < .8)) return false
    if (recycle) {
      const stale = enemies.findIndex(e => e.hp > 0 && distance(e, feet) > 18 && !clear(camera.position, chest(e)))
      if (stale < 0) return false
      enemies.splice(stale, 1)
    }
    const mutant = kind === 'mutant', seed = random()
    enemies.push({
      severed: 0, severedPart: 0, severedAt: -100, crawling: false, crawlAt: -100,
      id: ++serial, x, z, y: height(x, z), kind, mutant, hp: mutant ? 132 : 64,
      phase: random() * 6.28, speed: (mutant ? 1.58 : 1.26) + (seed - .5) * .288,
      scale: (mutant ? 1.116 : 1) * (.965 + .07 * random()),
      action: 'walk', actionAt: s.time, until: 0, attackAt: 0, impact: 0, vx: 0, vz: 0,
      yaw: atan2(feet.x - x, feet.z - z), variant: seed < .5 ? '' : '2'
    })
    return true
  }

  function chest(e) { return { x: e.x, y: e.y + e.scale * (e.crawling ? .39 : 1.23), z: e.z } }
  function visibleThreat() {
    const p = camera.position, { x: pitch, y: yaw } = camera.rotation
    const ux = -sin(yaw) * cos(pitch), uy = sin(pitch), uz = -cos(yaw) * cos(pitch)
    let nearest = null, range = 12
    for (const e of enemies) {
      if (e.hp <= 0) continue
      const aim = chest(e)
      const dx = e.x - p.x, dy = aim.y - p.y, dz = e.z - p.z
      const d = hypot(dx, dy, dz)
      if (d >= range || dx * ux + dy * uy + dz * uz < .6 * d || !clear(p, aim)) continue
      nearest = e
      range = d
    }
    return nearest
  }
  function animate(e, name, duration = 0) {
    if (name !== e.action || name === 'hit') e.actionAt = s.time
    e.action = name
    e.until = s.time + duration
  }

  // Sample the same nine scatter directions as the web game. A hit tests
  // the room's exported cover as well as the nearest infected silhouette.
  function attack(weapon) {
    const melee = weapon === 'knife', wide = weapon === 'scatter'
    const hits = new Map(), p = camera.position
    for (let i = 0; i < (wide ? spread.length : 1); i++) {
      const yaw = camera.rotation.y + spread[i][0] * .058
      const pitch = camera.rotation.x + spread[i][1] * .058
      let candidate, nearest
      for (const e of enemies) {
        if (e.hp <= 0) continue
        const hit = contact(e, p, yaw, pitch, s.time, melee)
        if (!hit || hit.distance >= (nearest?.distance ?? 70) || !clear(p, hit.point)) continue
        nearest = hit
        candidate = e
      }
      if (candidate) {
        const hit = hits.get(candidate) || { count: 0, part: nearest.part }
        hit.count++
        if (nearest.part === -1 && !hit.part) hit.part = -1
        hits.set(candidate, hit)
      }
    }
    for (const [e, hit] of hits) {
      const h = hit.part === -1, limb = hit.part > 0
      const damage = melee ? 45 : wide ? min(142, 19 + hit.count * 15 + (h ? 24 : 0)) :
        weapon === 'carbine' ? (h ? 67 : 28) : (h ? 79 : 35)
      e.hp -= limb ? min(52, Math.ceil(damage * .84)) : damage
      const dropped = hit.part >= 4 && !e.crawling && e.hp > 0
      if (limb) {
        e.severed |= hit.part
        e.severedAt = s.time
        e.severedPart = hit.part
        if (dropped) {
          e.crawling = true
          e.crawlAt = s.time
          e.attackAt = s.time + 1.02
        }
      }
      s.hitAt = s.time
      const force = (wide ? 3.8 : 1.65) * (e.mutant ? .7 : 1)
      e.vx = -force * sin(camera.rotation.y)
      e.vz = -force * cos(camera.rotation.y)
      if (e.hp <= 0) {
        animate(e, 'fall', 2.3)
        s.kills++
        s.score += pointsForKill({ kind: e.kind, headshot: h }, weapon)
        s.bestScore = max(s.score, s.bestScore)
        emit('kill', chest(e))
      } else {
        animate(e, 'hit', dropped ? .87 : e.mutant ? .31 : .37)
        emit('hit', chest(e))
      }
    }
  }

  function release(shove) {
    if (!holder) return
    const e = holder
    s.grabbed = false
    s.lowGrab = false
    invulnerableUntil = s.time + 1.65
    e.attackAt = s.time + 1.99
    if (shove) {
      const strength = (e.mutant ? 6.6 : 8.3) / max(.1, distance(e, feet))
      e.vx = (e.x - feet.x) * strength
      e.vz = (e.z - feet.z) * strength
      animate(e, 'shove', .97)
      s.shoveAt = s.time
      actions.interrupt(true)
      cue('shove')
      emit('shove')
    } else animate(e, 'idle')
    holder = null
  }

  function hurt(amount) {
    s.health = max(0, s.health - amount)
    s.hurtAt = s.time
    cue('hurt')
    emit('bite')
    if (s.health === 0) {
      release(false)
      s.mode = 'dead'
      actions.interrupt()
    }
  }

  function chase(e, dt) {
    if (e.hp <= 0 || ((e.action === 'hit' || e.action === 'shove') && s.time < e.until)) {
      move(level, e, e.vx * dt, e.vz * dt, .26)
      const drag = exp(-(e.action === 'shove' ? 3.8 : 7) * dt)
      e.vx *= drag
      e.vz *= drag
      e.y = height(e.x, e.z)
      return
    }
    const d = distance(e, feet)
    const reach = (e.crawling ? 1.121 : 1.19) * e.scale
    if (d < 13 && s.time > growlAt) {
      emit('growl', chest(e))
      growlAt = s.time + 2 + 2 * random()
    }
    if (holder === e) {
      if (s.time >= e.attackAt) {
        e.attackAt += 1.15
        hurt(e.mutant ? 16 : 10)
      }
      return
    }
    if (e.action === 'lunge' && s.time < e.until) {
      if (s.time >= e.impact) {
        e.impact = e.until
        if (s.time >= invulnerableUntil && d < reach + .16 &&
            camera.position.y - e.y < (e.crawling ? 1.91 : 2.18) && clear(chest(e), camera.position)) {
          if (!holder) {
            holder = e
            s.grabbed = true
            s.lowGrab = !!e.crawling
            actions.interrupt()
            cue('grab')
            cue('enemyAttack')
            animate(e, 'grab')
            e.attackAt = s.time + .9
          } else hurt(e.mutant ? 11 : 7)
        }
      }
      return
    }
    if (d < reach && s.time >= e.attackAt && clear(chest(e), camera.position)) {
      animate(e, 'lunge', 1.15)
      e.impact = s.time + .53
      e.attackAt = s.time + 1.52
      return
    }
    route(e, feet, target)
    const angle = atan2(target.x - e.x, target.z - e.z)
    const turn = atan2(sin(angle - e.yaw), cos(angle - e.yaw))
    e.yaw += turn * (1 - exp(-dt * 11))
    const stagger = sin(s.time * (4.2 + e.speed) + e.phase)
    const ramp = min(1, (s.wave - 1 + s.waveProgress) / 8)
    const speed = e.crawling
      ? ((e.mutant ? .69 : .52) + .1 * ramp - .067 * ((e.severed & 1) + ((e.severed >> 1) & 1))) * (1 + .34 * stagger)
      : (e.speed + min(.43, .06 * (s.wave - 1) + s.waveProgress * .1)) * (1 + .14 * stagger)
    const step = min(max(0, d - .74), dt * speed)
    const heading = angle + .17 * stagger
    let dx = sin(heading) * step, dz = cos(heading) * step
    for (const other of enemies) {
      if (other === e || other.hp <= 0) continue
      const gap = distance(e, other)
      if (gap < .7) {
        const separate = (.7 - gap) * min(.5, 9 * dt) / max(.001, gap)
        dx += (e.x - other.x) * separate
        dz += (e.z - other.z) * separate
      }
    }
    move(level, e, dx, dz, .26)
    e.y = height(e.x, e.z)
    animate(e, step ? 'walk' : 'idle')
  }

  function locomotion(dt, axes, pressed, held, manual) {
    const locked = !!holder
    if (locked) {
      const goal = atan2(feet.x - holder.x, feet.z - holder.z)
      const delta = goal - camera.rotation.y
      camera.rotation.y += atan2(sin(delta), cos(delta)) * (1 - exp(-14 * dt))
      const headY = holder.y + (holder.crawling ? .43 : 1.46) * holder.scale
      camera.basePitch = focus(camera.basePitch, dt, s.lowGrab, headY - camera.position.y, distance(feet, holder))
      if (pressed.jump) release(true)
    } else camera.basePitch = focus(camera.basePitch, dt, false, null, 0, manual)
    s.crouching = !locked && !!held.crouch
    s.running = !locked && !s.crouching && !s.aiming && !!held.sprint
    const speed = s.crouching ? 1.55 : s.aiming ? 1.9 : s.running ? 5.1 : 2.85
    const x = axes.moveX || 0, z = -(axes.moveZ || 0)
    const stride = locked ? 0 : dt * speed / max(1, hypot(x, z))
    const yaw = camera.rotation.y, from = { x: feet.x, z: feet.z }
    move(level, feet, (x * cos(yaw) + z * sin(yaw)) * stride, (z * cos(yaw) - x * sin(yaw)) * stride, .22)
    for (const e of enemies) {
      if (e.hp <= 0 || (e.crawling && camera.position.y - e.y > 2.07)) continue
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
    s.eye = damp(s.eye, s.crouching ? .94 : 1.57, 15, dt)
    const turn = atan2(sin(yaw - lastYaw), cos(yaw - lastYaw)) / max(.001, dt)
    lastYaw = yaw
    const shift = rig.update(s, dt, turn, x)
    Object.assign(camera.position, { x: feet.x, y: feet.y + s.eye + shift.height, z: feet.z })
    camera.rotation.x = camera.basePitch + shift.pitch
    camera.rotation.z = s.roll
    camera.fov = damp(camera.fov, s.aiming ? 56 : s.running && !s.reducedMotion ? 85 : 82, 14, dt)
  }

  function interact(pressed) {
    s.prompt = holder ? 'SPACE · Shove' : ''
    if (holder) return
    let nearest, reach = 2
    for (const p of supplies) {
      const d = distance(p, feet)
      if (p.readyAt > s.time || d >= reach || (p.type === 'health' && s.health >= 100)) continue
      if (!clear(camera.position, { x: p.x, y: p.floorY + .15, z: p.z })) continue
      nearest = p
      reach = d
    }
    if (!nearest) return
    const kind = nearest.type
    s.prompt = 'E · ' + labels[kind] + (s.inventory[kind] ? ' ammo' : '')
    if (pressed.collect && actions.collect(nearest) > 0) {
      nearest.readyAt = s.time + pickupCooldown(kind)
      s.prompt = ''
      emit('pickup')
    }
  }

  function step(dt, { axes = {}, held = {}, pressed = {}, yaw, pitch } = {}) {
    dt = min(.1, max(dt, 0))
    if (s.mode === 'dead') {
      fallen ??= { y: camera.position.y, pitch: camera.rotation.x, roll: camera.rotation.z }
      s.deathElapsed += dt
      const pose = collapse(fallen, height(feet.x, feet.z), s.deathElapsed, s.reducedMotion)
      camera.position.y = pose.y
      camera.rotation.z = s.roll = pose.roll
      camera.rotation.x = pose.pitch
      return
    }
    if (s.mode === 'menu' && pressed.start) s.mode = 'playing'
    else if (s.mode === 'paused' && pressed.pause) s.mode = 'playing'
    else if (s.mode === 'playing' && pressed.pause) {
      s.mode = 'paused'
      actions.interrupt()
      release(false)
    }
    if (s.mode !== 'playing' || !dt) return
    s.time += dt
    if (s.time >= ambienceAt) { emit('ambience'); ambienceAt += 20 }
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
    const pace = schedule(s.time, enemies.filter(e => e.hp > 0).length, pickSpawn, ({ wave }) => {
      s.score += waveBonus(wave - 1)
      s.bestScore = max(s.bestScore, s.score)
      emit('wave')
    })
    Object.assign(s, pace)
    s.bestWave = max(s.bestWave, s.wave)
    for (let i = enemies.length - 1; i >= 0 && s.mode === 'playing'; i--) {
      const e = enemies[i]
      if (e.hp <= 0 && s.time >= e.until) enemies.splice(i, 1)
      else chase(e, dt)
    }
    s.remaining = enemies.filter(e => e.hp > 0).length
    interact(pressed)
    s.inertia = motion.update(dt)
  }

  return { state: s, step, feet, camera, enemies, supplies }
}

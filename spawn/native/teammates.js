import { play, playing, stop } from 'lib/motion'
import { stored } from 'lib/motion/stored'
import { model, durations } from './teammate.js'

// Client-only render proxies. The room owns positions, actions and seats.
const rig = stored(model, { arms: true })
const colors = ['#86d7ff', '#efa943', '#c6e590', '#ea9ab4']
const peers = new Map()
const { sin, cos, hypot, exp, max, min } = Math
let current = null, frame = 0

function create(p) {
  const body = spawn({
    at: [1, p.x, p.y, p.z], size: [.72, 1.818, .64], rotation: [0, p.yaw, 0],
    'motion/body': { rig: rig.id }, teammate: { seat: p.seat, lamp: p.flashlight ? 1 : 0 },
    passable: true
  })
  const tag = spawn({
    at: [1, p.x, p.y + 2, p.z], text: 'P' + (p.seat + 1),
    style: 'display:none;pointer-events:none;', passable: true
  })
  const slot = { body, tag, seen: frame, height: 2, last: '', actionAt: -1,
    active: null, dx: 0, dz: 0, priorX: p.x, priorZ: p.z, gait: 'walk', label: '' }
  peers.set(p.id, slot)
  return slot
}

function remove(id, slot) {
  destroy(slot.tag)
  destroy(slot.body)
  peers.delete(id)
}

function follow(slot, p, dt) {
  const body = slot.body, at = body.at
  const dx = p.x - slot.priorX, dz = p.z - slot.priorZ
  slot.priorX = p.x
  slot.priorZ = p.z
  const moving = hypot(dx, dz) > .0001
  if (moving) {
    const gain = 1 - exp(-21 * dt)
    slot.dx += (dx - slot.dx) * gain
    slot.dz += (dz - slot.dz) * gain
    const f = -sin(p.yaw) * slot.dx - cos(p.yaw) * slot.dz
    const r = cos(p.yaw) * slot.dx - sin(p.yaw) * slot.dz
    const ratio = slot.gait === 'right' || slot.gait === 'left' ? .92 : 1.23
    slot.gait = Math.abs(r) > ratio * Math.abs(f) ? (r > 0 ? 'right' : 'left') :
      f < 0 ? 'back' : 'walk'
  } else if (!p.moving) {
    slot.dx = slot.dz = 0
    slot.gait = 'walk'
  }
  // receive() already interpolates remote transforms. A second transform
  // filter here would make the visible character trail their position.
  at.x = p.x
  at.y = p.y
  at.z = p.z
  body.rotation.y = p.yaw
  body.teammate.lamp = p.flashlight && p.health > 0 ? 1 : 0
}

function animate(slot, p, time) {
  let clip = 'idle', actionAt = -1
  const recent = (start, duration) => start > -1 && time >= start && time - start < duration
  if (p.mode === 'dead' || p.health <= 0) clip = 'down'
  else if (p.grabbed) clip = 'trapped'
  else if (recent(p.shoveAt, .46)) { clip = 'escape'; actionAt = p.shoveAt }
  else if (p.grounded === false) clip = 'air'
  else if (p.crouching) clip = p.moving ? 'sneak' : 'low'
  else if (recent(p.swingAt, .60)) { clip = 'sweep'; actionAt = p.swingAt }
  else if (p.moving) clip = p.running ? 'run' : slot.gait
  else if (p.reloading) { clip = 'check'; actionAt = p.reloadAt }
  else if (recent(p.shotAt, .21)) { clip = 'pulse'; actionAt = p.shotAt }
  else if (p.aiming) clip = 'ready'
  if (slot.last === clip && slot.actionAt === actionAt && slot.active != null &&
      (actionAt >= 0 || playing(slot.body, slot.active))) return
  const motion = rig.motion(clip)
  if (motion == null) return
  const fade = actionAt >= 0 ? .046 : clip === 'down' ? .26 : .13
  if (slot.active != null) stop(slot.body, slot.active, slot.active === motion ? 0 : fade)
  const duration = clip === 'check' && p.reloadDuration > 0 ? p.reloadDuration : durations[clip]
  play(slot.body, motion, { fade, rate: 1 / duration, here: true })
  slot.active = motion
  slot.last = clip
  slot.actionAt = actionAt
}

function marker(slot, p, camera, dt) {
  const at = slot.body.at, point = slot.tag.at
  const height = slot.last === 'down' ? 1.27 : p.crouching ? 1.65 : 2
  slot.height += (height - slot.height) * (1 - exp(-17 * dt))
  point.x = at.x
  point.y = at.y + slot.height
  point.z = at.z
  const distance = camera ? hypot(camera.x - at.x, camera.z - at.z) : 5
  const size = max(8, min(48, Math.round(distance * 3.15)))
  const alert = p.grabbed || slot.last === 'down'
  const label = size + '/' + alert
  if (label === slot.label) return
  slot.label = label
  const color = alert ? '#ff8166' : colors[p.seat]
  slot.tag.text = 'P' + (p.seat + 1) + (alert ? ' !' : '')
  slot.tag.style = 'pointer-events:none;display:flex;align-items:center;justify-content:center;' +
    'font:700 ' + size + 'px sans-serif;color:' + color + ';background:rgba(9,13,14,.83);' +
    'width:' + Math.round(size * (alert ? 2.72 : 2.1)) + 'px;height:' + Math.round(size * 1.4) + 'px;'
}

export function teammates(game, dt) {
  if (current !== game) {
    for (const [id, slot] of peers) remove(id, slot)
    current = game
  }
  frame++
  const state = game?.state
  if (state && state.mode !== 'menu') {
    for (const p of state.roster || []) {
      if (p.own || p.mode === 'menu') continue
      const slot = peers.get(p.id) || create(p)
      slot.seen = frame
      follow(slot, p, dt)
      animate(slot, p, state.time)
      marker(slot, p, game.camera?.position, dt)
    }
  }
  for (const [id, slot] of peers) if (slot.seen !== frame) remove(id, slot)
}

import { layout } from './assets.js'
import { colors, stockTypes, readSeat, readEnemy, sample, seatStride, enemyStride } from './wire.js'
import { hud } from '../ui.js'
import { mix } from './audio.js'
import { town } from './town.js'
import { weather } from './weather.js'
import { infected } from './infected.js'
import { teammates } from './teammates.js'
import { hands } from './hands.js'

room.maxPlayers = 4
const eye = spawn({ eye: true, camera: 1.19, at: [1, .35, 1.57, 23.92], rotation: [.075, .995, 0] })
let game, owner, elapsed = 0
const seatData = new Float32Array(4 * seatStride)
const enemyData = new Float32Array(30 * enemyStride)

function connect(panel) {
  panel.session = ((panel.session + 1) >>> 0) || 1
  panel.heartbeat = 1
  panel.pulse = panel.extra = panel.down = 0
  panel.look.turn = panel.heading = layout.spawn[2]
  panel.look.tilt = panel.pitch = -.04
  panel.forward = panel.horizontal = 0
  panel.pinned = panel.grabbed = false
  panel.mode = 'menu'
  panel.look.locked = false
  owner = me
  game = null
}

function scene(round, id) {
  return {
    round, id, state: { coop: true, maxPlayers: 4, pose: {}, message: '', roster: [] },
    feet: {}, camera: { position: {}, rotation: {} },
    supplies: layout.pickups.map(p => ({ ...p, readyAt: 0 })),
    enemies: [], previous: new Map()
  }
}

function approach(actor, previous, dt) {
  if (!previous || previous.generation !== actor.generation ||
      Math.hypot(actor.x - previous.x, actor.z - previous.z) > 1.5) return
  const wait = Math.exp(-Math.min(.1, dt) * 31)
  actor.x += wait * (previous.x - actor.x)
  actor.y += wait * (previous.y - actor.y)
  actor.z += wait * (previous.z - actor.z)
  const delta = previous.yaw - actor.yaw
  actor.yaw += wait * Math.atan2(Math.sin(delta), Math.cos(delta))
}

function receive(shared, seat, panel, dt) {
  // Keep the protected room arrays in this file. Render helpers receive
  // ordinary local copies, never writable references to the referee.
  for (let i = 0; i < seatData.length; i++) seatData[i] = shared.seats[i]
  for (let i = 0; i < shared.count * enemyStride; i++) enemyData[i] = shared.infected[i]
  const local = readSeat(seatData, seat, {})
  const fresh = !game || game.round !== shared.round || game.id !== local.id
  if (fresh) game = scene(shared.round, local.id)
  const s = game.state, c = game.camera
  const reset = fresh || local.mode === 'playing' && (s.mode !== 'playing' || s.grabbed || local.grabbed)
  if (reset) {
    panel.look.turn = local.yaw
    panel.look.tilt = local.basePitch
    if (local.respawnAt !== s.respawnAt) s.pose = {}
  }
  Object.assign(s, local)
  s.roster = []
  for (let i = 0; i < colors.length; i++) {
    const player = shared[colors[i]]
    if (!player) continue
    const ally = readSeat(seatData, i, { own: i === seat, name: player.name || '' })
    if (!ally.own) approach(ally, game.previous.get(ally.id), dt)
    s.roster.push(ally)
  }
  game.previous = new Map(s.roster.map(p => [p.id, p]))
  const previous = new Map(game.enemies.map(e => [e.id, e]))
  game.enemies.length = 0
  for (let i = 0; i < shared.count; i++) {
    const e = readEnemy(enemyData, i)
    approach(e, previous.get(e.id), dt)
    game.enemies.push(e)
  }
  for (let i = 0; i < game.supplies.length; i++) {
    const p = game.supplies[i]
    p.readyAt = shared.stock[i]
    p.type = stockTypes[shared.stockType[i]] || layout.pickups[i].type
  }
  Object.assign(game.feet, { x: s.x, y: s.y, z: s.z })
  Object.assign(c.position, { x: s.x, y: s.cameraY, z: s.z })
  // Turn locally between packets. The authority alone resolves movement,
  // recoil, attack contacts, forced grab framing, death and redeployment.
  const free = !s.grabbed && s.mode === 'playing'
  const yaw = free ? panel.look.turn : s.yaw
  const pitch = free ? panel.look.tilt + s.pitch - s.basePitch : s.pitch
  Object.assign(c.rotation, { x: pitch, y: yaw, z: s.tilt })
  c.fov = s.fov
  c.basePitch = s.basePitch
}

function present(player, dt) {
  const panel = player.arena, s = game.state
  const signal = hud(s, panel, game.enemies)
  if (signal.invite && (s.mode === 'menu' || s.mode === 'paused')) open('spawn:invite')
  if (signal.settings && s.mode === 'menu') open('spawn:settings/sound')
  sample(panel, signal)
  panel.reduced = !!me.reduceMotion
  elapsed += dt
  if (elapsed >= .15) {
    elapsed = 0
    panel.heartbeat = (panel.heartbeat + 1) & 65535
  }
  panel.mode = s.mode
  panel.health = s.health
  panel.ammo = s.ammo
  panel.heldItem = s.weapon
  panel.selectedSlot = s.selectedSlot
  panel.aiming = s.aiming
  panel.grabbed = s.grabbed
  panel.pinned = !!s.pinned
  panel.reloading = s.reloading
  panel.remaining = s.remaining
  panel.wave = s.wave
  panel.kills = s.kills
  panel.score = s.score
  panel.teamSize = s.teamSize
  panel.teamActive = s.teamActive
  panel.teamKills = s.teamKills
  panel.respawnIn = s.respawnIn
  if (s.bestScore > panel.bestScore) panel.bestScore = s.bestScore
  if (s.bestWave > panel.bestWave) panel.bestWave = s.bestWave
  panel.look.locked = s.mode === 'playing' && !pointer.touch
  panel.look.sensitivity = s.aiming ? 1.94 : 3
  player.at.x = s.x
  player.at.y = s.y
  player.at.z = s.z
  player.rotation.y = s.yaw
  const p = game.camera.position, title = s.mode === 'menu'
  eye.at.x = title ? .35 : p.x
  eye.at.y = title ? 1.57 : p.y
  eye.at.z = title ? 23.92 : p.z
  eye.rotation.x = title ? .075 : game.camera.rotation.x
  eye.rotation.y = title ? .995 : game.camera.rotation.y
  eye.rotation.z = title ? 0 : game.camera.rotation.z
  eye.camera = (title ? 68 : game.camera.fov) * Math.PI / 180
}

export function step(dt) {
  if (!me) {
    if (owner) mix(null, 0)
    owner = game = null
    return
  }
  for (const player of having('player', 'arena')) {
    if (player.player !== me) continue
    if (owner !== me) connect(player.arena)
    town(game, layout, dt)
    for (const t of having('matchState')) {
      const shared = t.matchState
      let seat = 0
      while (seat < colors.length && shared[colors[seat]] !== me) seat++
      if (seat === colors.length) break
      receive(shared, seat, player.arena, dt)
      present(player, dt)
      weather(game, layout, dt)
      infected(game, layout, dt)
      teammates(game, dt)
      hands(game, eye, dt)
      mix(game, dt)
      return
    }
  }
  if (game) mix(null, 0)
}

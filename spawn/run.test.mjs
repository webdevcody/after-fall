import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRun } from './run.js'
import { waveAt } from '../shared/director.js'

const layout = JSON.parse(readFileSync(new URL('./arena/layout.json', import.meta.url)))
function start() {
  const events = []
  const game = createRun(layout, () => .47, name => events.push(name))
  game.step(1 / 60, { pressed: { start: true } })
  return { ...game, events }
}

test('Spawn gameplay boots the real town and shares the director with the web build', () => {
  const game = start()
  const { state: s } = game
  assert.equal(s.remaining, 3)
  assert.equal(game.supplies.length, layout.pickups.length)
  assert.equal(s.wave, 1)
  for (let i = 1; i < 1100; i++) {
    game.enemies.length = 0 // Simulated immediate clears cannot stall the director.
    game.step(.1)
    assert.ok(s.remaining >= 1)
    assert.equal(s.wave, waveAt(s.time).wave)
    assert.equal(s.spawnsPerSecond, waveAt(s.time).spawnsPerSecond)
  }
  assert.equal(s.wave, 3)
  assert.equal(s.score, 750)
  assert.equal(s.bestScore, 750)
  assert.equal(game.events.filter(name => name === 'wave').length, 3)
})

test('single Space press shoves the attacker without jumping, pause suspends simulation', () => {
  const game = start()
  const { state: s } = game
  for (let i = 0; i < 1200 && !s.grabbed; i++) game.step(1 / 60)
  assert.equal(s.grabbed, true)
  const holder = game.enemies.find(e => e.action === 'grab')
  const before = { ...holder }
  game.step(1 / 60, { pressed: { jump: true } })
  for (let i = 0; i < 24; i++) game.step(1 / 60)
  assert.equal(s.grabbed, false)
  assert.equal(s.grounded, true)
  assert.equal(holder.action, 'shove')
  assert.ok(Math.hypot(holder.x - before.x, holder.z - before.z) > .95)
  assert.equal(game.events.filter(name => name === 'shove').length, 1)
  game.step(.02, { pressed: { pause: true } })
  const t = s.time
  game.step(.1)
  assert.equal(s.time, t)
  game.step(.02, { pressed: { pause: true } })
  assert.equal(s.mode, 'playing')
  for (let i = 0; i < 500 && s.health; i++) game.step(.1)
  assert.equal(s.mode, 'dead')
  assert.equal(s.grabbed, false)
})

test('headshots score, pickups grant equipment once and reload transfers reserves', () => {
  const game = start()
  const { state: s, feet } = game
  const target = game.enemies[0]
  const yaw = Math.atan2(feet.x - target.x, feet.z - target.z)
  const pitch = Math.atan2(target.y + 1.6 * target.scale - game.camera.position.y, Math.hypot(target.x - feet.x, target.z - feet.z))
  game.step(.016, { yaw, pitch, pressed: { fire: true } })
  assert.equal(s.score, 150)
  assert.equal(s.ammo, 11)
  assert.equal(s.kills, 1)
  game.step(.01, { pressed: { reload: true } })
  assert.equal(s.reloading, true)
  for (let i = 0; i < 20; i++) game.step(.1)
  assert.equal(s.ammo, 12)
  assert.equal(s.reserve, 47)
  const supply = game.supplies.find(p => p.type === 'scatter')
  feet.x = supply.x
  feet.z = supply.z
  game.step(.01, { pressed: { collect: true } })
  assert.equal(s.weapon, 'scatter')
  assert.equal(supply.readyAt, s.time + 42)
  game.step(.01, { pressed: { collect: true } })
  assert.equal(game.events.filter(name => name === 'pickup').length, 1)
})

test('jump, crouch, light, sprint and best-score restoration use the same scale', () => {
  const game = createRun(layout, () => .37, () => {}, { bestScore: 7850, bestWave: 11 })
  assert.equal(game.state.flashlight, true)
  game.step(.016, { pressed: { start: true, jump: true, light: true } })
  assert.equal(game.state.grounded, false)
  assert.equal(game.state.flashlight, false)
  for (let i = 0; i < 14; i++) game.step(.08, { axes: { moveZ: 1 }, held: { sprint: true } })
  assert.equal(game.state.grounded, true)
  assert.ok(game.feet.z < layout.spawn[1] - 4.5)
  game.step(.1, { held: { crouch: true } })
  assert.equal(game.state.crouching, true)
  assert.ok(game.state.eye < 1.2)
  assert.equal(game.state.bestScore, 7850)
  assert.equal(game.state.bestWave, 11)
})

test('movement rolls the lens and trails the hands while aim input remains independent', () => {
  const { camera, state: s, step } = start()
  const move = { axes: { moveZ: 1, moveX: 1 }, held: { sprint: true } }
  let travel = 0, lag = 0, roll = 0
  for (let i = 0; i < 35; i++) {
    step(1 / 60, { ...move, yaw: .245 - .042 * i, pitch: 0 })
    travel = Math.max(travel, Math.abs(camera.position.y - s.eye))
    lag = Math.max(lag, Math.abs(s.inertia.x))
    roll = Math.max(roll, Math.abs(camera.rotation.z))
  }
  assert.ok(roll > .03 && roll < .14)
  assert.ok(lag > 2 && lag < 12)
  assert.ok(travel > .01 && travel < .12)
  assert.ok(camera.fov > 84.8)
  assert.equal(camera.basePitch, 0)
  assert.ok(s.exertion > 0)
  for (let i = 0; i < 34; i++) step(1 / 60, { held: { aim: true } })
  assert.ok(Math.abs(camera.fov - 56) < .03)
  s.reducedMotion = true
  for (let i = 0; i < 30; i++) step(1 / 60, { ...move, yaw: .245 + .044 * i, pitch: -.4 })
  assert.equal(Math.abs(camera.rotation.z), 0)
  assert.equal(camera.rotation.x, -.4)
  assert.ok(camera.fov <= 82)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createMatch } from './run.js'
import { leapTiming } from '../shared/leaper.js'

const town = JSON.parse(readFileSync(new URL('./arena/layout.json', import.meta.url)))
const roof = x => ({ base: [x, 0, -6.63], edge: [x, 4, -7.25], lip: [x, 4, -7], normal: [0, 1] })
const block = { ...town, spawn: [0, 0, 0], walls: [[-7, -10, 7, -7]], obstacles: [],
  floors: [], rooftops: [roof(0), roof(1.6)] }
const start = { pressed: { start: true } }
const jumpHeld = { held: { jump: true } }

function encounter(duo = false) {
  const events = []
  const match = createMatch(block, () => .47, (name, p, id) => events.push({ name, id }))
  const inputs = new Map([[1, start]])
  if (duo) inputs.set(2, start)
  match.step(.05, inputs)
  const g = match.players.get(1), ally = match.players.get(2)
  if (ally) Object.assign(ally.feet, { x: 3, z: 2.4 })
  match.enemies.length = 0
  assert.ok(g.pick('leaper', 0))
  const e = match.enemies[0]
  assert.equal(e.role, 'leaper')
  function step(first = jumpHeld, second = {}) {
    inputs.set(1, first)
    if (duo) inputs.set(2, second)
    match.step(.05, inputs)
  }
  function until(action, count = 150) {
    for (let i = 0; i < count && e.action !== action; i++) step()
    assert.equal(e.action, action)
  }
  return { match, g, ally, e, events, step, until }
}

function aim(g, e, height, forward) {
  const dx = g.feet.x - e.x - Math.sin(e.yaw) * forward * e.scale
  const dz = g.feet.z - e.z - Math.cos(e.yaw) * forward * e.scale
  return { yaw: Math.atan2(dx, dz), pitch: Math.atan2(e.y + height * e.scale - g.camera.position.y,
    Math.hypot(dx, dz)), pressed: { fire: true } }
}

test('the real town director introduces an actual climber after the first boss', () => {
  const match = createMatch(town, () => .47)
  const inputs = new Map([[1, start]])
  match.step(.1, inputs)
  inputs.set(1, {})
  let bossWave = 0, arrival
  for (let i = 0; i < 1850 && !arrival; i++) {
    match.enemies.length = 0
    match.step(.1, inputs)
    const wave = match.players.get(1).state.wave
    if (match.enemies.some(e => e.role === 'boss')) bossWave = wave
    arrival = match.enemies.find(e => e.role === 'leaper')
    if (arrival) assert.equal(wave, 5)
  }
  assert.equal(bossWave, 4)
  assert.equal(arrival.action, 'climb')
  assert.ok(town.rooftops.includes(arrival.leap.roof))
})

test('the held jump cannot pre-escape the pin, solo pause freezes it and a fresh press shoves once', () => {
  const { match, g, e, events, step, until } = encounter()
  for (let i = 0; i < 27; i++) step()
  assert.ok(e.y > .8 && e.y < 3 && e.action === 'climb')
  until('watch')
  assert.equal(e.y, 4)
  until('pounce')
  assert.equal(g.windup, e)
  assert.equal(e.targetId, g.id)
  assert.equal(e.impact, e.actionAt + leapTiming.pounce)
  until('pin')
  assert.ok(g.state.pinned && g.state.grabbed && !g.state.lowGrab)
  assert.equal(g.holder, e)
  assert.equal(g.windup, null)
  step({ pressed: { pause: true } })
  const stoppedAt = match.time
  for (let i = 0; i < 25; i++) step()
  assert.equal(match.time, stoppedAt)
  assert.ok(g.state.pinned)
  step({ pressed: { pause: true } })
  for (let i = 0; i < 14; i++) step()
  assert.equal(g.state.health, 100)
  assert.ok(g.state.eye < .63 && g.state.grounded)
  assert.ok(g.camera.rotation.x > .25 && g.camera.rotation.x < .8)
  assert.equal(g.camera.basePitch, -.04)
  for (let i = 0; i < 6; i++) step()
  assert.ok(g.state.health < 100 && g.state.pinned)
  const z = e.z
  step({ pressed: { jump: true } })
  for (let i = 0; i < 8; i++) step()
  assert.equal(e.action, 'shove')
  assert.ok(e.z < z - 1)
  assert.ok(g.state.eye > 1.56 && Math.abs(g.camera.rotation.x + .04) < .08)
  assert.ok(g.state.grounded && !g.state.pinned && !g.state.grabbed)
  assert.equal(events.filter(a => a.name === 'shove').length, 1)
  assert.deepEqual(events.filter(a => a.name.startsWith('leaper')).map(a => a.name),
    ['leaperClimb', 'leaperWatch', 'leaperPounce', 'leaperLand'])
})

test('a sidestep beats the committed jump without transferring it to a teammate in the lane', () => {
  const { g, ally, e, step, until } = encounter(true)
  until('pounce')
  assert.equal(e.targetId, 1)
  const end = { ...e.leap.end }
  for (let i = 0; i < 12; i++) step({ axes: { moveX: 1 } })
  assert.ok(g.feet.x > 1.5)
  Object.assign(ally.feet, { x: 0, z: 0 })
  until('land')
  assert.ok(!g.holder && !ally.holder && !g.windup && !ally.windup)
  assert.ok(Math.abs(e.x - end.x) < .01 && Math.abs(e.z - end.z) < .01)
  for (let i = 0; i < 22; i++) step()
  assert.equal(e.action, 'land')
  assert.equal(ally.state.health, 100)
})

test('simultaneous climbers cannot pin one seat twice and a teammate can free the victim', () => {
  const { match, g, ally, e, step, until } = encounter(true)
  assert.ok(ally.pick('leaper', 1))
  const second = match.enemies[1]
  assert.equal(second.role, 'leaper')
  until('pin')
  assert.equal(second.action, 'watch')
  assert.equal(g.holder, e)
  step({}, aim(ally, e, .75, .41))
  assert.equal(e.action, 'fall')
  assert.equal(e.hitBy, 2)
  assert.ok(!g.state.pinned && !g.state.grabbed && !g.holder)
  assert.equal(ally.state.kills, 1)
  assert.equal(g.state.kills, 0)
  assert.equal(second.action, 'watch')
})

test('disconnect during the warning or pin releases only that seat and leaves no stale target', () => {
  for (const action of ['pounce', 'pin']) {
    const { match, g, e, ally, until } = encounter(true)
    until(action)
    const inputs = new Map([[2, {}]])
    match.step(.05, inputs)
    assert.equal(match.players.has(1), false)
    assert.equal(e.impact, 0)
    assert.equal(g.state.pinned, false)
    inputs.set(1, start)
    match.step(.05, inputs)
    inputs.set(1, {})
    for (let i = 0; i < 38; i++) match.step(.05, inputs)
    const newcomer = match.players.get(1)
    assert.notEqual(newcomer, g)
    assert.ok(!newcomer.state.pinned && !ally.state.pinned)
    assert.equal(newcomer.state.health, 100)
    if (action === 'pounce') assert.equal(e.action, 'land')
  }
})

test('a shot at the crouched silhouette during the warning clears its reservation and drops to ground', () => {
  const { e, g, step, until } = encounter()
  until('pounce')
  step(aim(g, e, 1.02, .26))
  assert.equal(e.action, 'fall')
  assert.equal(e.hitPart, -1)
  assert.equal(e.impact, 0)
  assert.equal(g.windup, null)
  assert.ok(e.y > 3.5 && e.drop)
  for (let i = 0; i < 21; i++) step()
  assert.equal(e.y, 0)
  assert.ok(e.z > -7 && !g.state.pinned)
})

test('a wipe releases the pin and a new round inherits neither a holder nor an airborne enemy', () => {
  const { match, e, g, step, until } = encounter()
  until('pin')
  g.state.health = 1
  for (let i = 0; i < 24; i++) step()
  assert.equal(g.state.mode, 'dead')
  assert.ok(!g.state.pinned && !g.state.grabbed && !g.holder)
  const oldRound = match.round
  step(start)
  assert.equal(match.round, oldRound + 1)
  assert.equal(g.state.mode, 'playing')
  assert.ok(!g.state.pinned && !g.holder && !g.windup && !match.enemies.includes(e))
})

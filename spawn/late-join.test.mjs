import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createMatch } from './run.js'

const layout = JSON.parse(readFileSync(new URL('./arena/layout.json', import.meta.url)))
function room(...ids) {
  const match = createMatch(layout, () => .47)
  const seats = new Set(ids)
  function tick(inputs = {}, dt = .05) {
    match.step(dt, new Map(Array.from(seats, (id, seat) => [id, { seat,
      held: {}, pressed: {}, axes: {}, ...inputs[id]
    }])))
  }
  const start = (...players) => tick(Object.fromEntries(players.map(id => [id, { pressed: { start: true } }])))
  const state = id => match.players.get(id).state
  tick()
  return { match, seats, tick, start, state }
}

test('four seats share a single clock, enemy population and score across late joins', () => {
  const { match, seats, tick, start, state } = room(11, 23)
  start(11)
  const firstRound = match.round
  // Suppress pursuit to observe joins and score at precise wave boundaries.
  function advance(until) {
    for (let i = 0; i < 1000 && match.time < until; i++) {
      match.enemies.length = 0
      tick({}, .1)
    }
    assert.ok(Math.abs(match.time - until) < .101)
  }
  advance(45.5)
  assert.equal(state(23).mode, 'menu')
  assert.equal(state(23).health, 100)
  seats.add(35)
  seats.add(42)
  tick()
  start(23, 35, 42)
  const t = match.time
  tick()
  assert.ok(Math.abs(match.time - t - .05) < 1e-6)
  assert.equal(match.round, firstRound)
  assert.equal(match.players.size, 4)
  for (const id of seats) {
    assert.equal(state(id).wave, 2)
    assert.equal(state(id).score, 250)
    assert.equal(state(id).remaining, match.enemies.filter(e => e.hp > 0).length)
  }
  advance(91)
  for (const id of seats) assert.equal(state(id).score, 750)
})

test('a shared pickup is claimed once, and a replacement does not inherit the departing inventory', () => {
  const { match, seats, tick, start, state } = room(11, 23)
  start(11, 23)
  const pickup = match.supplies.find(p => p.type === 'scatter')
  for (const { feet } of match.players.values()) Object.assign(feet, { x: pickup.x, z: pickup.z })
  const collect = { pressed: { collect: true } }
  tick({ 11: collect, 23: collect })
  const equipped = [...seats].filter(id => state(id).weapon === 'scatter')
  assert.equal(equipped.length, 1)
  const expiry = pickup.readyAt
  assert.ok(expiry > match.time)
  seats.delete(equipped[0])
  tick()
  assert.ok(!match.players.has(equipped[0]))
  seats.add(98)
  tick()
  start(98)
  assert.equal(state(98).weapon, 'pistol')
  assert.equal(pickup.readyAt, expiry)
})

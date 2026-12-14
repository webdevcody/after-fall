import test from 'node:test'
import assert from 'node:assert/strict'
import { buttons, sample, command, readSeat, writeSeat, seatStride, enemyStride, readEnemy, writeEnemy } from './native/wire.js'

test('rapid input edges survive packet gaps and four-bit wrap without repeating a shove', () => {
  const panel = {
    ...Object.fromEntries(buttons.map(key => [key, {}])), alternate: { held: true },
    pulse: 0, extra: 0, move: { right: 1, forward: -1 }, look: { turn: .6, tilt: -.2 }
  }
  const member = { seat: 2, pulse: 0, extra: 0, age: 0 }
  for (let i=0; i<20; i++) {
    sample(panel, { jump: true, collect: true, held: {} })
    sample(panel, { held: {} })
    const tap = command(panel, member)
    assert.ok(tap.pressed.jump && tap.pressed.collect && tap.held.aim)
    assert.equal(Object.values(tap.pressed).filter(Boolean).length, 2)
    const again = command(panel, member)
    assert.equal(Object.values(again.pressed).filter(Boolean).length, 0)
  }
  member.age = 1
  const stale = command(panel, member)
  assert.equal(stale.held.aim, false)
  assert.deepEqual(stale.axes, { moveX: 0, moveZ: 0 })
})

test('a full snapshot keeps every seat and the final actor intact', () => {
  const seats = new Float32Array(4 * seatStride + 1).fill(-101)
  const actors = new Float32Array(30 * enemyStride + 1).fill(-101)
  for (let index=3; index>=0; index--) {
    const state = { mode: 'playing', weapon: 'pistol', kills: index, score: 200, health: 100 - index }
    const feet = { x: index, y: .4, z: 1 }
    writeSeat(seats, index, index + 40, { state, feet, camera: { position: feet, rotation: feet, basePitch: 0, fov: 82 } })
  }
  for (let index=29; index>=0; index--) {
    writeEnemy(actors, index, { id: 11 + index, targetId: index % 4 + 40, action: 'lunge', style: 'swipeR', hitCount: 23 })
  }
  assert.equal(actors.at(-1), -101)
  assert.equal(seats.at(-1), -101)
  for (let index=0; index<30; index++) {
    const enemy = readEnemy(actors, index)
    assert.equal(enemy.id, 11 + index)
    assert.equal(enemy.style, 'swipeR')
    assert.equal(enemy.hitCount, 23)
    const s = readSeat(seats, index % 4, {})
    assert.equal(s.id, enemy.targetId)
    assert.equal(s.health, 100 - (index % 4))
    assert.equal(s.kills, index % 4)
  }
})

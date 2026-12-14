import test from 'node:test'
import assert from 'node:assert/strict'
import { infectedPose } from './infected-pose.js'

function enemy(mutant = false) {
  return {
    kind: mutant ? 'mutant' : 'zombie', mutant, scale: mutant ? 1.116 : 1,
    x: 0, z: 0, y: 0, yaw: 0, vx: 0, vz: 0, speed: mutant ? 1.58 : 1.26,
    phase: .3, action: 'walk', actionAt: 0, variant: mutant ? '2' : ''
  }
}
const dt = 1 / 60
const layout = { bounds: [-8, -8, 8, 8], walls: [], obstacles: [], floors: [] }

test('walk speed follows travel over the actual scaled gait and yaw is in degrees', () => {
  for (const mutant of [false, true]) {
    const e = enemy(mutant)
    e.yaw = Math.PI / 2
    const stride = (mutant ? 1.322 / .91 : 1.082 / 1.23) * e.scale
    for (let i = 0; i < 60; i++) {
      const { rotation, clip, rate } = infectedPose(e, i * dt, dt, layout)
      assert.equal(clip, mutant ? 'walk2' : 'walk')
      assert.equal(rotation.yaw, 90)
      assert.ok(Math.abs(rate * stride - e.speed) < .001)
      e.x += e.speed * dt
    }
    for (let i = 0; i < 30; i++) infectedPose(e, 1 + i * dt, dt)
    assert.ok(infectedPose(e, 1.5, dt).rate < .1)
  }
})

test('native grab loops in sync with the struggle, then the shove rolls away from the incoming force', () => {
  const e = enemy(true)
  e.action = 'lunge'
  const lunge = infectedPose(e, .5, dt)
  assert.equal(lunge.clip, 'reach2')
  assert.ok(Math.abs(.53 * lunge.rate / 1.15 - .46) < .002)
  e.action = 'grab'
  e.actionAt = .53
  const held = infectedPose(e, .54, dt)
  assert.equal(held.clip, 'grab2')
  assert.equal(held.rate, 1)
  Object.assign(e, { action: 'shove', actionAt: 1, vx: 6 })
  const shove = infectedPose(e, 1.13, dt)
  assert.equal(shove.clip, 'shove2')
  assert.ok(shove.rotation.roll < -5)
  assert.ok(Math.abs(infectedPose(e, 1.95, dt).rotation.roll) < .2)
})

test('consecutive impacts use fresh impulses and the root stays on the collision anchor', () => {
  const e = enemy()
  Object.assign(e, { action: 'hit', vx: -1.65 })
  const left = infectedPose(e, .06, dt)
  Object.assign(e, { actionAt: .11, vx: 1.65 })
  const right = infectedPose(e, .17, dt)
  assert.ok(left.rotation.roll > 1 && right.rotation.roll < -1)
  assert.notEqual(left.clip, right.clip)
  assert.deepEqual(right.feetPosition, { x: e.x, y: e.y, z: e.z })
})

test('landing turns toward the impact, keeps its take and responds to the local sidewalk', () => {
  for (const sign of [-1, 1]) {
    const e = enemy()
    Object.assign(e, { action: 'fall', vx: sign * 3, vz: -1 })
    const start = infectedPose(e, 0, dt, layout)
    const end = infectedPose(e, 1.7, dt, layout)
    assert.equal(start.clip, end.clip)
    assert.equal(start.rotation.yaw, 0)
    assert.ok(sign * end.rotation.yaw < -20)
    assert.ok(Math.abs(end.feetPosition.y) < .001)
  }
  const e = enemy()
  Object.assign(e, { action: 'fall', vz: -1.65 })
  const slope = infectedPose(e, 1.9, dt, { ...layout, floors: [[-3, -5, 3, -.65, .128]] })
  assert.ok(slope.rotation.pitch > 4 && slope.rotation.pitch < 9)
})

test('the contact planner directs a fall clear of a wall or post', () => {
  for (const obstacle of [{ walls: [[-1, -1.1, 1, -.8, 2]] }, { obstacles: [[0, -1.1, .26, 2]] }]) {
    const e = enemy()
    Object.assign(e, { action: 'fall', vz: -1.65 })
    const { rotation } = infectedPose(e, 1.5, dt, { ...layout, ...obstacle })
    assert.ok(Math.abs(rotation.yaw) > 25)
  }
})

test('a leg loss buckles once, preserves the surviving side through other injuries, and stays low', () => {
  for (const [bit, take] of [[4, ''], [8, '2']]) {
    const e = enemy(true)
    Object.assign(e, { crawling: true, action: 'hit', severed: bit, crawlAt: 0 })
    assert.equal(infectedPose(e, 0, dt).clip, 'buckle' + take)
    e.severed |= 1
    e.actionAt = .22
    assert.equal(infectedPose(e, .5, dt).clip, 'buckle' + take)
    for (const [index, [action, clip]] of Object.entries([
      ['walk', 'crawl'], ['lunge', 'snatch'], ['grab', 'struggle'], ['shove', 'retreat'],
      ['walk', 'crawl'], ['fall', 'sprawl']
    ])) {
      e.action = action
      e.actionAt = 1 + Number(index)
      // With the left arm gone the right hand always leads a reach.
      assert.equal(infectedPose(e, e.actionAt, dt).clip, clip === 'snatch' ? 'snatch2' : clip + take)
    }
  }
})

test('swipes use the matching limb on each rig and switch to an intact arm after a loss', () => {
  for (const mutant of [true, false]) {
    const e = { ...enemy(mutant), action: 'lunge', style: 'swipeL' }
    const left = mutant ? 'lunge' : 'lunge2'
    const right = mutant ? 'lunge2' : 'lunge'
    assert.equal(infectedPose(e, .1, dt).clip, left)
    e.style = 'swipeR'
    assert.equal(infectedPose(e, .2, dt).clip, right)
    e.severed = 2
    assert.equal(infectedPose(e, .3, dt).clip, left)
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { encounter } from './test-support/encounter.js'
import { leapTiming } from '../shared/leaper.js'

const block = {
  walls: [[-7, -10, 7, -7]],
  rooftops: [{ base: [0, 0, -6.63], edge: [0, 4, -7.25], lip: [0, 4, -7], normal: [0, 1] }]
}

async function stage(t) {
  const world = await encounter([], block)
  t.after(() => world.group.dispose())
  assert.ok(world.group.rooftop())
  assert.equal(world.group.rooftop(), false)
  return world
}

test('a visible ascent, perch and warning lead to one pin and one grounded shove at different frame rates', async t => {
  for (const fps of [15, 60, 120]) {
    const { group, events, ctx, advance, untilGrab } = await stage(t)
    const p = group.nearest()
    assert.equal(p.y, 0)
    advance(1.4, fps)
    assert.ok(p.y > 1.1 && p.y < 3)
    advance(1.5, fps)
    assert.equal(p.y, 4)
    advance(1.5, fps)
    const cue = events.find(a => a.name === 'leaperPounce')
    assert.equal(cue.contact, leapTiming.pounce)
    assert.equal(cue.role, 'leaper')
    assert.equal(p.y, 4)
    advance(.75, fps)
    assert.ok(p.y > 4 && p.z > -7)
    untilGrab(fps)
    assert.ok(ctx.state.pinned && ctx.state.grabbed && !ctx.state.lowGrab)
    assert.equal(ctx.state.health, 100)
    assert.ok(group.grabFocus())
    assert.deepEqual(events.map(a => a.name), ['leaperClimb', 'leaperWatch', 'leaperPounce', 'leaperLand', 'grab'])
    assert.ok(events.every(a => a.role === 'leaper' && a.id === cue.id))
    assert.equal(events[3].pinned, true)
    ctx.state.mode = 'paused'
    group.event('pause')
    advance(1.2, fps)
    assert.ok(ctx.state.pinned && !group.shove())
    ctx.state.mode = 'playing'
    const z = p.z
    assert.ok(group.shove())
    assert.ok(!ctx.state.pinned && !ctx.state.grabbed && !group.shove())
    advance(.7, fps)
    assert.ok(p.z < z - 1)
    assert.equal(ctx.state.health, 100)
    assert.equal(events.filter(a => a.name === 'shove').length, 1)
  }
})

test('a paused warning resumes, a running player evades, and the leaper recovers on foot', async t => {
  const { group, ctx, advance, events } = await stage(t)
  advance(4.3)
  ctx.state.mode = 'paused'
  group.event('mode')
  advance(2)
  assert.equal(group.nearest().y, 4)
  ctx.state.mode = 'playing'
  ctx.camera.position.x = 2
  advance(1.6)
  const p = group.nearest()
  assert.equal(p.y, 0)
  assert.ok(Math.abs(p.x) < .01)
  assert.ok(!ctx.state.grabbed && !ctx.state.pinned)
  assert.equal(events.find(a => a.name === 'leaperLand').pinned, false)
  assert.ok(!events.some(a => a.name === 'leaperCancel'))
  advance(.6)
  assert.ok(Math.abs(p.x) < .01)
  advance(1)
  assert.ok(p.x > .1)
})

test('moving to the opposite side of the building leads to a safe descent with no attack cue', async t => {
  const { group, ctx, advance, events } = await stage(t)
  ctx.camera.position.z = -14
  advance(21, 20)
  assert.equal(group.nearest().y, 0)
  assert.equal(events.find(a => a.name === 'leaperLand').pinned, false)
  assert.ok(!events.some(a => a.name === 'leaperPounce' || a.name === 'grab'))
  assert.equal(ctx.state.health, 100)
})

test('the exposed perched silhouette can be interrupted while the wall and melee range still protect it', async t => {
  const { group, ctx, advance, events, roots } = await stage(t)
  advance(4.1)
  const head = roots()[0].getObjectByName('Head').localToWorld(new Vector3(0, .105, 0))
  ctx.camera.position.set(0, 1.57, -6.45)
  ctx.camera.lookAt(head)
  assert.equal(group.attack('sword'), false)
  ctx.camera.position.z = -14
  ctx.camera.lookAt(head)
  assert.equal(group.attack('pistol'), false)
  ctx.camera.position.z = 0
  ctx.camera.lookAt(head)
  assert.ok(group.attack('pistol'))
  assert.equal(events.filter(a => a.name === 'leaperCancel').length, 1)
  advance(2)
  assert.equal(group.remaining(), 0)
  assert.ok(!ctx.state.pinned && !events.some(a => a.name === 'grab'))
  assert.equal(events.find(a => a.name === 'kill').id, events[0].id)
})

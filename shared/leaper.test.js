import test from 'node:test'
import assert from 'node:assert/strict'
import { advanceDrop, advanceLeap, beginDrop, beginLeap, flightPoint, landingPlan,
  leapTiming, roofEntries, roofVisible } from './leaper.js'
import { scheduledKind, threatProfile } from './threats.js'
import { pointsForKill, spawnPicker } from './director.js'

const roof = { base: [0, 0, -6.63], edge: [0, 4, -7.25], lip: [0, 4, -7], normal: [0, 1] }
const level = { height: () => 0, bounds: [-30, -30, 30, 30], obstacles: [],
  walls: [[-7, -10, 7, -7]], rooftops: [roof], spawnPoints: [[0, -12], [10, 8]] }
const street = { x: 0, y: 0, z: 0 }

test('the role enters progressively and missing or unusable roofs never stall the spawn queue', () => {
  for (let wave = 1; wave <= 9; wave++) {
    const kinds = Array.from({ length: 50 }, (_, i) => scheduledKind('zombie', wave, i))
    assert.equal(kinds.includes('leaper'), wave >= 5)
    if (wave % 4 === 0) assert.equal(kinds[0], 'boss')
  }
  const profile = threatProfile('leaper')
  assert.ok(!profile.mutant && profile.scale === .98)
  assert.equal(pointsForKill(profile, 'pistol'), 185)
  assert.deepEqual(roofEntries({ ...level, rooftops: undefined }, [street]), [])
  assert.deepEqual(roofEntries({ ...level, rooftops: [null, {}, { ...roof, base: [NaN, 0, 0] }] }, [street]), [])
  assert.deepEqual(roofEntries({ ...level, rooftops: [{ ...roof, corridor: [null] }] }, [street]), [])
  assert.deepEqual(roofEntries(level, [street], [roof]), [])
  const requests = []
  const pick = spawnPicker({
    level, camera: { position: street, rotation: { y: 0 } }, state: { time: 195 }, visible: () => true,
    survivors: { rooftop: () => false, spawn(x, z, kind) { requests.push(kind); return true } }
  }, () => .5)
  assert.ok(pick('leaper', 19))
  assert.deepEqual(requests, ['zombie'])
})

test('a perch cannot attack behind itself, through a blocker or into a blocked landing', () => {
  const end = landingPlan(level, roof, street)
  assert.ok(end)
  assert.ok(Math.abs(end.z + .78) < .00001)
  for (const p of [{ z: -13 }, { z: 2 }, { z: -5.1 }, { x: 6, z: -5 }]) {
    assert.equal(landingPlan(level, roof, { ...street, ...p }), null)
  }
  assert.equal(landingPlan({ ...level, walls: [[-1, -4, 1, -3]] }, roof, street), null)
  assert.equal(landingPlan({ ...level, obstacles: [[0, -.78, .45, .4]] }, roof, street), null)
  const beam = { ...roof, corridor: [[-.8, 3, -4, .8, 8, -2]] }
  assert.equal(landingPlan(level, beam, street), null)
  assert.equal(roofVisible(level, roof, { ...street, y: 1.6 }, { x: 0, y: 4.9, z: -7.25 }), true)
  assert.equal(roofVisible(level, roof, { ...street, y: 1.6 }, { x: 0, y: 3.7, z: -7.25 }), false)
  for (let i = 0; i <= 100; i++) {
    const q = flightPoint(roof, end, i / 100)
    if (Math.abs(q.z + 7) < .04) assert.ok(q.y > 4.67)
  }
})

function trial(players) {
  const l = beginLeap(roof)
  const p = { x: 0, y: 0, z: roof.base[2] }
  return { l, p, tick: dt => advanceLeap(level, l, dt, p, players) }
}

test('perch tracks, commits once, and the airborne arc cannot transfer to a second person', () => {
  const players = [{ id: 41, feet: { ...street }, ready: true }]
  const { l, p, tick } = trial(players)
  tick(1.1)
  assert.ok(p.y > .5 && p.y < 3)
  assert.equal(tick(1.4), 'watch')
  assert.equal(p.y, 4)
  players[0].feet.x = 2
  tick(.5)
  const right = l.yaw
  players[0].feet.x = 0
  tick(.5)
  assert.ok(l.yaw < right)
  assert.equal(tick(.4), 'pounce')
  assert.equal(l.targetId, 41)
  const end = { ...l.end }
  tick(leapTiming.windup - .01)
  assert.ok(Math.abs(p.z - roof.edge[2]) < .000001)
  tick(.3)
  assert.ok(p.y > 4 && p.z > roof.lip[2])
  players[0].feet.x = 2
  players.push({ id: 2, feet: { ...street }, ready: true })
  assert.equal(tick(.75), 'land')
  assert.ok(Math.hypot(p.x - end.x, p.z - end.z) < .00001)
  assert.equal(l.targetId, 41)
})

test('unclaimed or covered perches dismount harmlessly; interruption falls continuously', () => {
  const players = [{ id: 1, feet: { x: 0, y: 0, z: -14 }, ready: true }]
  const { l, p, tick } = trial(players)
  tick(2.5)
  tick(16)
  assert.equal(l.action, 'pounce')
  assert.equal(l.armed, false)
  players[0].feet = { ...l.end }
  assert.equal(tick(1.74), 'land')
  assert.equal(p.y, 0)
  const aborted = trial([])
  aborted.tick(2.5)
  const drop = beginDrop(level, aborted.l, aborted.p)
  const initial = aborted.p.y
  for (let i = 0; i < 100; i++) {
    const prior = aborted.p.y
    advanceDrop(drop, 1 / 60, aborted.p)
    assert.ok(aborted.p.y <= prior)
    if (!i) assert.ok(aborted.p.y > initial - .03)
  }
  assert.equal(aborted.p.y, 0)
  assert.ok(aborted.p.z > -6.7)
})

test('an interrupted airborne body keeps its momentum to the surveyed landing point', () => {
  const { l, p, tick } = trial([{ id: 1, feet: street, ready: true }])
  tick(2.5)
  tick(1.5)
  tick(1.1)
  const drop = beginDrop(level, l, p)
  for (let i = 0; i < 55; i++) {
    const z = p.z
    advanceDrop(drop, 1 / 60, p)
    assert.ok(p.z >= z && p.z - z < .16)
    assert.ok(p.y >= 0)
  }
  assert.ok(Math.abs(p.z - l.end.z) < .001)
  assert.equal(p.y, 0)
})

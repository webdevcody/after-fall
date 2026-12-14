import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { contact } from './contact.js'
import { createRun } from './run.js'

const layout = JSON.parse(readFileSync(new URL('./arena/layout.json', import.meta.url)))

test('standing hit zones rotate with the walker and missing limbs stop catching hits', () => {
  for (const yaw of [0, Math.PI * .43, Math.PI, -1.89]) {
    const e = { x: 2, y: .13, z: -11, yaw, scale: 1.07, severed: 0 }
    const hit = (x, y) => contact(e, {
      x: e.x + x * Math.cos(yaw) * e.scale + 3 * Math.sin(yaw), y: e.y + y * e.scale,
      z: e.z - x * Math.sin(yaw) * e.scale + 3 * Math.cos(yaw)
    }, yaw, 0, 1, false)
    assert.equal(hit(0, 1.63).part, -1)
    assert.equal(hit(0, 1.63).zone, 'head')
    assert.equal(hit(0, .87).zone, 'waist')
    assert.equal(hit(.11, 1.23).zone, 'chest')
    assert.equal(hit(.11, 1.23).side, -1)
    assert.equal(hit(-.11, 1.23).side, 1)
    assert.equal(hit(0, 1.23).side, 0)
    assert.equal(hit(.31, 1.12).zone, 'limb')
    assert.equal(hit(0, 1.14).part, 0)
    assert.equal(hit(.31, 1.12).part, 1)
    assert.equal(hit(-.31, 1.1).part, 2)
    assert.equal(hit(.13, .39).part, 4)
    assert.equal(hit(-.13, .42).part, 8)
    e.severed = 1 | 8
    assert.equal(hit(.31, 1.12), null)
    assert.equal(hit(-.13, .42), null)
    assert.equal(hit(.13, .42).part, 4)
  }
})

test('a leg hit produces a living crawler with lower hit zones and one-press escape', () => {
  const g = createRun(layout, () => .47, () => {})
  g.step(.016, { pressed: { start: true } })
  const victim = g.enemies[0]
  Object.assign(victim, { x: g.feet.x, z: g.feet.z - 2, yaw: 0, y: 0, scale: 1 })
  g.enemies.length = 1
  g.step(.016, { pitch: Math.atan2(.39 - 1.57, 2), yaw: -.06, pressed: { fire: true } })
  assert.equal(victim.severed, 4)
  assert.equal(victim.hitWeapon, 'pistol')
  assert.equal(victim.hitZone, 'limb')
  assert.equal(victim.hitSide, -1)
  assert.equal(victim.hp, 34)
  assert.equal(victim.crawling, true)
  const before = victim.z
  for (let i = 0; i < 60; i++) g.step(1 / 60)
  const p = { x: victim.x, y: 1.16, z: victim.z + 3 }
  assert.equal(contact(victim, p, victim.yaw, 0, g.state.time, false), null)
  p.y = .48
  assert.equal(contact(victim, p, victim.yaw, 0, g.state.time, false).part, -1)
  assert.ok(victim.z - before < .25)
  for (let i = 0; i < 480 && !g.state.grabbed; i++) g.step(1 / 60)
  assert.ok(g.state.grabbed && g.state.lowGrab)
  for (let i = 0; i < 20; i++) g.step(1 / 60)
  assert.ok(g.camera.basePitch < -.62)
  g.step(.016, { pressed: { jump: true } })
  assert.equal(g.state.grabbed, false)
  assert.equal(victim.action, 'shove')
  for (let i = 0; i < 30; i++) g.step(1 / 60)
  assert.ok(g.camera.basePitch > -.53)
})

test('prone labels follow the contact surface, independent of world height', () => {
  const e = { x: 0, y: 2, z: 0, yaw: 0, scale: 1, crawling: true, crawlAt: 0 }
  const see = z => contact(e, { x: -3, y: 2.17, z }, -Math.PI/2, 0, 1, false)
  assert.equal(see(-.1).zone, 'waist')
  assert.equal(see(.06).zone, 'chest')
})

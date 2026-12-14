import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { equipment, pickupPrompt, playerState } from '../shared/campaign.js'
import { insertBits } from '../shared/reload-motion.js'
import { starts, schema } from './native/arena.js'
import {
  buttons, command, sample, seatStride, enemyStride, stockTypes, readSeat, writeSeat, readEnemy, writeEnemy
} from './native/wire.js'

const level = JSON.parse(await readFile(new URL('arena/layout.json', import.meta.url)))
const game = state => ({
  state, feet: { x: 1.25, y: .1, z: -2 },
  camera: { position: { y: 1.67 }, rotation: { x: -.08, y: .245, z: 0 }, basePitch: -.04, fov: 82 }
})

test('every equipment item, drop and base pickup has a bounded replicated value', () => {
  assert.deepEqual(new Set(schema.heldItem), new Set(Object.keys(equipment)))
  assert.deepEqual(new Set(stockTypes), new Set(['', 'ammo', 'health', ...Object.keys(equipment)]))
  assert.equal(stockTypes.length, new Set(stockTypes).size)
  assert.ok(level.pickups.length <= 15, 'stock[15] holds the first invalid snapshot channel')
  for (const p of level.pickups) assert.ok(stockTypes.includes(p.type), p.type)
})

test('server snapshots preserve slots, partial magazines, notices and distinct selected/held items', () => {
  const buffer = new Float32Array(4 * seatStride + 1).fill(-777)
  const examples = [
    [null, 'pistol', 'knife'], ['ak', 'carbine', 'sword'], ['deagle', 'scatter', 'sledge'],
    ['pistol', 'deagle', 'knife']
  ]
  for (let index = 0; index < 4; index++) {
    const slots = examples[index]
    const s = Object.assign(playerState(), {
      slots, selectedSlot: index === 0 ? 1 : 3, lastGunSlot: index === 0 ? 1 : 2,
      weapon: index === 0 ? 'pistol' : slots[2], mode: 'playing', health: 77.5,
      promptType: index === 0 ? 'ak' : 'carbine', pickupType: slots[2], pickupAt: 1.25
    })
    const id = 20 + index
    for (const item of slots) if (item) {
      const capacity = equipment[item].capacity
      s.inventory[item] = { ammo: Math.floor(capacity / 2), reserve: capacity * 2, capacity }
    }
    writeSeat(buffer, index, id, game(s))
    const row = readSeat(buffer, index, {})
    assert.equal(row.id, id)
    assert.equal(row.health, 77.5)
    assert.equal(row.weapon, s.weapon)
    assert.equal(row.lastGunSlot, s.lastGunSlot)
    assert.equal(row.selectedSlot, s.selectedSlot)
    assert.equal(row.pickupType, s.pickupType)
    assert.equal(row.pickupAt, 1.25)
    assert.deepEqual(row.slots, s.slots)
    for (const item of slots) if (item) assert.deepEqual(row.inventory[item], s.inventory[item])
    assert.equal(row.prompt, pickupPrompt(s, s.promptType))
    assert.equal(buffer[(index + 1) * seatStride], -777)
    assert.ok(!buffer.subarray(index * seatStride, (index + 1) * seatStride).includes(-777))
  }
  assert.ok(buffer.every(Number.isFinite))
  assert.equal(readSeat(buffer, 2, {}).prompt, 'E · Interact')
})

test('paint shares the existing flag channel without changing older clients or adjacent seats', () => {
  assert.deepEqual(Object.values(insertBits).sort((a, b) => a - b), [1, 2, 4, 8, 16])
  const data = new Float32Array(2 * seatStride)
  const state = { ...playerState(), mode: 'playing', aiming: true, pinned: true, reducedMotion: true }
  writeSeat(data, 1, 9, game(state))
  const legacy = data.slice()
  const flagIndex = seatStride + 52
  assert.equal(readSeat(legacy, 1, { insertMask: 31 }).insertMask, 0)
  for (let value = 0; value < 32; value++) {
    writeSeat(data, 1, 9, game({ ...state, insertMask: value }))
    const seat = readSeat(data, 1, {})
    assert.equal(seat.insertMask, value)
    assert.ok(seat.aiming && seat.pinned && seat.reducedMotion && !seat.reloading)
    data[flagIndex] &= 0xfff // previous readers inspect only the first 12 flags
    assert.deepEqual(data, legacy)
  }
})

test('all threat roles, shock timing, rush cues and hit metadata fit inside the fixed enemy stride', () => {
  const data = new Float32Array(30 * enemyStride + 1).fill(-777)
  for (let i = 0; i < 30; i++) {
    const role = ['runner', 'boss', 'walker', 'mutant'][i % 4]
    const e = {
      id: i + 1, generation: 7, role, mutant: role === 'boss' || role === 'mutant',
      action: 'lunge', style: role === 'boss' ? 'shock' : 'swipeR',
      actionAt: 181, impact: 181.75, rushAt: role === 'runner' ? 180.25 : -100,
      hitAt: 179.25, hitPart: -1, hitBy: 42, hitCount: 2, hitX: 1.125, hitY: 1.5, hitZ: -4
    }
    writeEnemy(data, i, e)
    const row = readEnemy(data, i)
    for (const [key, value] of Object.entries(e)) assert.equal(row[key], value, key)
    assert.equal(data[(i + 1) * enemyStride], -777)
    assert.ok(!data.subarray(i * enemyStride, (i + 1) * enemyStride).includes(-777))
  }
  assert.ok(data.every(Number.isFinite))
})

test('impact metadata survives role and seat changes without stealing a float or changing previous losses', () => {
  const data = new Float32Array(enemyStride*2 + 1).fill(-11)
  const fields = [['waist', 0], ['head', -1], ['limb', 8], ['chest', 0], ['chest', -1]]
  for (const hitWeapon of Object.keys(equipment)) for (const [hitZone, hitPart] of fields) {
    for (const hitSide of [-1,0,1]) {
      const e = { id: 12, hitWeapon, hitZone, hitSide, hitPart, hitBy: 99, hitTurn: -2.35,
        severed: 12, severedPart: 4, role: 'boss', hitCount: 9 }
      writeEnemy(data, 1, e)
      const { hitTurn, ...rest } = readEnemy(data, 1)
      for (const key of Object.keys(e)) if (key !== 'hitTurn') assert.equal(rest[key], e[key], key)
      assert.ok(Math.abs(hitTurn - Math.PI*2 - e.hitTurn) < Math.PI/256)
      assert.equal(data[enemyStride-1], -11)
      assert.equal(data.at(-1), -11)
    }
  }
  writeEnemy(data, 1, { id: 12, severedPart: 8, hitPart: -1 })
  const legacy = readEnemy(data, 1)
  assert.equal(legacy.hitWeapon, undefined)
  assert.equal(legacy.hitZone, 'head')
  assert.equal(legacy.severedPart, 8)
})

test('three slot bindings survive rapid press/release and counter rollover without replaying stale input', () => {
  const panel = { pulse: 0, extra: 0, move: {}, look: {}, alternate: {} }
  const owner = { seat: 0, pulse: 0, extra: 0, age: 0 }
  for (const key of buttons) panel[key] = {}
  const assignments = Object.values(starts).flat()
  assert.ok(starts.quick.includes('KeyQ') && !assignments.includes('Digit4'))
  assert.ok(!buttons.includes('cycle'))
  for (let index = 1; index <= 3; index++) {
    const key = 'slot' + index
    assert.ok(starts[key].includes('Digit' + index))
    for (let repeat = 0; repeat < 20; repeat++) {
      panel[key].pressed = true
      sample(panel, { held: {} })
      panel[key].pressed = false
      sample(panel, { held: {} })
      const first = command(panel, owner)
      assert.deepEqual(buttons.filter(b => first.pressed[b]), [key])
      assert.equal(command(panel, owner).pressed[key], false)
    }
  }
  sample(panel, { held: { fire: true }, slot2: true })
  assert.ok(command(panel, owner).held.fire)
  owner.age = .7
  assert.equal(command(panel, owner).held.fire, false)
})

test('a quick press persists between room ticks, never auto-repeats and clears outside a run', () => {
  const panel = { pulse:0, extra:0, move:{}, look:{}, alternate:{} }
  const owner = { seat:0, pulse:0, extra:0, age:0 }
  for (const key of buttons) panel[key] = {}
  const key = (pressed, held, playing=true) => {
    panel.quick = { pressed, held }
    sample(panel, { held:{}, playing })
  }
  const read = () => command(panel, owner)
  key(true, true, false)
  key(false, false)
  assert.equal(read().pressed.quick, false)
  for (let i=0; i<20; i++) {
    key(true,true)
    key(false,false)
    const action=read()
    assert.deepEqual(buttons.filter(b=>action.pressed[b]), ['quick'])
    assert.equal(action.held.quick,false)
    assert.equal(read().pressed.quick,false)
  }
  key(true,true)
  assert.equal(read().pressed.quick,true)
  for (let i=0; i<80; i++) {
    key(i%7===0,true)
    assert.equal(read().pressed.quick,false)
  }
  key(false,false)
  key(true,false)
  owner.age=.7
  assert.equal(read().pressed.quick,false)
  owner.age=0
  assert.equal(read().pressed.quick,false)
  // A single frame can contain both edges of a very short click.
  key(true,false)
  assert.equal(read().pressed.quick,true)
  assert.equal(read().pressed.quick,false)
})

test('a leaper and a pinned player round trip without changing the fixed snapshot layout', () => {
  const data = new Float32Array(enemyStride * 2).fill(-777)
  for (const action of ['climb', 'watch', 'pounce', 'pin', 'land', 'shove']) {
    const actor = { id: 32, role: 'leaper', x: 6.5, y: 3.25, z: 0, targetId: 12,
      action, actionAt: 182.25, until: 184, impact: action === 'pounce' ? 184 : 0 }
    writeEnemy(data, 0, actor)
    const e = readEnemy(data, 0)
    for (const [key, value] of Object.entries(actor)) assert.equal(e[key], value)
    assert.equal(data[enemyStride], -777)
  }
  const state = Object.assign(playerState(), { mode: 'playing', pinned: true, grabbed: true })
  const seats = new Float32Array(seatStride * 2).fill(-777)
  writeSeat(seats, 0, 12, game(state))
  const s = readSeat(seats, 0, {})
  assert.ok(s.pinned && s.grabbed && !s.lowGrab)
  assert.equal(s.prompt, 'SPACE · Shove')
  assert.equal(seats[seatStride], -777)
  assert.equal(seatStride, 72)
  assert.equal(enemyStride, 36)
})

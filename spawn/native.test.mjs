import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { runInNewContext } from 'node:vm'
import { Euler, Quaternion, Vector3 } from 'three'
import { insertBits } from '../shared/reload-motion.js'
import { plan } from './build.mjs'
import { schema, starts } from './native/arena.js'
import { readEnemy, readSeat, stockTypes } from './native/wire.js'

// Execute exactly the staged entry point. Only platform primitives are
// replaced, so offline tests can catch wiring mistakes before an SDK play.
async function stage(entry = 'afterfall.js', fixture = false) {
  const { files } = await plan()
  assert.doesNotMatch(files.get('matchState.js'), /export function encounter\(/)
  const result = await build({
    bundle: true, entryPoints: [entry], format: 'iife', globalName: 'entry',
    write: false, logLevel: 'silent', platform: 'neutral',
    plugins: [{
      name: 'world',
      setup(b) {
        b.onResolve({ filter: /.*/ }, ({ path }) => ({ path: path.replace(/^\.\//, ''), namespace: 'world' }))
        b.onLoad({ filter: /.*/ }, ({ path }) => {
          if (path === 'lib/sound') return { contents: 'export function sound(name) { return playSound(name) }' }
          if (path === 'lib/motion/stored') return { contents: 'export function stored(id) { return { id, motion: name => name } }' }
          if (path === 'lib/motion') return { contents: 'export function play() {} export function stop() {} export function playing() {return true}' }
          // Only the test referee can position a late-wave encounter. The
          // packaged source and every device keep the ordinary public API.
          if (fixture && path === 'matchState.js') {
            return { contents: files.get(path) + '\nexport function encounter() { return match }' }
          }
          return { contents: files.get(path) }
        })
      }
    }]
  })
  return result.outputFiles[0].text
}

function participant(name) {
  const panel = { move: { right: 0, forward: 0 }, look: {}, bestScore: 0, bestWave: 0 }
  for (const [key, type] of Object.entries(schema)) {
    if (type === 'button') panel[key] = {}
    else if (!(key in panel)) panel[key] = Array.isArray(type) ? type[0] : 0
  }
  return { player: { name, fov: 0 }, arena: panel, at: {}, rotation: {} }
}

function device(code, players, local, encounter) {
  const nodes = new Set(), sounds = new Set(), links = []
  const scene = {
    room: {}, me: local.player, open: url => links.push(url), gpu: { writeBuffer() {}, writeTexture() {} },
    canvas: { width: 1280, height: 720, safeArea: [0, 0, 1280, 720] },
    pointer: { touch: false },
    having: (...properties) => [encounter, ...players, ...nodes].filter(t => properties.every(key => key in t)),
    spawn(t) {
      if (Array.isArray(t.at)) t.at = { x: t.at[1], y: t.at[2], z: t.at[3] }
      if (Array.isArray(t.rotation)) t.rotation = { x: t.rotation[0], y: t.rotation[1], z: t.rotation[2] }
      nodes.add(t)
      return t
    },
    destroy(t) { nodes.delete(t) },
    playSound(name) { sounds.add(name); return { playing: true, stop() {} } }
  }
  runInNewContext(code + '\nMath.random = () => .47', scene)
  return { tick: () => scene.entry.step(1 / 30), nodes, sounds, links, room: scene.room }
}

// Each device is a different VM. Nothing except explicitly replicated
// properties and per-player input channels is visible to the room device.
async function room({ scratch = Float32Array, fixture = false } = {}) {
  const [client, authority] = await Promise.all([stage(), stage('matchState.js', fixture)])
  const players = [], devices = new Map(), matchState = {}, encounter = { matchState }
  const referee = { Float32Array: scratch, having: (...names) => players.filter(t => names.every(n => n in t)) }
  runInNewContext('Math.random = () => .47;\n' + authority, referee)
  assert.equal(referee.entry.server, true)
  for (const [key, type] of Object.entries(referee.entry.schema)) {
    const size = /^(f32|u8)\[(\d+)\]$/.exec(type)
    matchState[key] = size ? new (size[1] === 'u8' ? Uint8Array : Float32Array)(Number(size[2])) : type === 'player' ? null : 0
  }
  const tick = (frames = 1, skipFrame) => {
    for (let i = 0; i < frames; i++) {
      referee.entry.step(encounter, 1 / 30)
      for (const [person, d] of devices) if (!skipFrame?.(person)) d.tick()
    }
  }
  function join(name, person = participant(name)) {
    players.push(person)
    const d = device(client, players, person, encounter)
    const panel = person.arena
    const tap = key => {
      panel[key].pressed = true
      tick()
      panel[key].pressed = false
      tick()
    }
    devices.set(person, d)
    tick(3)
    return { ...d, person, panel, tap, leave() {
      devices.delete(person)
      players.splice(players.indexOf(person), 1)
      tick()
    } }
  }
  return { tick, join, matchState, encounter: referee.entry.encounter }
}

test('staged server binds the camera, input, HUD, monsters, audio and inventory', async () => {
  const { tick, join } = await room()
  const { tap, panel, nodes, sounds, links, room: config } = join('One')
  assert.equal(config.maxPlayers, 4)
  assert.ok(!config.solo)
  assert.equal(panel.mode, 'menu')
  tap('invite')
  assert.deepEqual(links, ['spawn:invite'])
  tap('start')
  assert.equal(panel.remaining, 3)
  assert.equal([...nodes].filter(n => n.walker).length, 3)
  assert.ok([...nodes].some(n => n.eye && n.camera && n.at.y > 1.5))
  tap('slot1')
  assert.equal(panel.selectedSlot, 1)
  assert.equal(panel.heldItem, 'pistol')
  tap('slot3')
  tick(16)
  assert.equal(panel.selectedSlot, 3)
  assert.equal(panel.heldItem, 'knife')
  tap('slot2')
  tick(16)
  assert.equal(panel.selectedSlot, 2)
  assert.equal(panel.heldItem, 'pistol')
  tap('fire')
  assert.equal(panel.ammo, 11)
  tap('reload')
  tick(60)
  assert.equal(panel.ammo, 12)
  for (const name of ['aim', 'alternate']) {
    panel[name].held = true
    tick(5)
    assert.ok(panel.aiming)
    panel[name].held = false
    tick(2)
    assert.equal(panel.aiming, false)
  }
  assert.deepEqual(starts.aim, ['Mouse2', 'AltLeft', 'AltRight', 'PadLT'])
  assert.equal(starts.alternate, 'KeyZ')
  tap('pause')
  assert.equal(panel.mode, 'paused')
  tap('pause')
  for (let i = 0; i < 660 && !panel.grabbed && panel.mode === 'playing'; i++) tick()
  assert.ok(panel.grabbed || panel.health < 100)
  if (panel.grabbed) {
    tap('jump')
    assert.equal(panel.grabbed, false)
    assert.ok([...nodes].some(n => n.handpush))
  }
  assert.ok(sounds.size > 4)
})

function inserts(device) {
  const shown = []
  for (const node of device.nodes) {
    for (const key of Object.keys(node)) {
      if (key.startsWith('handinsert') && node[key]) shown.push({ node, key })
    }
  }
  return shown
}

// Spawn places a model's foot at its anchor. Project its center into the
// device viewport and measure the anchor relative to the moving parent.
// World-space motion alone would let two indistinguishable props pass.
function projected(device, model, insert) {
  const orientation = ({ rotation: r }) => new Quaternion().setFromEuler(new Euler(-r.x, r.y - Math.PI, -r.z, 'YXZ'))
  const origin = node => new Vector3(node.at.x, node.at.y, node.at.z)
  const center = new Vector3(0, insert.size[1] / 2, 0).applyQuaternion(orientation(insert)).add(origin(insert))
  const eye = [...device.nodes].find(t => t.eye)
  const h = -center.z * Math.tan(eye.camera * .5)
  const anchor = origin(insert).sub(origin(model)).applyQuaternion(orientation(model).invert()).divideScalar(model.size[2])
  const screen = new Vector3(center.x / h, center.y / h, 0)
  assert.ok([...anchor, ...screen].every(Number.isFinite))
  return { anchor, screen, visible: h > 0 && Math.abs(screen.x) < 16 / 9 && Math.abs(screen.y) < 1 }
}

test('each device sees two distinct props exchange, settle and clear on interruption', async () => {
  const { tick, join, matchState, encounter } = await room({ fixture: true })
  const local = join('One')
  local.tap('start')
  const remote = join('Two')
  remote.person.player.reduceMotion = true
  remote.tap('start')
  const match = encounter()
  const seat = () => readSeat(matchState.seats, 0, {})
  const pawn = match.players.get(seat().id)
  const start = { ...pawn.feet }
  const [peer] = inserts(remote)
  assert.ok(peer)
  function step(frames = 1, skipFrame) {
    for (let i = 0; i < frames; i++) {
      for (const e of match.enemies) {
        e.action = 'hit'
        e.until = match.time + 60
      }
      tick(1, skipFrame)
      const other = inserts(remote)
      assert.equal(other.length, 1)
      assert.equal(other[0].node, peer.node)
      assert.equal(other[0].key, peer.key)
    }
  }
  function pickup(type) {
    const p = match.supplies.find(p => p.type === type && p.readyAt <= match.time)
    Object.assign(pawn.feet, { x: p.x, y: p.floorY, z: p.z })
    step(2)
    local.tap('collect')
    Object.assign(pawn.feet, start)
  }
  for (const id of ['pistol', 'carbine', 'ak', 'scatter', 'deagle']) {
    if (id !== 'pistol') pickup(id)
    step(21)
    assert.equal(local.panel.heldItem, id)
    const model = [...local.nodes].find(t => t['hand' + id])
    const [old] = inserts(local)
    const key = 'handinsert' + id
    assert.equal(old.key, key)
    const rest = projected(local, model, old.node).anchor
    local.tap('fire')
    local.tap('reload')
    const ammo = local.panel.ammo
    assert.ok(local.panel.reloading)
    let incoming, gap = false, distinct = false, detached = false
    for (let frame = 0; frame < 80 && local.panel.reloading; frame++) {
      const active = inserts(local)
      assert.equal(local.panel.ammo, ammo)
      assert.ok(active.length <= 2)
      const pair = []
      for (const item of active) {
        const point = projected(local, model, item.node)
        pair.push(point)
        if (item.key === key) {
          assert.equal(item.node, old.node)
          if (point.visible && point.anchor.distanceTo(rest) > .035) detached = true
        } else {
          assert.equal(item.key, key + 'alt')
          assert.notEqual(item.node, old.node)
          if (incoming) assert.equal(item.node, incoming)
          incoming = item.node
        }
      }
      if (pair.length === 2 && pair.every(p => p.anchor.distanceTo(rest) > .035)) {
        gap = true
        if (pair.every(p => p.visible) && pair[0].screen.distanceTo(pair[1].screen) > .07) distinct = true
      }
      step()
    }
    assert.ok(detached && gap && distinct, id + ' must show an open gap and two separately visible props')
    assert.equal(local.panel.reloading, false)
    assert.equal(local.panel.ammo, ammo + 1)
    assert.equal(seat().insertMask, insertBits[id])
    assert.equal(readSeat(matchState.seats, 1, {}).insertMask, 0)
    const settled = inserts(local)
    assert.equal(settled.length, 1)
    assert.equal(settled[0].node, incoming)
    assert.equal(settled[0].key, key + 'alt')
    assert.ok(projected(local, model, incoming).anchor.distanceTo(rest) < .002)
    // Start the reverse exchange and cancel it while both are visible.
    local.tap('fire')
    local.tap('reload')
    if (id === 'pistol') pickup('ammo')
    for (let i = 0; i < 40 && inserts(local).length < 2; i++) step()
    assert.equal(inserts(local).length, 2)
    local.tap('pause')
    assert.equal(inserts(local).length, 0)
    assert.equal(local.panel.reloading, false)
    local.tap('pause')
    step(5)
    assert.equal(local.panel.ammo, ammo)
    assert.deepEqual(inserts(local).map(t => t.key), [key + 'alt'])
    assert.equal(seat().insertMask, insertBits[id])
    assert.equal(remote.panel.mode, 'playing')

    // Miss just the completion snapshot. The next input consumes the gain
    // before this device draws, so the count alone can't identify success.
    local.tap('reload')
    if (id === 'pistol') pickup('ammo')
    const reserve = seat().reserve
    local.panel.fire.held = true
    let dropped = false
    for (let i = 0; i < 80 && local.panel.reloading; i++) {
      step(1, person => {
        if (person !== local.person || dropped || seat().reloading) return false
        dropped = true
        return true
      })
    }
    local.panel.fire.held = false
    assert.ok(dropped && !local.panel.reloading)
    assert.equal(local.panel.ammo, ammo)
    assert.equal(seat().reserve, reserve - 1)
    assert.equal(seat().insertMask, 0)
    assert.deepEqual(inserts(local).map(t => t.key), [key])
  }
})

test('staged clients share enemies, can move separately, and leave and rejoin a running room', async () => {
  const { tick, join, matchState } = await room()
  const a = join('One')
  a.tap('start')
  const b = join('Two')
  const peers = view => [...view.nodes].filter(n => n.teammate)
  const walkers = view => [...view.nodes].filter(n => n.walker).map(n => [n.at.x, n.at.z])
  assert.equal(a.panel.teamSize, 1)
  assert.equal(b.panel.mode, 'menu')
  assert.equal(peers(a).length, 0)
  b.tap('start')
  tick(20)
  assert.equal(a.panel.teamActive, 2)
  assert.equal(b.panel.teamSize, 2)
  assert.equal(a.panel.remaining, b.panel.remaining)
  assert.equal(peers(a).length, 1)
  assert.equal(peers(b).length, 1)
  assert.equal(peers(a)[0].teammate.seat, 1)
  assert.equal(peers(b)[0].teammate.seat, 0)
  const w1 = walkers(a), w2 = walkers(b)
  assert.ok(w1.length >= 3)
  assert.equal(w1.length, w2.length)
  for (let i = 0; i < w1.length; i++) assert.ok(Math.abs(w1[i][0] - w2[i][0]) < .01)
  const first = a.person.at.x, second = b.person.at.x
  b.panel.move.right = 1
  tick(12)
  b.panel.move.right = 0
  tick(5)
  assert.equal(first, a.person.at.x)
  assert.ok(Math.abs(second - b.person.at.x) > .25)
  assert.ok(Math.abs(peers(a)[0].at.x - b.person.at.x) < .12)
  b.tap('fire')
  assert.equal(b.panel.ammo, 11)
  assert.equal(a.panel.ammo, 12)
  // Altering a display mirror cannot affect either player's authoritative state.
  a.panel.ammo = 255
  a.panel.health = 0
  a.panel.score = 9999
  tick()
  assert.equal(a.panel.ammo, 12)
  assert.equal(a.panel.health, 100)
  assert.equal(a.panel.score, b.panel.score)
  const round = matchState.round
  a.tap('pause')
  assert.equal(b.panel.mode, 'playing')
  assert.equal(a.panel.mode, 'paused')
  b.leave()
  assert.equal(a.panel.teamSize, 1)
  assert.equal(peers(a).length, 0)
  const c = join('Two', b.person)
  assert.equal(c.panel.mode, 'menu')
  c.tap('start')
  assert.equal(a.panel.teamActive, 2)
  assert.equal(matchState.round, round)
  assert.equal(peers(c).length, 1)
  assert.ok(matchState.seats.every(Number.isFinite))
  assert.ok(matchState.infected.every(Number.isFinite))
})

test('one previous-item edge switches only its owner and cannot survive a menu, pause or rejoin', async () => {
  const { tick, join, matchState } = await room()
  const a=join('One')
  a.tap('start')
  a.tap('slot3')
  tick(10)
  const b=join('Two')
  b.tap('quick')
  b.tap('start')
  tick(10)
  const seat=i=>readSeat(matchState.seats,i,{})
  assert.equal(seat(0).weapon,'knife')
  assert.equal(seat(1).weapon,'pistol')
  a.panel.quick.held=true
  a.tap('quick')
  const first=seat(0).weaponAt
  assert.equal(seat(0).weapon,'pistol')
  tick(16)
  assert.equal(seat(0).weaponAt,first)
  a.panel.quick.held=false
  tick()
  a.tap('quick')
  assert.equal(seat(0).weapon,'knife')
  tick(10)
  assert.ok([...a.nodes].some(t=>t.handknife))
  assert.ok([...b.nodes].some(t=>t.handpistol))
  a.tap('pause')
  a.tap('quick')
  a.tap('pause')
  tick(10)
  assert.equal(seat(0).weapon,'knife')
  a.leave()
  const c=join('One',a.person)
  assert.equal(c.panel.mode,'menu')
  c.tap('start')
  c.tap('quick')
  tick(12)
  assert.equal(c.panel.heldItem,'pistol')
  assert.equal(b.panel.heldItem,'pistol')
  assert.equal(c.panel.ammo,12)
})

test('a dropped item replaces the same visible case for existing and late-joining players', async () => {
  const { tick, join, matchState } = await room()
  const a = join('One')
  a.tap('start')
  const seat = i => readSeat(matchState.seats, i, {})
  const sword = [...a.nodes].find(n => n.handcase?.kind === 'sword')
  const index = matchState.stockType.indexOf(stockTypes.indexOf('sword'))
  assert.ok(sword && index >= 0)
  a.panel.look.turn = Math.atan2(a.person.at.x - sword.at.x, a.person.at.z - sword.at.z)
  a.panel.move.forward = 1
  a.panel.sprint.held = true
  for (let i = 0; i < 45 && seat(0).promptType !== 'sword'; i++) tick()
  a.panel.move.forward = 0
  a.panel.sprint.held = false
  tick(2)
  assert.equal(seat(0).promptType, 'sword')
  a.tap('collect')
  assert.equal(seat(0).pickupType, 'sword')
  assert.equal(a.panel.selectedSlot, 3)
  assert.equal(a.panel.heldItem, 'sword')
  assert.equal(stockTypes[matchState.stockType[index]], 'knife')
  assert.ok(matchState.stock[index] > seat(0).time)
  assert.ok(!a.nodes.has(sword))
  const b = join('Two')
  b.tap('start')
  tick(18)
  const verifyCase = (d, kind) => {
    const here = [...d.nodes].filter(n => n.at?.x === sword.at.x && n.at?.z === sword.at.z)
    assert.deepEqual(here.filter(n => n.handcase).map(n => n.handcase.kind), [kind])
    assert.equal(here.filter(n => n['hand' + kind + 'World']).length, 1)
  }
  assert.deepEqual(seat(1).slots, [null, 'pistol', 'knife'])
  for (const d of [a, b]) verifyCase(d, 'knife')
  a.tap('collect')
  tick(18)
  assert.equal(a.panel.heldItem, 'knife')
  assert.equal(b.panel.heldItem, 'pistol')
  for (const d of [a, b]) verifyCase(d, 'sword')
})

test('a rooftop pin is local to its seat, needs a fresh Space and clears on disconnect', async () => {
  const { tick, join, matchState, encounter } = await room({ fixture: true })
  const a = join('One')
  a.tap('start')
  const b = join('Two')
  b.tap('start')
  const match = encounter()
  const seat = i => readSeat(matchState.seats, i, {})
  const owner = match.players.get(seat(0).id)
  const eye = [...a.nodes].find(n => n.eye)
  const partner = match.players.get(seat(1).id)
  // Keep ordinary walkers off the test lane. All handling after placement,
  // including when and where the leaper attacks, is actual room simulation.
  let active
  const advance = () => {
    for (const e of match.enemies) {
      if (e !== active) {
        e.action = 'hit'
        e.until = match.time + 30
      }
    }
    tick()
    if (!active) return
    const actor = readEnemy(matchState.infected, match.enemies.indexOf(active))
    assert.equal(actor.id, active.id)
    assert.equal(actor.role, 'leaper')
    assert.equal(actor.action, active.action)
    assert.ok(matchState.infected.every(Number.isFinite))
    for (const view of [a, b]) {
      for (const t of view.nodes) {
        if (!t.eye && !t.teammate && !t.injury && !t.handpush) continue
        assert.ok([t.at.x, t.at.y, t.at.z, t.rotation.y].every(Number.isFinite))
      }
    }
  }
  Object.assign(partner.feet, { x: -10, z: 13 })
  advance()
  function releaseLeaper() {
    assert.ok(owner.pick('leaper', 0))
    active = match.enemies.find(e => e.leap)
    assert.equal(active.role, 'leaper')
    return active
  }
  const enemy = releaseLeaper()
  const phases = new Set()
  a.panel.jump.held = true
  a.tap('jump')
  for (let n = 0; n < 360 && !a.panel.pinned; n++) {
    phases.add(enemy.action)
    advance()
  }
  for (const phase of ['climb', 'watch', 'pounce']) assert.ok(phases.has(phase), phase)
  assert.equal(enemy.action, 'pin')
  for (let n = 0; n < 18; n++) advance()
  assert.ok(a.panel.grabbed && a.panel.pinned && seat(0).pinned)
  assert.equal(inserts(a).length, 0)
  assert.equal(inserts(b).length, 1)
  assert.equal(seat(0).lowGrab, false)
  assert.equal(seat(0).health, 100)
  assert.ok(!b.panel.grabbed && !b.panel.pinned && !seat(1).pinned)
  assert.ok([...b.nodes].some(t => t.text === 'P1 !'))
  assert.equal(eye.rotation.y, seat(0).yaw)
  assert.ok(Math.abs(eye.at.y - a.person.at.y - .60) < .04)
  assert.ok(eye.rotation.x > .12 && eye.rotation.x < .9)
  const pinTime = seat(0).time
  a.panel.jump.held = false
  advance()
  a.tap('jump')
  advance()
  assert.equal(a.panel.pinned, false)
  assert.equal(a.panel.grabbed, false)
  assert.equal(enemy.action, 'shove')
  assert.ok(seat(0).shoveAt >= pinTime)
  assert.ok([...a.nodes].some(n => n.handpush))
  assert.equal(inserts(a).length, 0)
  assert.ok(![...b.nodes].some(n => n.handpush))
  assert.ok(![...b.nodes].some(t => t.text === 'P1 !'))
  // The first look after a shove remains effective without snapping the
  // camera straight from its forced angle to the last manual one.
  a.panel.look.tilt += .01
  const requested = a.panel.look.tilt
  for (let i = 0; i < 25; i++) {
    const prior = eye.rotation.x
    advance()
    assert.ok(Math.abs(prior - eye.rotation.x) < .16)
  }
  assert.ok(Math.abs(eye.rotation.x - requested) < .013)
  assert.equal(inserts(a).length, 1)
  assert.ok(Math.abs(eye.at.y - a.person.at.y - 1.57) < .04)

  // A different leaper can target the same survivor once grace expires.
  const second = releaseLeaper()
  assert.notEqual(second.id, enemy.id)
  for (let n = 0; n < 360 && !a.panel.pinned; n++) advance()
  assert.ok(a.panel.pinned)
  const original = seat(0).id
  a.leave()
  assert.equal(owner.holder, null)
  assert.notEqual(second.action, 'pin')
  assert.equal(b.panel.teamSize, 1)
  assert.ok(![...b.nodes].some(t => t.teammate))
  const replacement = join('One', a.person)
  assert.equal(replacement.panel.mode, 'menu')
  assert.equal(replacement.panel.pinned, false)
  replacement.tap('start')
  assert.notEqual(seat(0).id, original)
  assert.equal(replacement.panel.teamActive, 2)
  assert.ok(!replacement.panel.pinned && !replacement.panel.grabbed)
  const x = replacement.person.at.x
  replacement.panel.move.right = 1
  tick(9)
  assert.ok(Math.abs(replacement.person.at.x - x) > .1)
})

test('an invalid actor channel cannot stop later actors, world clocks or fresh joins', async () => {
  let fault = false
  class Scratch extends Float32Array {
    constructor(n) {
      super(n)
      if (n === 1080) return new Proxy(this, {
        get(target, key) {
          return fault && key === '20' ? NaN : target[key]
        }
      })
    }
  }
  const { tick, join, matchState: m } = await room({ scratch: Scratch })
  const a = join('One')
  a.tap('start')
  tick(2)
  const frame = m.frame, prior = m.infected[20], third = m.infected[2 * 36 + 3]
  assert.equal(m.stock[15], 0)
  fault = true
  tick(5)
  assert.equal(m.stock[15], 21)
  assert.equal(m.infected[20], prior)
  assert.ok(m.frame > frame)
  assert.notEqual(m.infected[2 * 36 + 3], third)
  assert.ok(m.infected.every(Number.isFinite))
  fault = false
  const b = join('Two')
  b.tap('start')
  assert.equal(b.panel.teamActive, 2)
  assert.equal(a.panel.teamActive, 2)
  assert.equal(m.stock[15], 21)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { attackProfile } from '../shared/combat.js'
import { equipment, swapDuration } from '../shared/campaign.js'
import { waveAt, maxEnemies } from '../shared/director.js'
import { createMatch } from './run.js'

const town = JSON.parse(readFileSync(new URL('./arena/layout.json', import.meta.url)))
const courtyard = {
  ...town, spawn: [0, 0, 0], walls: [], obstacles: [], floors: [],
  pickups: [{ x: 0, z: 0, floorY: 0, type: 'scatter' }]
}
const start = { pressed: { start: true } }
const pause = { pressed: { pause: true } }
const fire = { pressed: { fire: true } }
const space = { pressed: { jump: true } }
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

function room(n = 2, layout = courtyard) {
  const match = createMatch(layout, () => .47)
  const ids = Array.from({ length: n }, (_, i) => 10 + i)
  function step(commands = [], dt = .05) {
    match.step(dt, new Map(ids.map((id, i) => [id, { seat: i, ...commands[i] }])))
  }
  step(ids.map(() => start))
  return { match, step, ids, games: [...match.players.values()] }
}

// Pull one real spawned actor into reach and keep the others well away so
// that the windup and contact tests are independent of navigation choices.
function approach(match, game, index = 0, low = false) {
  const e = match.enemies[index]
  Object.assign(e, {
    x: game.feet.x, z: game.feet.z - 1.02, yaw: 0, targetId: game.id, scale: 1,
    action: 'walk', attackAt: 0, crawling: low, severed: low ? 4 : 0
  })
  return e
}
function aim(g, e) {
  return {
    ...fire, yaw: Math.atan2(g.feet.x - e.x, g.feet.z - e.z),
    pitch: Math.atan2(e.y + 1.6 * e.scale - g.camera.position.y, distance(g.feet, e))
  }
}
function isolate(match, e) {
  for (const other of match.enemies) {
    if (other === e) continue
    Object.assign(other, { x: -15, z: -16, action: 'hit', until: match.time + 2 })
  }
}

test('four simultaneous joins, unique controls, personal inventory and one shared pickup', () => {
  const { match: m, step, games: [a, b, c, d] } = room(5)
  assert.equal(m.round, 1)
  assert.equal(m.players.size, 4)
  assert.equal(m.enemies.length, 6)
  assert.equal(a.state.teamActive, 4)
  assert.equal(a.state.teamSize, 4)
  assert.equal(a.state.teamWave, 1)
  assert.ok(a.state.spawnsPerSecond > waveAt(m.time).spawnsPerSecond)
  assert.equal(new Set([...m.players.values()].map(g => g.state.inventory)).size, 4)
  for (const g of m.players.values()) {
    for (const h of m.players.values()) if (g !== h) assert.ok(distance(g.feet, h.feet) >= 1.25)
    assert.ok(m.enemies.every(e => distance(g.feet, e) >= 6.3))
  }
  step([space, { yaw: 1.1, held: { crouch: true } }, { pressed: { light: true } }, fire])
  assert.ok(!a.state.grounded && b.state.grounded)
  assert.ok(b.state.crouching && !c.state.crouching)
  assert.equal(b.camera.rotation.y, 1.1)
  assert.ok(!c.state.flashlight && d.state.flashlight)
  assert.equal(d.state.ammo, 11)
  assert.equal(a.state.ammo, 12)
  Object.assign(b.feet, a.feet)
  const pickup = { pressed: { collect: true } }
  step([pickup, pickup])
  assert.equal(a.state.pickupAt, m.time)
  assert.equal(b.state.pickupAt, -100)
  assert.equal(m.supplies[0].readyAt, m.time + 42)
  assert.ok(a.state.inventory.scatter)
  assert.equal(b.state.inventory.scatter, null)
})

test('drop-in during wave two, private pause in co-op, solo pause with an onlooker', () => {
  const { match: m, step, games: [a], ids } = room(1, town)
  ids.push(42)
  step()
  const b = m.players.get(42)
  const t = m.time
  step([pause, fire])
  assert.equal(m.time, t)
  assert.equal(b.state.mode, 'menu')
  assert.equal(b.state.teamSize, 1)
  step([pause])
  for (let i = 0; i < 460; i++) {
    m.enemies.length = 0
    step([], .1)
  }
  assert.equal(b.state.teamWave, 2)
  assert.equal(b.state.health, 100)
  assert.equal(b.state.ammo, 12)
  const before = m.time
  step([pause, start])
  assert.equal(m.round, 1)
  assert.equal(a.state.mode, 'paused')
  assert.equal(b.state.mode, 'playing')
  assert.equal(b.state.score, 250)
  assert.equal(a.state.score, 250)
  assert.ok(m.time > before)
  assert.ok(distance(a.feet, b.feet) >= 1.25)
  step([fire, fire])
  assert.equal(a.state.ammo, 12)
  assert.equal(b.state.ammo, 11)
  ids.pop()
  step()
  const stopped = m.time
  step()
  assert.equal(m.time, stopped)
  assert.equal(m.players.has(42), false)
})

test('no friendly damage, one attribution for simultaneous hits and one bounded death', () => {
  const { match: m, step, games: [a, b] } = room()
  const victim = approach(m, a)
  victim.z = -4
  Object.assign(b.feet, { x: 0, z: -2 })
  isolate(m, victim)
  step([aim(a, victim), aim(b, victim)])
  assert.equal(b.state.health, 100)
  assert.equal(a.state.kills, 1)
  assert.equal(b.state.kills, 0)
  assert.equal(a.state.score, 150)
  assert.equal(b.state.score, 150)
  assert.equal(b.state.teamKills, 1)
  assert.equal(a.state.killAt, m.time)
  assert.equal(victim.hitBy, a.id)
  assert.equal(victim.hitCount, 1)
  assert.equal(victim.hitPart, -1)
  assert.equal(victim.hitAt, m.time)
  assert.ok(Math.abs(victim.hitX) < .01 && victim.hitY > 1.45 && victim.hitZ > -4)
  const death = m.time
  for (let i = 0; i < 21; i++) step([], .1)
  assert.equal(victim.deathAt, death)
  assert.equal(victim.actionAt, death)
  assert.equal(victim.action, 'fall')
  assert.equal(victim.hitCount, 1)
  for (let i = 0; i < 3; i++) step([], .1)
  assert.ok(!m.enemies.includes(victim))
})

test('a partner can free a held player and the fatal reaction wins over release', () => {
  const { match: m, step, games: [a, b] } = room()
  const holder = approach(m, a)
  isolate(m, holder)
  for (let i = 0; i < 13; i++) step()
  assert.equal(a.state.grabbed, true)
  assert.equal(holder.targetId, a.id)
  assert.equal(b.state.grabbed, false)
  step([{}, space])
  assert.ok(a.state.grabbed && !b.state.grounded)
  // Leave enough time for the assisting player to land.
  for (let i = 0; i < 14; i++) step()
  step([{}, aim(b, holder)])
  assert.equal(holder.action, 'fall')
  assert.equal(a.state.grabbed, false)
  assert.equal(a.state.shoveAt, -100)
  assert.equal(b.state.kills, 1)
})

test('two concurrent targets, isolated shoves and a disconnected holder victim', () => {
  const { match: m, step, games: [a, b], ids } = room()
  b.feet.x = 6
  const low = approach(m, a, 0, true)
  const high = approach(m, b, 1)
  high.attempts = 1
  for (let i = 0; i < 13; i++) step()
  assert.ok(a.state.lowGrab && b.state.grabbed && !b.state.lowGrab)
  step([space, {}])
  assert.ok(a.state.grounded && !a.state.grabbed)
  assert.equal(low.action, 'shove')
  assert.equal(high.action, 'grab')
  ids.pop()
  step()
  assert.notEqual(high.action, 'grab')
  assert.equal(high.targetId, a.id)
  assert.equal(a.state.health, 100)
  ids.push(87)
  step([{}, start])
  const fresh = m.players.get(87)
  assert.notEqual(fresh, b)
  assert.equal(fresh.state.grabbed, false)
  assert.equal(fresh.state.health, 100)
  assert.ok(m.enemies.every(e => distance(fresh.feet, e) > 4))
})

test('committed swipes hurt once at contact, miss sidesteps, and cannot stack on a victim', () => {
  for (const dt of [.1, 1 / 60]) for (const dodge of [true, false]) {
    const { match: m, step, games: [a] } = room(1)
    const e = approach(m, a, 1)
    const extra = approach(m, a, 2)
    extra.x = -.23
    step([], dt)
    assert.equal(e.style, 'swipeL')
    assert.equal(e.action, 'lunge')
    assert.notEqual(extra.action, 'lunge')
    const release = e.impact
    while (m.time < release) {
      assert.equal(a.state.health, 100)
      step(dodge ? [{ axes: { moveX: 1 } }] : [], dt)
    }
    assert.equal(a.state.grabbed, false)
    assert.equal(a.state.health, dodge ? 100 : 100 - attackProfile(e.style).damage)
    if (dodge) continue
    const first = a.state.hurtAt
    while (m.time - first < .8) step([], dt)
    assert.equal(a.state.hurtAt, first)
  }
})

test('regeneration observes the last injury and stops while held', () => {
  const { match: m, step, games: [a] } = room(1)
  approach(m, a, 1)
  while (a.state.health === 100 && m.time < 2) step()
  assert.equal(a.state.health, 86)
  const injury = a.state.hurtAt
  while (m.time - injury < 6) {
    isolate(m)
    step()
    if (m.time - injury < 5) assert.equal(a.state.health, 86)
  }
  assert.ok(Math.abs(a.state.health - (86 + 6 * (m.time - injury - 5))) < .00001)
  const e = approach(m, a)
  for (let i = 0; i < 14; i++) step()
  assert.equal(e.action, 'grab')
  const before = a.state.health
  for (let i = 0; i < 8; i++) step()
  assert.equal(a.state.health, before)
})

test('death waits ten seconds for redeploy, wipes stop the clock and reset only once', () => {
  const { match: m, step, games: [a, b] } = room()
  a.state.health = 3
  a.state.kills = 5
  const e = approach(m, a, 1)
  isolate(m, e)
  for (let i = 0; i < 13; i++) step()
  assert.ok(a.state.mode === 'dead' && a.state.respawnIn > 9.8)
  assert.equal(b.state.teamActive, 1)
  const death = a.state.deathAt
  step([start])
  assert.equal(a.state.mode, 'dead')
  for (let i = 0; i < 105 && a.state.mode === 'dead'; i++) {
    isolate(m)
    step([], .1)
  }
  assert.ok(a.state.respawnAt - death >= 10 && a.state.respawnAt - death < 10.11)
  assert.equal(a.state.mode, 'playing')
  assert.equal(a.state.health, 100)
  assert.equal(a.state.kills, 5)
  assert.equal(a.state.hurtAt, -100)
  assert.ok(m.enemies.every(e => distance(e, a.feet) > 4))
  for (let i = 0; i < 30; i++) { isolate(m); step([], .1) }
  a.state.health = b.state.health = 1
  b.feet.x = 8
  approach(m, a, 2)
  approach(m, b, 3)
  for (let i = 0; i < 12; i++) step([], .1)
  assert.equal(a.state.mode, 'dead')
  assert.equal(b.state.mode, 'dead')
  assert.equal(a.state.respawnIn, 0)
  assert.equal(a.state.teamWave, 0)
  const end = m.time, lastId = Math.max(...m.enemies.map(e => e.id))
  const fallTime = a.state.deathElapsed
  step()
  assert.equal(m.time, end)
  assert.ok(a.state.deathElapsed > fallTime)
  step([start])
  assert.equal(m.round, 2)
  assert.equal(a.state.mode, 'playing')
  assert.equal(b.state.mode, 'menu')
  assert.equal(a.state.kills, 0)
  assert.equal(a.state.teamSize, 1)
  assert.ok(m.enemies.every(e => e.id > lastId))
})

test('four moving players retain a bounded shared arena through a real wave transition', () => {
  const { match: m, step, games } = room(4, town)
  const styles = new Set()
  let peak = 0
  for (let i = 0; i < 480; i++) {
    // Exercise pursuit, turns and gate changes without ending the soak early.
    for (const g of games) g.state.health = 100
    step(games.map((g, j) => ({
      yaw: .71 * j + i * .022, axes: { moveX: .1, moveZ: 1 }, held: { sprint: true },
      pressed: { jump: g.state.grabbed }
    })), .1)
    peak = Math.max(peak, m.enemies.length)
    assert.equal(new Set(m.enemies.map(e => e.id)).size, m.enemies.length)
    assert.ok(m.enemies.length <= maxEnemies)
    for (const e of m.enemies) {
      assert.ok(m.players.has(e.targetId))
      assert.ok(Number.isFinite(e.x + e.y + e.z + e.yaw))
      if (e.action === 'lunge') styles.add(e.style)
    }
  }
  assert.ok(peak >= 15)
  assert.ok(styles.size >= 2)
  for (const { state } of games) {
    assert.equal(state.teamWave, 2)
    assert.equal(state.time, m.time)
    assert.equal(state.score, 250)
  }
})

test('all enemy channels stay finite during simultaneous combat and repeated drop-ins', () => {
  const { match: m, step, ids } = room(2, town)
  let peak = 0, hits = 0, deaths = 0
  for (let i = 0; i < 660; i++) {
    if (i % 160 === 5) ids.push(100 + i)
    if (i % 160 === 97) ids.pop()
    const commands = ids.map(id => {
      const g = m.players.get(id)
      if (!g || !g.alive) return start
      let nearest, range = Infinity
      for (const e of m.enemies) {
        const d = distance(g.feet, e)
        if (e.hp > 0 && d < range) { nearest = e; range = d }
      }
      const look = nearest && range < 9 ? aim(g, nearest) : {}
      return {
        ...look, axes: { moveX: Math.sin(i * .07 + id), moveZ: range < 3 ? -.65 : .3 },
        pressed: { ...look.pressed, jump: g.state.grabbed, reload: !g.state.ammo, collect: i % 10 === 0 }
      }
    })
    step(commands, .08)
    peak = Math.max(peak, m.enemies.length)
    for (const e of m.enemies) {
      if (e.hitAt === m.time) hits++
      if (e.deathAt === m.time) deaths++
      for (const [key, value] of Object.entries(e)) {
        if (typeof value === 'number') {
          assert.ok(Number.isFinite(Math.fround(value)), 'infected ' + e.id + ' invalid ' + key)
        }
      }
    }
  }
  assert.ok(peak > 5)
  assert.ok(hits > 0 && deaths > 0)
})

test('all five held actions follow the shared clock across room tick rates with no catch-up bursts', () => {
  for (const [id, {cadence, capacity}] of Object.entries(equipment)) {
    if (!capacity) continue
    for (const rate of [12,20,30,60,120,144]) {
      const dt = 1/rate
      const {step, games:[actor,peer]} = room(2, {
        ...courtyard, pickups:[{type:id,x:0,z:0,floorY:0}]
      })
      if (id !== 'pistol') step([{pressed:{collect:true}}],dt)
      for (let t=0; t<swapDuration+.05; t+=dt) step([],dt)
      assert.equal(actor.state.weapon,id)
      const stamps=[]
      for (let t=0; t<cadence*5.1+dt && stamps.length<6; t+=dt) {
        const prev=actor.state.ammo
        step([{held:{fire:true},pressed:{fire:!t}}],dt)
        if (prev!==actor.state.ammo) {
          assert.equal(prev-actor.state.ammo,1)
          stamps.push(actor.state.shotAt)
        }
      }
      assert.equal(stamps.length,6,id+' at '+rate)
      for (const [i,ts] of stamps.entries()) {
        const error = ts-stamps[0]-cadence*i
        assert.ok(error >= -1e-6 && error <= dt+1e-6,id+' '+rate+' error '+error)
      }
      assert.equal(peer.state.weapon,'pistol')
      assert.equal(peer.state.ammo,12)
      const left=actor.state.ammo
      for (let t=0;t<cadence+.12;t+=dt) step([],dt)
      assert.equal(actor.state.ammo,left)
    }
  }
})

test('quick switches preserve outstanding cooldown and cancel a reload only for a valid previous item', () => {
  const {step, games:[a,b]} = room()
  const quick={pressed:{quick:true}}, melee={pressed:{slot3:true}}
  const wait=n=>{for(let i=0;i<n;i++)step()}
  step([quick])
  assert.equal(a.state.weapon,'pistol')
  step([melee])
  wait(6)
  step([{pressed:{slot1:true}}])
  assert.equal(a.state.weapon,'knife')
  assert.equal(a.state.selectedSlot,1)
  step([quick])
  assert.equal(a.state.weapon,'pistol')
  wait(6)
  step([{pressed:{collect:true}}])
  assert.equal(a.state.weapon,'scatter')
  wait(6)
  step([fire])
  assert.equal(a.state.ammo,5)
  step([quick])
  assert.equal(a.state.weapon,'pistol')
  wait(5)
  step([fire])
  assert.equal(a.state.ammo,12)
  wait(5)
  step([fire])
  assert.equal(a.state.ammo,11)
  step([{pressed:{reload:true}}])
  step([melee])
  assert.ok(a.state.reloading)
  assert.equal(a.state.weapon,'pistol')
  step([quick])
  assert.equal(a.state.reloading,false)
  assert.equal(a.state.weapon,'scatter')
  assert.equal(a.state.ammo,5)
  assert.equal(a.state.insertMask,0)
  step([fire])
  assert.equal(a.state.ammo,5)
  wait(6)
  step([quick])
  wait(34)
  assert.equal(a.state.weapon,'pistol')
  assert.equal(a.state.ammo,11)
  assert.equal(a.state.reserve,48)
  assert.equal(a.state.insertMask,0)
  step([{pressed:{reload:true}}])
  wait(34)
  assert.equal(a.state.ammo,12)
  assert.equal(a.state.reserve,47)
  assert.equal(a.state.insertMask,1)
  step([quick])
  assert.equal(a.state.weapon,'scatter')
  assert.equal(a.state.ammo,5)
  assert.equal(b.state.weapon,'pistol')
  assert.equal(b.state.reserve,48)
  assert.equal(b.state.insertMask,0)
})

test('Q without a previous item leaves the original reload running', () => {
  const {step, games:[a]} = room(1)
  step([fire])
  step([{pressed:{reload:true}}])
  step([{pressed:{quick:true}}])
  assert.equal(a.state.reloading,true)
  assert.equal(a.state.insertMask,0)
  for (let i=0;i<34;i++) step()
  assert.equal(a.state.ammo,12)
  assert.equal(a.state.reserve,47)
  assert.equal(a.state.insertMask,1)
})

test('disconnected and paused clients cannot replay a buffered tap', () => {
  for (const interruption of ['pause','stale','none']) {
    const {step, games:[a]} = room()
    step([fire])
    step()
    step([fire])
    assert.equal(a.state.ammo,11)
    if (interruption==='pause') { step([pause]); step([pause]) }
    if (interruption==='stale') step([{stale:true}])
    for (let i=0; i<8; i++) step()
    assert.equal(a.state.ammo,interruption==='none'?10:11)
  }
})

test('the server owns slot selection, gear claims and timed swaps for both players', () => {
  const station = {
    ...courtyard,
    pickups: ['scatter', 'ak', 'deagle', 'sword'].map((type, i) => ({ type, x: 4 * i, z: 0, floorY: 0 }))
  }
  const { match: m, step, games: [a, b] } = room(2, station)
  const take = { pressed: { collect: true } }
  step([take])
  assert.deepEqual(a.state.slots, ['scatter', 'pistol', 'knife'])
  step([fire])
  assert.equal(a.state.ammo, 6)
  step([{ slots: ['ak', 'ak', 'sword'], ammo: 999, health: 12 }])
  assert.deepEqual(a.state.slots, ['scatter', 'pistol', 'knife'])
  assert.equal(a.state.health, 100)
  for (let i = 0; i < 9; i++) step()
  step([{ pressed: { slot2: true } }])
  assert.equal(a.state.weapon, 'pistol')
  for (let i = 0; i < 10; i++) step()
  step([fire])
  a.feet.x = 4
  step()
  assert.equal(a.state.promptType, 'ak')
  assert.equal(a.state.prompt, 'E · Interact')
  step([take])
  assert.equal(a.state.weapon, 'ak')
  assert.equal(a.state.pickupType, 'ak')
  assert.deepEqual(a.state.slots, ['scatter', 'ak', 'knife'])
  assert.equal(m.supplies[1].type, 'pistol')
  assert.equal(m.supplies[1].dropped.ammo, 11)
  b.feet.x = 4
  const reserve = b.state.reserve
  for (let i = 0; i < 11; i++) step()
  step([{}, take])
  assert.equal(b.state.reserve, Math.min(b.state.capacity * 8, reserve + 11 + 48))
  assert.equal(b.state.pickupType, 'ammo')
  assert.ok(m.supplies[1].readyAt > m.time + 40)
  assert.ok(a.state.inventory.pistol === null)
  assert.equal(a.state.ammo, 20)
  step([{ pressed: { slot1: true } }])
  assert.equal(a.state.weapon, 'scatter')
  assert.equal(b.state.weapon, 'pistol')
})

test('the sword can sweep two actors, while a sledge contact hits one at a later frame', () => {
  for (const type of ['sword', 'sledge']) {
    const { match: m, step, games: [a] } = room(1, {
      ...courtyard, pickups: [{ type, x: 0, z: 0, floorY: 0 }]
    })
    step([{ pressed: { collect: true } }])
    for (let i = 0; i < 10; i++) step()
    assert.equal(a.state.weapon, type)
    assert.equal(a.state.selectedSlot, 3)
    for (let i = 0; i < 3; i++) {
      const e = m.enemies[i]
      Object.assign(e, { x: (i - 1) * .6, y: 0, z: -1.5, action: 'hit', until: m.time + 1 })
    }
    step([fire])
    assert.equal(a.state.swingAt, m.time)
    for (let i = 0; i < 4; i++) step()
    assert.equal(a.state.kills, 0)
    step()
    assert.equal(a.state.kills, type === 'sword' ? 2 : 0)
    for (let i = 0; i < 6; i++) step()
    assert.equal(a.state.kills, type === 'sword' ? 2 : 1)
    assert.ok(a.state.knifeHit)
    assert.equal(a.state.score, a.state.kills * 175)
  }
})

test('wave two runners signal their rush and an interruption cancels the charge', () => {
  const { match: m, step, games: [a] } = room(1)
  while (m.time < 45) {
    m.enemies.length = 0
    step([], .1)
    if (m.time < 45) assert.ok(!m.enemies.some(e => e.role === 'runner'))
  }
  const e = m.enemies.find(e => e.role === 'runner')
  assert.ok(e)
  Object.assign(e, { x: 0, z: -8, yaw: 0 })
  isolate(m, e)
  step()
  assert.equal(e.rushAt, m.time)
  const early = e.z
  for (let i = 0; i < 5; i++) step()
  const warning = e.z - early
  for (let i = 0; i < 8; i++) step()
  const burst = e.z
  for (let i = 0; i < 5; i++) step()
  assert.ok(e.z - burst > 2 * warning)
  step([{ ...fire, yaw: 0, pitch: Math.atan2(e.scale * 1.15 - 1.57, -e.z) }])
  assert.equal(e.action, 'hit')
  assert.equal(e.rushAt, -100)
  assert.ok(e.rushReady > m.time + 1)
  assert.equal(e.hitBy, a.id)
})

test('one wave-four boss threatens the squad, allows jumping and pays one shared bonus', () => {
  const { match: m, step, games: [a, b] } = room()
  while (m.time < 135) {
    m.enemies.length = 0
    step([], .1)
    if (m.time < 135) assert.ok(!m.enemies.some(e => e.role === 'boss'))
  }
  const bosses = m.enemies.filter(e => e.role === 'boss')
  assert.equal(bosses.length, 1)
  const e = bosses[0]
  assert.equal(e.maxHp, 525)
  Object.assign(e, { x: 0, z: -2, yaw: 0, targetId: a.id })
  Object.assign(b.feet, { x: 1.4, z: -.5 })
  isolate(m, e)
  step()
  assert.equal(e.style, 'shock')
  assert.equal(e.action, 'lunge')
  const impact = e.impact
  step([{ ...fire, pitch: 0, yaw: 0 }])
  assert.ok(e.hp < e.maxHp)
  assert.equal(e.action, 'lunge')
  assert.equal(e.impact, impact)
  while (m.time < impact - .3) step()
  step([{}, space])
  assert.equal(a.state.health, 100)
  while (m.time < impact) step()
  assert.ok(a.state.health < 100)
  assert.equal(b.state.health, 100)
  const hurt = a.state.hurtAt
  for (let i = 0; i < 8; i++) step()
  assert.equal(a.state.hurtAt, hurt)
  const before = a.state.score
  e.hp = 1
  step([aim(a, e), aim(b, e)])
  assert.equal(e.action, 'fall')
  assert.equal(a.state.score, before + 800)
  assert.equal(a.state.score, b.state.score)
  assert.equal(a.state.teamKills, 1)
  assert.equal(a.state.kills, 1)
})

import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { test } from 'node:test'
import { createRun } from './run.js'

const layout = JSON.parse(readFileSync(new URL('./arena/layout.json', import.meta.url)))
const source = readFileSync(new URL('./native/audio.js', import.meta.url), 'utf8')

// Node has no Spawn tool registry. Inject only the sound() function and use
// the actual adapter, arena layout, run logic, state transitions and clock.
const adapter = source.replace("import { sound } from 'lib/sound'",
  'let sound; export function install(fn) { sound = fn }')
  .replace('../../shared/trauma.js', new URL('../shared/trauma.js', import.meta.url).href)
const { install, audio, mix } = await import('data:text/javascript,' + encodeURIComponent(adapter))
const calls = []
install((path, where, options) => {
  assert.equal(options.group, 'sfx')
  assert.ok(options.gain >= 0 && options.gain < 1)
  assert.ok(options.rate > 0 && Number.isFinite(options.rate))
  if (where) {
    assert.equal(where[0], 1)
    assert.ok(where.every(Number.isFinite))
  }
  const voice = {
    name: path.split('/').at(-1).slice(0,-4), where, ...options,
    playing: true,
    stop(seconds) {
      assert.ok(seconds <= .05)
      this.playing = false
    }
  }
  calls.push(voice)
  return voice
})

const active = () => calls.filter(v => v.playing)
const played = name => calls.filter(v => v.name === name)
const latest = name => played(name).at(-1)

function start() {
  mix(null, 0)
  calls.length = 0
  const game = createRun(layout, () => .473, audio)
  function tick(args) {
    game.step(1/60, args)
    mix(game, 1/60)
  }
  tick()
  assert.equal(calls.length, 0)
  tick({ pressed: { start:true } })
  return { game, tick }
}

test('native sound assets use stageable, local MP3s', () => {
  const names = [...source.matchAll(/@asset:(spawn\/audio\/[a-z]+\.mp3)/g)]
  assert.ok(names.length > 0)
  for (const [,path] of names) assert.ok(statSync(new URL('../' + path, import.meta.url)).size > 0)
})

test('grabs, shove, pause, death and retry release the previous sounds', () => {
  const { game, tick } = start()
  assert.equal(played('ambience').length, 1)
  assert.equal(played('wave').length, 1)
  for (let i=0; i<1300 && !game.state.grabbed; i++) tick()
  assert.ok(latest('attack').where)
  assert.ok(latest('struggle').playing)
  tick({ pressed: { jump:true } })
  assert.ok(!latest('struggle').playing)
  assert.ok(latest('shove').playing)
  tick({ pressed: { pause:true } })
  assert.equal(active().length, 0)
  tick({ pressed: { pause:true } })
  assert.equal(active().filter(v => v.loop).length, 2)
  for (let i=0; i<1200 && game.state.health; i++) tick()
  assert.deepEqual(active().map(v => v.name), ['death'])
  mix(createRun(layout, () => .5, audio), 0)
  assert.equal(active().length, 0)
})

test('long runs keep one loop, bound the mix and skip storms missed on mute', () => {
  const { game, tick } = start()
  for (let i=0; i<60*61; i++) {
    game.enemies.length = 0
    tick({ axes: { moveZ:1 }, yaw:0, held: { sprint:true } })
    // The test double keeps every sound alive until explicitly stopped.
    assert.ok(active().length <= 35)
  }
  assert.equal(played('ambience').length, 1)
  assert.equal(played('thunder').length, 2)
  assert.ok(played('step').length + played('grit').length > 5)
  game.state.muted = true
  tick()
  assert.equal(active().length, 0)
  game.state.time = 360
  tick()
  game.state.muted = false
  tick()
  assert.equal(played('thunder').length, 2)
})

test('interruption stops a reload and simultaneous contacts share a cue', () => {
  const { game } = start()
  game.state.reloading = true
  game.state.reloadDuration = 2.1
  audio('reload')
  mix(game, .05)
  assert.ok(latest('reload').playing)
  game.state.reloading = false
  mix(game, .05)
  assert.ok(!latest('reload').playing)
  for (let i=0; i<22; i++) {
    audio('hit', { x:i, y:1, z:1 })
    audio('kill', { x:i, y:1, z:1 })
  }
  mix(game, .05)
  assert.equal(played('kill').length, 1)
  assert.equal(played('hit').length, 0)
})

function multiplayer() {
  mix(null,0)
  calls.length = 0
  const clocks = { shotAt:-100, swingAt:-100, shoveAt:-100, reloadAt:-100,
    pickupAt:-100, hurtAt:-100, growlAt:-100, hitAt:-100, killAt:-100 }
  const base = { ...clocks, x:0, y:0, z:0, grounded:true, mode:'playing',
    weapon:'pistol', speed:0, health:100, moving:false }
  const own = { ...base, seat:0, id:10, own:true }
  const ally = { ...base, seat:1, id:22, x:3, health:1, shotAt:25.9 }
  const state = { ...base, time:26, wave:2, roster:[own,ally] }
  const game = { state, feet:{x:0,y:0,z:0}, enemies:[] }
  const tick = (dt = 1/60) => { state.time += dt; mix(game,dt) }
  mix(game,0)
  return { state, ally, own, tick, game }
}

test('late joins, repeated snapshots and seat changes do not replay sound', () => {
  const { state, ally, own, tick } = multiplayer()
  assert.equal(played('pistol').length,0)
  assert.equal(played('thunder').length,0)
  ally.shotAt = own.shotAt = state.shotAt = state.time
  for (let i=0; i<10; i++) tick()
  assert.deepEqual(played('pistol').map(v=>v.where),[undefined,[1,3,1.32,0]])
  ally.moving = true
  ally.z = -.97
  tick()
  assert.deepEqual(latest('step').where,[1,3,0,-.97])
  ally.reloading = true
  ally.reloadAt = state.time
  tick()
  assert.ok(latest('reload').playing)
  ally.id = 28
  ally.reloadAt = ally.shotAt = state.time
  tick()
  assert.equal(played('reload').length,1)
  assert.equal(latest('reload').playing,false)
  assert.equal(played('pistol').length,2)
  state.mode = 'paused'
  tick()
  ally.shotAt = state.shotAt = state.time
  tick()
  assert.equal(active().length,0)
  state.mode = 'playing'
  tick()
  assert.equal(played('pistol').length,2)
})

test('only personal injuries change the heartbeat, with no tail after recovery or mute', () => {
  const { state, ally, tick } = multiplayer()
  ally.hurtAt = state.time
  ally.grabbed = true
  for (let i=0; i<70; i++) tick()
  for (const name of ['heartbeat','bite','struggle']) assert.equal(played(name).length,0)
  state.health = 88
  state.hurtAt = state.time
  for (let i=0; i<15; i++) tick()
  assert.equal(played('bite').length,1)
  const first = latest('heartbeat')
  assert.ok(first.playing && !first.where && !first.loop)
  state.health = 8
  for (let i=0; i<260; i++) {
    tick()
    assert.equal(active().filter(v=>v.name==='heartbeat').length,1)
  }
  assert.ok(latest('heartbeat').gain > first.gain)
  assert.ok(played('heartbeat').length>10)
  state.health = 100
  tick()
  assert.ok(!latest('heartbeat').playing)
  state.muted = true
  state.health = 24
  state.hurtAt = state.time
  tick()
  assert.equal(active().length,0)
  state.muted = false
  tick()
  assert.equal(played('bite').length,1)
  state.mode = 'dead'
  tick()
  assert.deepEqual(active().map(v=>v.name),['death'])
})

test('swipes pass the player before contact, a grab or interrupted attack makes no swish', () => {
  const { state, game, tick } = multiplayer()
  const attacker = {x:1,y:0,z:1, action:'lunge', hp:60, speed:0,
    actionAt:state.time, impact:state.time+.46, until:state.time+1, style:'swipeL'}
  game.enemies.push(attacker)
  for (let i=0;i<21;i++) tick()
  assert.equal(played('swipe').length,0)
  tick()
  assert.deepEqual(latest('swipe').where,[1,1,0,1])
  for (const style of ['grab','maul']) {
    Object.assign(attacker,{actionAt:state.time,impact:state.time+.59,until:state.time+1.3,style})
    for(let i=0;i<85;i++) {
      if (style==='maul' && i===15) attacker.action='hit'
      tick()
    }
  }
  assert.equal(played('swipe').length,1)
})

test('simultaneous contacts and growls use the matching world positions', () => {
  const {state, game, tick} = multiplayer()
  game.enemies.push({id:6,x:1,y:0,z:3,hp:12,hitBy:22,hitAt:state.time},
    {id:7,x:3,y:0,z:4,hp:40,hitBy:10,hitAt:state.time,hitX:3.2,hitY:.97,hitZ:3.8})
  state.hitAt = state.growlAt = state.time
  state.growlId = 6
  tick()
  assert.deepEqual(latest('hit').where,[1,3.2,.97,3.8])
  assert.deepEqual(latest('growl').where,[1,1,0,3])
})

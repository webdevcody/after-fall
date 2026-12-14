import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { test } from 'node:test'
import { createRun } from './run.js'
import { equipment } from '../shared/campaign.js'
import { reloadCues } from '../shared/reload-motion.js'

const layout = JSON.parse(readFileSync(new URL('./arena/layout.json', import.meta.url)))
const source = readFileSync(new URL('./native/audio.js', import.meta.url), 'utf8')

// Node has no Spawn tool registry. Inject only the sound() function and use
// the actual adapter, arena layout, run logic, state transitions and clock.
const adapter = source.replace("import { sound } from 'lib/sound'",
  'let sound; export function install(fn) { sound = fn }')
  .replace('../../shared/trauma.js', new URL('../shared/trauma.js', import.meta.url).href)
  .replace('../../shared/cues.js', new URL('../shared/cues.js', import.meta.url).href)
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

test('the solo event and replicated clock produce one Foley sequence and cancel it on pause', () => {
  const {game, tick} = start()
  tick({pressed:{fire:true}})
  tick({pressed:{reload:true}})
  assert.ok(game.state.reloading)
  for (let i=0; i<20; i++) tick()
  assert.equal(played('reload').length, 1)
  assert.equal(played('draw').length, 1)
  tick({pressed:{pause:true}})
  assert.ok(!latest('draw').playing)
  tick({pressed:{pause:true}})
  for (let i=0; i<115; i++) tick()
  assert.equal(played('latch').length + played('rack').length, 0)
})

test('repeated multiplayer snapshots time the local and nearby cues independently', () => {
  const peaks = {draw:.0225, latch:.1225, rack:.0475}
  for (const [weapon, beats] of Object.entries(reloadCues)) {
    const {state, ally, tick} = multiplayer()
    const duration = equipment[weapon].reload
    for (const seat of [state, ally]) {
      Object.assign(seat, {weapon, reloading:true, reloadAt:state.time, reloadDuration:duration})
    }
    const times = []
    for (let frame=0; frame/60 < duration; frame++) {
      const before = calls.length
      tick()
      tick(0)
      for (const cue of calls.slice(before)) {
        if (!cue.where && peaks[cue.name]) times.push((frame+1)/60 + peaks[cue.name]/cue.rate)
      }
      if (frame === 29) ally.reloading = false
    }
    assert.equal(times.length, 3)
    times.forEach((t,i) => assert.ok(Math.abs(t - duration*beats[i]) < 1/60, weapon))
    assert.deepEqual(played('draw').map(c => c.where), [undefined, [1,3,1.32,0]])
    assert.equal(latest('draw').playing, false)
    assert.equal(played('latch').length, 1)
    assert.equal(played('rack').length, 1)
  }
})

test('muting, changing items, death and a restarted run discard the unfinished sequence', () => {
  for (const change of [{muted:true}, {weapon:'knife'}, {mode:'dead'}, {time:0}]) {
    const {state, tick} = multiplayer()
    Object.assign(state, {reloading:true, reloadAt:state.time, reloadDuration:1.65})
    tick()
    assert.ok(latest('reload').playing)
    Object.assign(state, change)
    tick()
    assert.ok(!latest('reload').playing)
    Object.assign(state, {mode:'playing', muted:false, weapon:'pistol'})
    for (let i=0; i<120; i++) tick()
    assert.equal(played('draw').length + played('latch').length + played('rack').length, 0)
  }
})

test('late snapshots recover upcoming accents and a missed cancel cannot blend two sequences', () => {
  const {state, ally, tick} = multiplayer()
  for (const seat of [state, ally]) {
    Object.assign(seat, {reloading:true, reloadAt:state.time, reloadDuration:1.65})
  }
  tick(.6)
  assert.equal(played('reload').length + played('draw').length, 0)
  for (let i=0; i<25; i++) tick()
  assert.equal(played('latch').length, 2)
  state.reloadAt = state.time
  tick()
  assert.equal(played('reload').length, 1)
  assert.deepEqual(played('latch').map(v => v.playing), [false, true])
  for (let i=0; i<24; i++) tick()
  assert.deepEqual(played('rack').map(v => v.where), [[1,3,1.32,0]])
  assert.deepEqual(played('draw').map(v => v.where), [undefined])
})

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

test('a successful pickup plays one signature even when it auto-equips', () => {
  const {state,tick} = multiplayer()
  state.pickupAt = state.weaponAt = -100
  tick()
  for (const [type,name] of [['sword','gear'],['ammo','ammo'],['health','aid'],['ak','gear'],['deagle','gear']]) {
    state.pickupType = type
    state.pickupAt = state.time
    if (name==='gear') {
      state.weapon = type
      state.weaponAt = state.time
    }
    const n = calls.length
    tick()
    tick()
    assert.deepEqual(calls.slice(n).map(v=>v.name),[name])
    assert.equal(latest(name).where,undefined)
  }
  assert.notEqual(played('gear')[0].rate,played('gear')[1].rate)
  state.weapon = 'knife'
  state.weaponAt = state.time
  tick()
  assert.equal(played('swap').length,1)
})

test('melee swishes, contact accents and ranged cues are independent', () => {
  const {state, ally, tick} = multiplayer()
  for (const weapon of ['sword','sledge']) {
    state.weapon = ally.weapon = weapon
    state.swingAt = ally.swingAt = state.time
    tick()
    assert.equal(played(weapon).length,2)
    assert.ok(!played(weapon)[0].where && played(weapon)[1].where)
    assert.equal(played(weapon+'hit').length,0)
    state.hitAt = state.time
    tick()
    tick()
    assert.equal(played(weapon+'hit').length,1)
  }
  for (const weapon of ['ak','deagle']) {
    state.weapon = ally.weapon = weapon
    state.shotAt = ally.shotAt = state.hitAt = state.time
    tick()
    tick()
    assert.equal(played(weapon).length,2)
    assert.ok(!played(weapon)[0].where && played(weapon)[1].where)
  }
})

test('threat cues fire once per event and only completed shocks land', () => {
  const {game,state,tick} = multiplayer()
  const runner = {id:18, role:'runner', x:4,y:0,z:1,hp:50,rushAt:state.time+.01}
  const boss = {id:19, role:'boss', x:2,y:0,z:-3,hp:420, action:'walk',speed:.75}
  game.enemies.push(runner,boss)
  tick()
  tick()
  assert.equal(played('arrival').length,1)
  assert.equal(played('rush').length,1)
  assert.deepEqual(latest('rush').where,[1,4,0,1])
  runner.rushAt = -100
  const windup = () => Object.assign(boss,{action:'lunge',style:'shock',
    actionAt:state.time+.01, impact:state.time+.93, until:state.time+2.01})
  windup()
  tick()
  assert.ok(!latest('rush').playing)
  assert.ok(latest('windup').playing)
  boss.action = 'hit'
  tick()
  assert.ok(!latest('windup').playing)
  for(let i=0;i<60;i++) tick()
  assert.equal(played('shock').length,0)
  windup()
  for(let i=0;i<60;i++) tick()
  assert.equal(played('windup').length,2)
  assert.equal(played('shock').length,1)
  assert.equal(played('swipe').length,0)
  mix(null,0)
  mix(game,0)
  assert.equal(played('arrival').length,1)
  assert.equal(played('shock').length,1)
})

test('actual arena collection distinguishes a new item from its later ammo refill', () => {
  const {game,tick} = start()
  const item=game.supplies.find(p=>p.type==='scatter')
  game.feet.x=item.x
  game.feet.z=item.z
  tick({pressed:{collect:true}})
  assert.equal(game.state.pickupType,'scatter')
  assert.equal(played('gear').length,1)
  assert.equal(played('swap').length,0)
  for(let i=0;i<32;i++) tick()
  item.readyAt=item.refillAt=0
  tick({pressed:{collect:true}})
  assert.equal(game.state.pickupType,'ammo')
  assert.equal(played('gear').length,1)
  assert.equal(played('ammo').length,1)
  assert.equal(played('pickup').length,0)
})

test('rooftop cues keep the nearest source, warn before a dive, and stop on interruption', () => {
  const { game, state, tick } = multiplayer()
  const climber = {id:5, role:'leaper', x:-4, y:.1, z:1, hp:80, action:'climb', actionAt:state.time+.01}
  const far = {...climber, id:6, x:9}
  game.enemies.push(far,climber)
  tick()
  assert.deepEqual(latest('scrabble').where,[1,-4,.1,1])
  far.actionAt = state.time+.01
  tick()
  assert.equal(played('scrabble').length,1)
  far.action = 'hit'
  tick()
  assert.ok(latest('scrabble').playing)
  const phase = (action, extra={}) => {
    Object.assign(climber,{action, actionAt:state.time+.01},extra)
    tick()
    tick()
  }
  tick(2.44)
  phase('watch',{x:-3,y:5})
  assert.deepEqual(latest('perch').where,[1,-3,5,1])
  tick(1.4)
  phase('pounce',{impact:0})
  assert.equal(played('pounce').length,0)
  phase('pounce',{impact:state.time+1.74})
  assert.equal(played('pounce').length,1)
  assert.deepEqual(latest('pounce').where,[1,-3,5,1])
  climber.impact = 0
  tick()
  assert.ok(!latest('pounce').playing)
  tick(1)
  phase('pounce',{impact:state.time+1.74})
  assert.equal(played('pounce').length,2)
  phase('hit')
  assert.ok(!latest('pounce').playing)
  tick(2)
  assert.equal(played('slam').length,0)
  phase('land',{x:.4,y:0})
  assert.equal(played('slam').length,1)
  assert.equal(latest('slam').rate,1)
  assert.deepEqual(latest('slam').where,[1,.4,0,1])
  mix(null,0)
  mix(game,0)
  assert.equal(played('slam').length,1)
})

test('a rooftop pin has one weightier contact, then releases on a shove without a replay', () => {
  const { game, state, tick } = multiplayer()
  const attacker = {id:7, role:'leaper', x:1, y:0, z:.2, hp:80, action:'pin', actionAt:state.time+.01}
  game.enemies.push(attacker)
  state.pinned = state.grabbed = true
  tick()
  tick()
  assert.equal(played('slam').length,1)
  assert.ok(latest('slam').rate < .9 && latest('struggle').playing)
  assert.equal(played('bite').length,0)
  state.pinned = state.grabbed = false
  state.shoveAt = state.time
  attacker.action = 'shove'
  tick()
  assert.ok(!latest('struggle').playing)
  assert.equal(played('shove').length,1)
  assert.ok(latest('shove').rate < .9)
  state.muted = true
  tick()
  assert.equal(active().length,0)
  Object.assign(attacker,{action:'pounce',actionAt:state.time+.01,impact:state.time+1.74})
  tick()
  state.muted = false
  tick()
  assert.equal(played('pounce').length,0)
})

test('the live director and match clock deliver one climb, warning and pin at street level', () => {
  const { game, tick } = start()
  for (let i=0; i<2000 && !game.state.pinned; i++) {
    // Clear the lane, leaving the actual roof choice, target and clock intact.
    for (let j=game.enemies.length-1; j>=0; j--) {
      if (game.enemies[j].role !== 'leaper') game.enemies.splice(j,1)
    }
    game.step(.1)
    mix(game,.1)
  }
  assert.equal(game.state.wave,5)
  assert.ok(game.state.pinned)
  assert.ok(latest('pounce').where[2] > latest('slam').where[2]+2)
  tick({pressed:{jump:true}})
  for (const name of ['scrabble','perch','pounce','slam','struggle','shove']) {
    assert.equal(played(name).length,1,name)
  }
  assert.ok(!latest('struggle').playing)
})

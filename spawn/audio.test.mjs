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

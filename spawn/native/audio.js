import { sound } from 'lib/sound'

// Keep all playback on Spawn's game bus. The engine places street sounds in
// space 1, including its own wall attenuation, while the recorder stays dry.
const clips = {
  ambience: '@asset:spawn/audio/ambience.mp3',
  breath: '@asset:spawn/audio/breath.mp3',
  struggle: '@asset:spawn/audio/struggle.mp3',
  step: '@asset:spawn/audio/step.mp3',
  grit: '@asset:spawn/audio/grit.mp3',
  land: '@asset:spawn/audio/land.mp3',
  pistol: '@asset:spawn/audio/pistol.mp3',
  scatter: '@asset:spawn/audio/scatter.mp3',
  carbine: '@asset:spawn/audio/carbine.mp3',
  knife: '@asset:spawn/audio/knife.mp3',
  reload: '@asset:spawn/audio/reload.mp3',
  kill: '@asset:spawn/audio/kill.mp3',
  hit: '@asset:spawn/audio/hit.mp3',
  bite: '@asset:spawn/audio/bite.mp3',
  shove: '@asset:spawn/audio/shove.mp3',
  growl: '@asset:spawn/audio/growl.mp3',
  attack: '@asset:spawn/audio/attack.mp3',
  wave: '@asset:spawn/audio/wave.mp3',
  pickup: '@asset:spawn/audio/pickup.mp3',
  death: '@asset:spawn/audio/death.mp3',
  thunder: '@asset:spawn/audio/thunder.mp3'
}

const levels = {
  pistol:.71, scatter:.79, carbine:.52, knife:.42, reload:.52,
  kill:.44, hit:.38, bite:.43, shove:.5, growl:.53, wave:.39, pickup:.41
}
const pending = new Map()
const voices = []
let current, mode, wind, lungs, struggle, reload
let stride = 0, effort = 0, grounded = true, lastTime = -1
let nextAttack = 0, nextFoot = 0

// Resolve events only once the simulation has finished this step, when we
// know the current run and whether several contacts came from the same hit.
export function audio(name, position) {
  if (levels[name] !== undefined) pending.set(name, position)
}

function play(name, gain, rate = 1, source, loop = false) {
  const where = source ? [1, source.x, source.y, source.z] : undefined
  const voice = sound(clips[name], where, { gain, rate, loop, group:'sfx' })
  if (!loop) {
    // Bound the number of references even while an asset is still loading.
    if (voices.length >= 32) voices.shift().stop(.012)
    voices.push(voice)
  }
  return voice
}

function stopAll() {
  for (const voice of voices) voice.stop(.022)
  voices.length = 0
  wind?.stop(.045)
  lungs?.stop(.025)
  struggle?.stop(.012)
  wind = lungs = struggle = reload = null
}

function contact(game) {
  const s = game.state
  let threat, nearest, closest = 8
  for (const actor of game.enemies) {
    if (actor.hp <= 0) continue
    if (actor.action === 'lunge' && actor.actionAt > lastTime) threat = actor
    if (actor.action !== 'walk') continue
    const distance = Math.hypot(actor.x-game.feet.x, actor.z-game.feet.z)
    if (distance < closest) {
      closest = distance
      nearest = actor
    }
  }
  if (threat && s.time >= nextAttack) {
    play('attack', .46, threat.mutant ? .72 : 1.09, threat)
    nextAttack = s.time + .34
  }
  if (nearest && s.time >= nextFoot) {
    play('grit', nearest.mutant ? .32 : .24, nearest.mutant ? .66 : .85, nearest)
    nextFoot = s.time + .82 / Math.max(nearest.speed,.8)
  }
}

function movement(game, dt) {
  const s = game.state
  const moving = s.running ? 1 : s.moving ? .24 : 0
  effort += (moving - effort) * (1 - Math.exp(-dt * (s.running ? 1.4 : .53)))
  const strain = Math.min(1, effort + Math.max(0, (55-s.health)/76))
  const volume = s.grabbed ? 0 : (.064 + .173*strain) * (s.aiming ? .44 : 1)
  if (!lungs) lungs = play('breath', volume, .94, undefined, true)
  lungs.rate = .94 + 1.1*strain
  lungs.gain = volume
  if (s.grabbed && !struggle) struggle = play('struggle', .5, 1, undefined, true)
  if (!s.grabbed && struggle) {
    struggle.stop(.012)
    struggle = null
  }
  if (s.grounded && !grounded) {
    play('land', .53)
    stride = 0
  }
  grounded = s.grounded
  if (!grounded || s.grabbed) return
  stride += s.speed * dt
  const length = s.running ? 1.22 : .9
  if (stride >= length) {
    const gritty = Math.abs(game.feet.x) > 7 || Math.abs(game.feet.z) > 18
    play(gritty ? 'grit' : 'step', s.running ? .49 : s.crouching ? .13 : .32, 1+.084*Math.sin(s.time*7.21))
    stride %= length
  }
}

export function mix(game, dt) {
  if (!game) {
    stopAll()
    pending.clear()
    current = null
    return
  }
  const s = game.state
  const next = s.muted ? 'muted' : s.mode
  if (game !== current || mode !== next) {
    stopAll()
    if (game !== current) {
      current = game
      stride = effort = nextAttack = nextFoot = 0
      lastTime = -1
      grounded = true
    }
    mode = next
    if (mode === 'dead') play('death', .53)
  }
  if (mode !== 'playing') {
    lastTime = s.time
    pending.clear()
    return
  }
  for (let i = voices.length-1; i >= 0; i--) {
    if (!voices[i].playing) voices.splice(i,1)
  }
  if (!wind) wind = play('ambience', .213, 1, undefined, true)
  const {x,z} = game.feet
  const sheltered = (x < -12.3 && x > -17.5 && z > 5 && z < 15)
    || (x > 15.84 && x < 20.68 && z > -17.2 && z < -9.48)
  const windGain = sheltered ? .077 : .205 + .012*Math.sin(s.time*.7)
  wind.gain += (windGain - wind.gain)*(1-Math.exp(-5*dt))
  if (Math.floor((s.time-15.2)/24.7) > Math.floor((lastTime-15.2)/24.7)) {
    // The clip includes 1.4 s of air before the first crack. Start it on
    // the sky flash so both clocks stay aligned through long runs.
    play('thunder', .248)
  }
  if (!s.reloading && reload) {
    reload.stop(.018)
    reload = null
  }
  for (const [name, source] of pending) {
    if (name === 'reload') {
      if (s.reloading) reload = play(name, levels[name], 1.65/s.reloadDuration)
    } else if (name !== 'hit' || !pending.has('kill')) {
      const rate = source ? .98 + .11*Math.sin(s.time*3.4) : 1
      play(name, levels[name], rate, source)
    }
  }
  pending.clear()
  movement(game, dt)
  contact(game)
  lastTime = s.time
}

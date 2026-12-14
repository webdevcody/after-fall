import { sound } from 'lib/sound'
import { createPulse } from '../../shared/trauma.js'
import { cueGain, pickupCue, equipmentPitch, impactCue, rooftopSounds, reloadFoley } from '../../shared/cues.js'

// Keep all playback on Spawn's game bus. The engine places street sounds in
// space 1, including its own wall attenuation, while the recorder stays dry.
const clips = {
  sword: '@asset:spawn/audio/sword.mp3',
  swordhit: '@asset:spawn/audio/swordhit.mp3',
  sledge: '@asset:spawn/audio/sledge.mp3',
  sledgehit: '@asset:spawn/audio/sledgehit.mp3',
  ak: '@asset:spawn/audio/ak.mp3',
  deagle: '@asset:spawn/audio/deagle.mp3',
  aid: '@asset:spawn/audio/aid.mp3',
  ammo: '@asset:spawn/audio/ammo.mp3',
  gear: '@asset:spawn/audio/gear.mp3',
  swap: '@asset:spawn/audio/swap.mp3',
  rush: '@asset:spawn/audio/rush.mp3',
  arrival: '@asset:spawn/audio/arrival.mp3',
  windup: '@asset:spawn/audio/windup.mp3',
  shock: '@asset:spawn/audio/shock.mp3',
  scrabble: '@asset:spawn/audio/scrabble.mp3',
  perch: '@asset:spawn/audio/perch.mp3',
  pounce: '@asset:spawn/audio/pounce.mp3',
  slam: '@asset:spawn/audio/slam.mp3',
  ambience: '@asset:spawn/audio/ambience.mp3',
  breath: '@asset:spawn/audio/breath.mp3',
  struggle: '@asset:spawn/audio/struggle.mp3',
  heartbeat: '@asset:spawn/audio/heartbeat.mp3',
  swipe: '@asset:spawn/audio/swipe.mp3',
  step: '@asset:spawn/audio/step.mp3',
  grit: '@asset:spawn/audio/grit.mp3',
  land: '@asset:spawn/audio/land.mp3',
  pistol: '@asset:spawn/audio/pistol.mp3',
  scatter: '@asset:spawn/audio/scatter.mp3',
  carbine: '@asset:spawn/audio/carbine.mp3',
  knife: '@asset:spawn/audio/knife.mp3',
  reload: '@asset:spawn/audio/reload.mp3',
  draw: '@asset:spawn/audio/draw.mp3',
  latch: '@asset:spawn/audio/latch.mp3',
  rack: '@asset:spawn/audio/rack.mp3',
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
  ...cueGain,
  pistol:.71, scatter:.79, carbine:.52, knife:.42, reload:.52,
  kill:.44, hit:.38, bite:.43, shove:.5, growl:.53, wave:.39, pickup:.41
}
const pending = new Map()
const voices = []
const pulse = createPulse()
const roof = rooftopSounds((name, gain, rate, source) => {
  const voice = play(name, gain, rate, source)
  return () => voice.stop(.018)
})
const allies = []
let current, mode, wind, lungs, struggle, heart, local, wave
let boss, windup, swinging, warned, rushing, rushVoice
let stride = 0, effort = 0, grounded = true, lastTime = -1
let nextAttack = 0, nextFoot = 0, nextSwipe = 0, nextAllyStep = 0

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
  roof.reset()
  for (const voice of voices) voice.stop(.022)
  voices.length = 0
  wind?.stop(.045)
  lungs?.stop(.025)
  struggle?.stop(.012)
  wind = lungs = struggle = heart = local = null
  boss = windup = swinging = rushing = rushVoice = null
  warned = false
  allies.length = 0
  pulse.reset()
}

// The server replicates event times. Only a new timestamp on this seat can
// make a sound. Joining mid-wave, pausing and reconnecting set a baseline.
function occurred(actor, prior, key, time, age = .35) {
  const before = prior[key], at = actor[key]
  prior[key] = at
  return at > before && at >= time - age && at <= time + .05
}

function stopReload(track) {
  track.reload?.voice?.stop(.018)
  track.reload = null
}

// A single short voice per seat. Follow the replicated animation clock,
// including delayed frames, rather than stretching one prerecorded sequence.
function updateReload(track, actor, now, triggered, source) {
  const {weapon, reloadAt, reloadDuration} = actor
  const running = actor.reloading && !actor.grabbed
  if (track.reload && (!running || track.reload.weapon !== weapon || track.reload.stamp !== reloadAt)) {
    stopReload(track)
  }
  if (!running) return
  const gain = source ? .12 : levels.reload
  if (triggered && !track.reload) {
    const score = reloadFoley(weapon, reloadDuration || 1.65)
    if (!score) return
    const at = reloadAt >= 0 ? reloadAt : now
    track.reload = {score, weapon, stamp:reloadAt, at}
    if (now - at < .12) track.reload.voice = play('reload', gain * .48, 1, source)
  }
  const take = track.reload
  if (!take) return
  const name = take.score.next(now - take.at)
  if (!name) return
  take.voice?.stop(.018)
  take.voice = play(name, gain, take.score.rate, source)
}

function localEvents(game) {
  const s = game.state, now = s.time
  const prior = local || {}
  local = prior
  if (s.wave > 0 && wave !== s.wave) audio('wave')
  wave = s.wave
  if (occurred(s,prior,'shotAt',now)) audio(s.weapon)
  if (occurred(s,prior,'swingAt',now)) {
    const heavy = s.weapon === 'sword' || s.weapon === 'sledge'
    if (heavy) pending.delete('knife')
    audio(heavy ? s.weapon : 'knife')
  }
  if (occurred(s,prior,'shoveAt',now)) {
    if (prior.pinned) {
      pending.delete('shove')
      play('shove',levels.shove,.76)
    } else audio('shove')
  }
  prior.pinned = s.pinned
  // A dropped snapshot can hide the opening, but the remaining accents
  // still belong to the current animation. The score skips stale beats.
  const loading = occurred(s,prior,'reloadAt',now,s.reloadDuration)
  updateReload(prior, s, now, loading || pending.has('reload'))
  pending.delete('reload')
  const change = occurred(s,prior,'weaponAt',now)
  if (occurred(s,prior,'pickupAt',now)) {
    pending.delete('pickup')
    const name = pickupCue(s.pickupType)
    play(name,cueGain[name],equipmentPitch(s.pickupType))
  } else if (change) play('swap',cueGain.swap,equipmentPitch(s.weapon))
  if (occurred(s,prior,'hurtAt',now)) audio('bite')
  if (occurred(s,prior,'growlAt',now)) {
    const source = game.enemies.find(e => e.id === s.growlId && e.hp > 0)
    if (source) {
      if (source.role === 'runner' || source.role === 'boss') {
        pending.delete('growl')
        play('growl',levels.growl,source.role === 'boss' ? .61 : 1.31,source)
      } else audio('growl',source)
    }
  }
  const hit = occurred(s,prior,'hitAt',now), kill = occurred(s,prior,'killAt',now)
  if (hit || kill) {
    const own = s.roster?.find(member => member.own)
    const victim = game.enemies.find(e => (!own || e.hitBy === own.id)
      && (kill ? e.deathAt === s.killAt : e.hitAt === s.hitAt))
    const source = victim && Number.isFinite(victim.hitX)
      ? {x:victim.hitX, y:victim.hitY, z:victim.hitZ} : victim
    const accent = impactCue[s.weapon]
    if (accent) play(accent,cueGain[accent],1,source)
    audio(kill ? 'kill' : 'hit', source)
  }
}

// Teammates contribute only sounds that would be audible in the street.
// Keep exertion, injury, inventory feedback and the pulse on our own device.
function teammates(game) {
  const s = game.state
  let present = 0
  for (const member of s.roster || []) {
    if (member.own || member.mode !== 'playing') continue
    const {seat, id, x, y, z, weapon} = member
    present |= 1 << seat
    let track = allies[seat]
    if (!track || track.id !== id) {
      if (track) stopReload(track)
      track = allies[seat] = {id, x, z, stride:0}
    }
    const shot = occurred(member,track,'shotAt',s.time)
    const swing = occurred(member,track,'swingAt',s.time)
    const shove = occurred(member,track,'shoveAt',s.time)
    const loading = occurred(member,track,'reloadAt',s.time,member.reloadDuration)
    const distance = Math.hypot(x-game.feet.x, z-game.feet.z)
    const travel = Math.hypot(x-track.x, z-track.z)
    track.x = x
    track.z = z
    if (track.reload && distance > 11) stopReload(track)
    if (distance > 30) continue
    const source = {x, y:y+(member.crouching ? .83 : 1.32), z}
    if (shot && weapon !== 'knife' && levels[weapon]) play(weapon, .32*levels[weapon], 1, source)
    if (distance > 11) continue
    if (swing) play(weapon === 'sword' || weapon === 'sledge' ? weapon : 'knife', .17, 1, source)
    if (shove) play('shove', .17, 1, source)
    updateReload(track, member, s.time, loading, source)
    if (!member.grounded || !member.moving || member.grabbed || travel > 1.65) continue
    track.stride += travel
    const length = member.running ? 1.22 : .9
    if (track.stride < length) continue
    track.stride %= length
    if (s.time < nextAllyStep) continue
    const grit = Math.abs(x)>7 || Math.abs(z)>18
    play(grit ? 'grit' : 'step', member.running ? .21 : member.crouching ? .055 : .14, .94, member)
    nextAllyStep = s.time + .087
  }
  for (let i=0; i<allies.length; i++) {
    if (!allies[i] || (present & (1<<i))) continue
    stopReload(allies[i])
    allies[i] = null
  }
}

function contact(game) {
  const s = game.state
  let threat, swipe, nearest, closest = 8, attackDistance = 12, swipeDistance = 12
  let giant, runner, nearestRush = 14, activeRush = false
  for (const actor of game.enemies) {
    if (actor.role === 'leaper') {
      // A timed-out perch returns to the street with no attack. Neither
      // that dismount nor a late join should replay the rooftop warning.
      const disarmed = actor.action === 'pounce' && !(actor.impact > 0)
      if (actor.hp <= 0 || actor.action === 'hit' || actor.action === 'fall' || disarmed) {
        roof.cancel(actor.id)
      } else if (warned && actor.actionAt > lastTime && actor.actionAt <= s.time && s.time-actor.actionAt < .24) {
        roof.offer(actor.action, actor.id, actor, game.feet)
      }
    }
    if (actor.hp <= 0) continue
    if (actor.role === 'boss') giant = actor
    if (actor.role === 'runner') {
      if (actor.id === rushing && actor.rushAt > 0) activeRush = true
      if (warned && actor.rushAt > lastTime && s.time-actor.rushAt < .25) {
        const d = Math.hypot(actor.x-game.feet.x, actor.z-game.feet.z)
        if (d < nearestRush) {
          nearestRush = d
          runner = actor
        }
      }
    }
    if (actor.action !== 'walk' && actor.action !== 'lunge') continue
    const distance = Math.hypot(actor.x-game.feet.x, actor.z-game.feet.z)
    if (actor.action === 'lunge') {
      if (distance > 12 || actor.style === 'shock') continue
      if (distance < attackDistance && actor.actionAt > lastTime && s.time-actor.actionAt < .2) {
        threat = actor
        attackDistance = distance
      }
      if (!actor.style || actor.style === 'grab') continue
      // Interrupted swings leave 'lunge' before reaching the contact frame.
      const whoosh = actor.impact - .1
      if (distance < swipeDistance && whoosh > lastTime && s.time >= whoosh && s.time-whoosh < .13) {
        swipe = actor
        swipeDistance = distance
      }
      continue
    }
    if (distance < closest) {
      closest = distance
      nearest = actor
    }
  }
  // A shock has its own rising sound. Stagger, death or another target
  // interrupting the attack stops it without playing an impact.
  const charging = giant?.action === 'lunge' && giant.style === 'shock'
  if (windup && (!charging || giant.id !== boss || s.time >= giant.impact)) {
    windup.stop(.018)
    windup = null
  }
  if (warned && giant && giant.id !== boss) {
    play('arrival',cueGain.arrival)
    play('growl',.59,.61,giant)
  }
  boss = giant?.id
  if (warned && charging) {
    if (giant.actionAt > lastTime && s.time-giant.actionAt < .23) {
      windup = play('windup',cueGain.windup,1,giant)
      play('attack',.38,.68,giant)
    }
    if (giant.impact > lastTime && s.time >= giant.impact && s.time-giant.impact < .22) {
      play('shock',cueGain.shock,1,giant)
    }
  }
  if (rushVoice && (!activeRush || runner)) {
    rushVoice.stop(.016)
    rushVoice = null
  }
  if (runner) {
    rushing = runner.id
    rushVoice = play('rush',cueGain.rush,1,runner)
    play('attack',.25,1.39,runner)
  }
  roof.flush(s.time)
  warned = true
  if (threat && s.time >= nextAttack) {
    play('attack', .46, threat.role === 'runner' ? 1.26 : threat.mutant ? .72 : 1.09, threat)
    nextAttack = s.time + .34
  }
  if (swipe && s.time >= nextSwipe) {
    play('swipe', .47, swipe.style === 'maul' ? .81 : swipe.style === 'swipeL' ? .96 : 1.06, swipe)
    nextSwipe = s.time + .12
  }
  if (nearest && s.time >= nextFoot) {
    const heavy = nearest.role === 'boss'
    play('grit',heavy ? .43 : nearest.mutant ? .32 : .24,heavy ? .55 : nearest.mutant ? .66 : .85,nearest)
    nextFoot = s.time + .82 / Math.max(nearest.speed,.8)
  }
}

function movement(game, dt) {
  const s = game.state
  const beat = pulse.advance(s.health, dt)
  if (heart && (beat || s.health >= 100 || s.health <= 0)) {
    heart.stop(.016)
    heart = null
  }
  if (beat) heart = play('heartbeat', beat)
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
  const newRun = game !== current || s.time < lastTime - .5
  if (newRun || mode !== next) {
    stopAll()
    if (newRun || mode === 'dead') {
      current = game
      stride = effort = nextAttack = nextFoot = nextSwipe = nextAllyStep = 0
      lastTime = s.time
      wave = 0
      grounded = true
    }
    mode = next
    if (mode === 'dead') play('death', .53)
  }
  if (mode !== 'playing') {
    lastTime = s.time
    if (mode === 'muted' || mode === 'paused') wave = s.wave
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
  if (s.grabbed && swinging) {
    swinging.stop(.018)
    swinging = null
  }
  localEvents(game)
  for (const [name, source] of pending) {
    if (name === 'sword' || name === 'sledge') {
      if (!s.grabbed) swinging = play(name,levels[name],1+.015*Math.sin(s.time*9.2))
    } else if (name !== 'hit' || !pending.has('kill')) {
      const rate = source ? .98 + .11*Math.sin(s.time*3.4) : 1
      play(name, levels[name], rate, source)
    }
  }
  pending.clear()
  movement(game, dt)
  contact(game)
  teammates(game)
  lastTime = s.time
}

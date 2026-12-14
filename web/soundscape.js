import {createAmbience} from './ambience.js'
import {playerSounds} from './audio/actions.js'
import {between, createMixer, loadRecordings, shelterAt} from './audio/mixer.js'
import {createPerspective} from './audio/perspective.js'
import {createPulse} from '../shared/trauma.js'
import {cueGain, impactCue, rooftopSounds} from '../shared/cues.js'

const roofAction = {leaperClimb:'climb', leaperWatch:'watch', leaperPounce:'pounce', leaperLand:'land'}

export function createSoundscape(ctx) {
  const {state} = ctx
  const bank = {}
  const controller = new AbortController()
  const voices = new WeakMap()
  const nextCue = new Map()
  const pulse = createPulse()
  let audio, mixer, actions, ambience, perspective, loaded = false
  let muted = state.muted, mode = state.mode, foot = 1, lastUI = -1
  let step, growl
  const roof = rooftopSounds((name, gain, rate, position, range) => {
    // The street collision test is two-dimensional. A call above the
    // parapet reaches the street directly, but still muffles indoors.
    const open = (name === 'pounce' || name === 'perch') && !shelterAt(ctx.camera.position)
    const group = {}
    mixer.play(name, gain, {position, range, rate, open, group})
    return () => mixer.stop(group)
  })
  const ready = loadRecordings(bank, controller.signal).then(() => {
    loaded = true
    startBed()
  })

  function startBed() {
    if (!mixer || !loaded || !ctx.camera || controller.signal.aborted || ambience) return
    ambience = createAmbience(ctx, audio, mixer.play, bank)
    perspective = createPerspective(ctx, audio, mixer.play)
  }

  // Only a trusted input event creates the live context. Reuse it across runs.
  function unlock() {
    if (controller.signal.aborted || !globalThis.AudioContext || document.hidden) return
    if (!audio) {
      audio = new AudioContext({latencyHint:'interactive'})
      mixer = createMixer(ctx, audio, bank)
      actions = playerSounds(mixer)
      mixer.mute(muted)
      mixer.mode(mode)
      startBed()
    }
    if (audio.state === 'suspended' || audio.state === 'interrupted') audio.resume().catch(() => {})
  }
  document.addEventListener('visibilitychange', () => {
    if (!audio) return
    if (document.hidden) audio.suspend().catch(() => {})
    else unlock()
  }, {signal:controller.signal})

  function allow(category, gap) {
    const now = audio.currentTime
    if (now < nextCue.get(category)) return false
    nextCue.set(category, now + gap)
    return true
  }
  function thud(level, delay = 0, position) {
    mixer.play(122, level, {to:49, duration:.21, attack:.005, delay, position})
  }
  function click(level, confirm) {
    if (!confirm && audio.currentTime - lastUI < .065) return
    lastUI = audio.currentTime
    mixer.play(1640, level, {q:1.3, to:720, duration:.058, ui:true})
    if (confirm) mixer.play(314,.066,{to:212, duration:.145, ui:true})
  }

  function footfall(data, enemy = false, landing = false) {
    const point = data.position ?? ctx.camera.position
    const {x,z} = point
    const position = enemy ? data.position : undefined
    const mutant = data.kind === 'mutant'
    const pan = enemy ? 0 : .125 * (foot *= -1)
    const power = enemy ? (mutant ? .8 : .55) : landing ? 1.54 : data.crouching ? .37 : data.running ? 1.26 : 1
    const rate = between(.88, 1.04) * (mutant ? .65 : enemy ? .8 : 1)
    const street = Math.abs(x) < 3.94
    const rubble = !street && (Math.abs(x) > 7 || Math.abs(z) > 18) && !shelterAt(point)
    const surface = street || rubble ? 'gravel' : 'stone'
    thud((mutant ? .143 : .078)*power, 0, position)
    mixer.play(surface, (surface === 'gravel' ? .34 : .25)*power, {rate, position, pan})
    if (!enemy) {
      if (street) mixer.play('water', between(.075,.15)*power, {delay:.024, rate:rate*1.12, pan})
      if (rubble) mixer.play(Math.random() < .27 ? 'twig' : 'mud', .235*power, {delay:.054, rate, pan})
      perspective?.move(data,landing)
    }
  }

  function voice(name, data, volume, delay = 0) {
    const position = data.enemyPosition ?? data.position
    const mutant = data.kind === 'mutant'
    if (!voices.has(position)) voices.set(position, between(.84,1.16))
    const register = data.role === 'boss' ? .53 : data.role === 'runner' ? 1.22 : mutant ? .66 : 1
    const rate = voices.get(position) * register * between(.95,1.05)
    // Stop all registers of this actor together if its cry is interrupted.
    mixer.stop(position)
    const params = {rate, position, delay, range:4.6, group:position}
    mixer.play(name, volume, params)
    if (mutant || !bank[name]) {
      mixer.play(184, volume*1.68, {...params, q:1.6, to:59, duration:.93, attack:.064})
      mixer.play(518, volume*.88, {...params, q:4, to:290, duration:.64, attack:.1})
    } else if (name === 'attack' || name === 'alert') {
      // A strained upper register separates the walkers from lower growls.
      mixer.play(1290*rate, volume*.54, {...params, q:6, to:650, duration:.56, attack:.073})
      if (rate > 1) mixer.play('pain', volume*.4, {...params, rate:rate*1.22, delay:delay+.056})
    }
  }

  // Keep the nearest ambient cue of each kind in a frame. An attack, hit or
  // death always gets its own budget and supersedes that actor's pending call.
  function nearest(queued, data, name, range) {
    const {x,z} = ctx.camera.position
    const distance = Math.hypot(x - data.position.x, z - data.position.z)
    if (distance > range || queued && queued.distance < distance) return queued
    return {data, distance, name}
  }

  function event(name, data = {}) {
    if (name === 'unlock') return unlock()
    if (name === 'mode') {
      mode = data.mode
      mixer?.mode(mode)
      if (mode !== 'playing') {
        actions?.reset(mode === 'paused', state.pinned)
        perspective?.reset()
        step = growl = null
        nextCue.clear()
        pulse.reset()
        roof.reset()
      }
      return
    }
    if (name === 'mute') {
      muted = data.muted
      mixer?.mute(muted)
      pulse.reset()
      roof.reset()
      step = growl = null
      if (audio && !muted) click(.14, true)
      return
    }
    if (!audio || controller.signal.aborted) return
    if (name === 'start') {
      ambience?.reset()
      perspective?.reset()
      pulse.reset()
      roof.reset()
    }
    if (mode === 'playing') actions.event(name,data)
    if (muted) return
    const {play} = mixer
    if (name === 'ui') return click(data.confirm ? .19 : .082, data.confirm)
    if (name === 'pause' || name === 'resume') return click(.21, true)
    if (name === 'death') {
      play('death', .32, {ui:true, rate:.78})
      play('fall', .41, {ui:true, rate:.83, delay:.52, pan:-.26})
      play(112,.16,{duration:2.6, to:35, ui:true})
      play(1300,.23,{q:1.38, to:285, attack:.21, duration:1.34, delay:.57, ui:true})
      return
    }
    if (mode !== 'playing') return
    const {position} = data
    switch (name) {
      case 'start':
        click(.21, true)
        play('equip', .39, {ui:true, rate:.78})
        break
      case 'wave': ambience?.wave(data.wave); break
      case 'lightning': ambience?.lightning(position); break
      case 'shot': mixer.duck(data.weapon === 'ak' || data.weapon === 'carbine' ? .32 : .61); break
      case 'grab': mixer.duck(.52); break
      case 'hit': {
        if (growl?.data.position === data.enemyPosition) growl = null
        if (!allow('hit', .076)) break
        const accent = impactCue[data.weapon]
        if (accent) play(accent, cueGain[accent], {rate:between(.92,1.06), position, range:6})
        play('impact', accent ? .28 : .42, {rate:between(.76,.99), position, delay:.031, range:6})
        if (data.weapon === 'knife') play('slice', .42, {rate:between(.91,1.03), position})
        if (data.headshot) play('snap', .34, {position, delay:.043, range:7})
        if (!data.killed && allow('pain',.22)) voice('pain', data, .32, .056)
        break
      }
      case 'kill':
        if (growl?.data.position === position) growl = null
        if (data.role === 'leaper') roof.cancel(data.id)
        mixer.stop(position)
        if (!allow('kill',.12)) break
        voice('collapse', data, .38, .059)
        play('fall', .27, {rate:data.kind === 'mutant' ? .65 : .9, position, delay:.47})
        break
      case 'growl':
      case 'aggro': growl = nearest(growl,data,name,17); break
      case 'leaperClimb':
      case 'leaperWatch':
      case 'leaperPounce':
      case 'leaperLand':
        if (growl?.data.position === position) growl = null
        roof.offer(data.pinned ? 'pin' : roofAction[name], data.id, position, ctx.camera.position)
        break
      case 'leaperCancel':
        roof.cancel(data.id)
        break
      case 'runnerRush':
        if (allow('rush',.21)) {
          if (growl?.data.position === position) growl = null
          voice('alert',data,.31)
          play('rush',cueGain.rush,{position,range:10,group:position})
        }
        break
      case 'bossArrival':
        // The double call carries over the whole arena. The lower voice
        // locates its source even if the player's view faces away.
        play('arrival',cueGain.arrival,{bed:true})
        voice('groan',data,.61)
        break
      case 'bossWindup':
        if (growl?.data.position === position) growl = null
        voice('attack',data,.45)
        play('windup',cueGain.windup,{position,range:6,group:'windup'})
        break
      case 'bossCancel':
        mixer.stop('windup')
        if (position) mixer.stop(position)
        break
      case 'bossShock':
        mixer.stop('windup')
        mixer.duck(.45)
        play('shock',cueGain.shock,{position,range:9})
        break
      case 'enemyAttack':
        if (growl?.data.position === position) growl = null
        if (allow('attack',.27)) voice('attack',data,.4)
        break
      case 'swipe':
        if (allow('swipe',.12)) {
          const rate = data.style === 'maul' ? .81 : between(.94,1.08)
          play('swipe', .47, {position, rate})
        }
        break
      case 'enemyStep': step = nearest(step,data,name,10); break
      case 'hurt':
        mixer.duck(.58)
        thud(.29)
        if (!state.grabbed) play('cloth',.37,{rate:between(.76,.96), bed:true})
        play('hurt', .4, {rate:between(.85,.95), delay:.037})
        break
      case 'step': footfall(data); break
      case 'land': footfall(data, false, true); break
    }
  }

  function update(dt, time) {
    if (!audio || document.hidden) return
    mixer.update()
    if (mode !== 'playing') return
    actions.update(dt, muted)
    if (muted) return
    perspective?.update(dt,time)
    roof.flush(state.time)
    if (step && allow('step',step.distance < 4 ? .123 : .204)) footfall(step.data,true)
    if (growl && !state.grabbed && allow('growl',.72)) {
      const alert = growl.name === 'aggro'
      voice(alert ? 'alert' : 'groan', growl.data, alert ? .41 : .31)
    }
    step = growl = null
    ambience?.update(dt,time)
    const beat = pulse.advance(state.health, dt)
    if (beat) mixer.play('heartbeat', beat, {bed:true})
  }

  function dispose() {
    controller.abort()
    if (audio && audio.state !== 'closed') audio.close().catch(() => {})
  }
  return {ready, event, update, dispose}
}

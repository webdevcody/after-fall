import {createAmbience} from './ambience.js'
import {playerSounds} from './audio/actions.js'
import {between, createMixer, loadRecordings} from './audio/mixer.js'

export function createSoundscape(ctx) {
  const {state} = ctx
  const bank = {}
  const controller = new AbortController()
  const voices = new WeakMap()
  const nextCue = new Map()
  let audio, mixer, actions, ambience, loaded = false
  let muted = state.muted, mode = state.mode, foot = 1, beat = 0, lastUI = -1
  let step, growl
  const ready = loadRecordings(bank, controller.signal).then(() => {
    loaded = true
    startBed()
  })

  function startBed() {
    if (!mixer || !loaded || !ctx.camera || controller.signal.aborted || ambience) return
    ambience = createAmbience(ctx, audio, mixer.play, bank)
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
    const {x,z} = data.position ?? ctx.camera.position
    const position = enemy ? data.position : undefined
    const mutant = data.kind === 'mutant'
    const pan = enemy ? 0 : .125 * (foot *= -1)
    const power = enemy ? (mutant ? .8 : .55) : landing ? 1.54 : data.crouching ? .37 : data.running ? 1.26 : 1
    const rate = between(.88, 1.04) * (mutant ? .65 : enemy ? .8 : 1)
    const street = Math.abs(x) < 3.94 || Math.abs(z + 4.65) < 2
    const surface = street ? 'gravel' : 'stone'
    thud((mutant ? .143 : .078)*power, 0, position)
    mixer.play(surface, (street ? .29 : .225)*power, {rate, position, pan})
    if (!enemy && street) mixer.play('water', between(.063,.14)*power, {delay:.024, rate:rate*1.12, pan})
    if (landing) mixer.play('cloth', .22, {rate:.91, delay:.082})
  }

  function voice(name, data, volume, delay = 0) {
    const position = data.enemyPosition ?? data.position
    const mutant = data.kind === 'mutant'
    if (!voices.has(position)) voices.set(position, between(.88,1.02))
    const rate = voices.get(position) * (mutant ? .66 : 1) * between(.96,1.04)
    // Stop all registers of this actor together if its cry is interrupted.
    mixer.stop(position)
    const params = {rate, position, delay, range:4.6, group:position}
    mixer.play(name, volume, params)
    if (mutant || !bank[name]) {
      mixer.play(184, volume*1.68, {...params, q:1.6, to:59, duration:.93, attack:.064})
      mixer.play(518, volume*.88, {...params, q:4, to:290, duration:.64, attack:.1})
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
        actions?.reset(mode === 'paused')
        step = growl = null
        nextCue.clear()
        beat = 0
      }
      return
    }
    if (name === 'mute') {
      muted = data.muted
      mixer?.mute(muted)
      step = growl = null
      if (audio && !muted) click(.14, true)
      return
    }
    if (!audio || controller.signal.aborted) return
    if (name === 'start') ambience?.reset()
    if (mode === 'playing') actions.event(name,data)
    if (muted) return
    const {play} = mixer
    if (name === 'ui') return click(data.confirm ? .19 : .082, data.confirm)
    if (name === 'pause' || name === 'resume') return click(.21, true)
    if (name === 'death') {
      play('death', .37, {ui:true, rate:.78})
      play(112,.19,{duration:2.6, to:35, ui:true})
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
      case 'hit': {
        if (growl?.data.position === data.enemyPosition) growl = null
        if (!allow('hit', .076)) break
        play('impact', .42, {rate:between(.76,.99), position, delay:.031, range:6})
        if (data.weapon === 'knife') play('slice', .42, {rate:between(.91,1.03), position})
        if (data.headshot) play('snap', .34, {position, delay:.043, range:7})
        if (!data.killed && allow('pain',.22)) voice('pain', data, .32, .056)
        break
      }
      case 'kill':
        if (growl?.data.position === position) growl = null
        mixer.stop(position)
        if (!allow('kill',.12)) break
        voice('collapse', data, .38, .059)
        play('fall', .27, {rate:data.kind === 'mutant' ? .65 : .9, position, delay:.47})
        break
      case 'growl':
      case 'aggro': growl = nearest(growl,data,name,17); break
      case 'enemyAttack':
        if (growl?.data.position === position) growl = null
        if (allow('attack',.27)) voice('attack',data,.4)
        break
      case 'enemyStep': step = nearest(step,data,name,10); break
      case 'hurt':
        thud(.29)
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
    if (step && allow('step',step.distance < 4 ? .123 : .204)) footfall(step.data,true)
    if (growl && !state.grabbed && allow('growl',.72)) {
      const alert = growl.name === 'aggro'
      voice(alert ? 'alert' : 'groan', growl.data, alert ? .41 : .31)
    }
    step = growl = null
    ambience?.update(dt,time)
    if (state.health < 35 && state.health > 0 && (beat -= dt) <= 0) {
      const level = .13 - state.health * .002
      thud(level)
      thud(level*.71, .156)
      beat = .54 + .009 * state.health
    }
  }

  function dispose() {
    controller.abort()
    if (audio && audio.state !== 'closed') audio.close().catch(() => {})
  }
  return {ready, event, update, dispose}
}

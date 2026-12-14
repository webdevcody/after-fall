import {between} from './mixer.js'
import {cueGain, pickupCue, equipmentPitch} from '../../shared/cues.js'

// Match the three accents in each first-person animation.
const reloads = {
  pistol:  {time:[.28,1.02,1.37], rate:1},
  scatter: {time:[.36,1.28,1.76], rate:.78},
  carbine: {time:[.31,1.13,1.55], rate:1.14},
  ak:      {time:[.28,1.09,1.51], rate:.93},
  deagle:  {time:[.33,1.23,1.61], rate:.84}
}
const cues = ['draw','latch','rack']

export function playerSounds(mixer) {
  const {play,stop} = mixer
  let reload, elapsed, index, swap, breath = 0, held = false

  function pickup(type) {
    // Picking up equipment can also equip it on the same tick. Keep the
    // bright acquisition cue distinct from the sound of switching slots.
    swap = null
    const name = pickupCue(type)
    play(name, cueGain[name], {rate:equipmentPitch(type), bed:true})
  }

  function blast(weapon) {
    const scatter = weapon === 'scatter'
    const rapid = weapon === 'carbine'
    const rate = (scatter ? .72 : rapid ? 1.23 : .98) * between(.95,1.045)
    play('shot', scatter ? .85 : rapid ? .55 : .78, {rate})
    play(1460*rate, rapid ? .32 : .43, {q:.5, to:238*rate, duration:rapid ? .105 : .17, attack:.001})
    play(155*rate, rapid ? .23 : .33, {to:49, duration:rapid ? .136 : .31, attack:.002})
    if (scatter) {
      play(427,.61,{q:.95, to:103, duration:.68, attack:.006})
      play('grate',.32,{delay:.32, rate:.9, pan:.4})
    } else if (!rapid || Math.random() < .3) {
      play('metal', .16, {rate:between(1.14,1.35), delay:between(.21,.28), pan:.61})
    }
  }

  // Synthesized inside the player's head. Keep this group dry so a release
  // cancels the entire inhalation and every queued exhale without a tail.
  function gasp() {
    const strain = between(.87,1.19)
    const p = {group:'struggle', bed:true}
    play(490*strain,.25,{...p, q:1.6, to:1580*strain, duration:.33, attack:.135})
    play(1300*strain,.15,{...p, q:3, to:2380*strain, duration:.27, attack:.123})
    play(1640*strain,.26,{...p, q:.98, to:398*strain, duration:.57, attack:.093, delay:.28})
    play(175*strain,.059,{...p, wave:'triangle', to:91, duration:.33, attack:.052, delay:.26})
    play('cloth',.24,{...p, pan:between(-.36,.36), rate:strain, delay:.21})
    breath = between(.77,1.05)
  }

  function event(name, data) {
    switch (name) {
      case 'shot':
        if (data.weapon === 'ak' || data.weapon === 'deagle') {
          play(data.weapon,cueGain[data.weapon],{rate:between(.95,1.05)})
        }
        else blast(data.weapon)
        break
      case 'empty': play('empty', .49); break
      case 'reload':
        reload = reloads[data.weapon]
        elapsed = index = 0
        play('cloth', .24, {group:'reload'})
        break
      case 'reloadCancel':
        stop('reload')
        reload = null
        break
      case 'reloadEnd': reload = null; break
      case 'weapon':
        swap = data.weapon
        break
      case 'flashlight': play('light', .79, {take:data.on ? 0 : 1}); break
      case 'swing':
        if (data.weapon === 'sword' || data.weapon === 'sledge') {
          play(data.weapon,cueGain[data.weapon],{group:'swing',rate:between(.985,1.015),pan:-.11})
          break
        }
        play('cloth', .23, {rate:1.22})
        play('swing', .51, {delay:.11, rate:between(.73,.94), pan:-.19})
        play(780, .37, {q:.8, to:160, delay:.06, attack:.093, duration:.29})
        break
      case 'grab':
        stop('swing')
        held = true
        play('cloth', .47, {rate:.81, group:'struggle', bed:true})
        play(116, .24, {to:46, duration:.36, group:'struggle', bed:true})
        gasp()
        break
      case 'release':
        held = false
        stop('struggle')
        break
      case 'shove': {
        const heavy = data.role === 'leaper'
        play('swing', .38, {rate:heavy ? .54 : .68})
        play('cloth', .4, {delay:.1})
        play(168, .28, {to:46, duration:.31, delay:.14})
        play('fall', .37, {rate:heavy ? .78 : 1.14, position:data.position, delay:.14})
        break
      }
      case 'jump': play('cloth', .24, {rate:1.19}); break
      case 'pickup': pickup(data.refill ? 'ammo' : data.type); break
    }
  }

  function update(dt, muted) {
    // Gameplay time freezes during pause, advances through mute and cannot
    // trigger delayed sounds from an interrupted animation.
    if (swap) {
      if (!muted) play('swap',cueGain.swap,{rate:equipmentPitch(swap), bed:true})
      swap = null
    }
    if (reload) {
      elapsed += dt
      if (elapsed >= reload.time[index]) {
        if (!muted) play(cues[index], .5, {pan:.14, rate:reload.rate, group:'reload'})
        if (++index === cues.length) reload = null
      }
    }
    if (held && !muted && (breath -= dt) <= 0) gasp()
  }

  function reset(paused, pinned) {
    // The mixer silences active breaths on pause. A rooftop pin remains
    // in force until the player escapes, even across a pause and resume.
    held = paused && pinned
    if (held) breath = 0
    swap = null
    if (!paused) reload = null
  }
  return {event, update, reset}
}

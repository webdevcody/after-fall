import {faultActive} from '../shared/lighting.js'
import {between, shelterAt} from './audio/mixer.js'

// Landmarks follow town/{station,utility,main-street}. Outdoor beds bypass
// the street reflections. Short events and distant bells excite them.
const canopy = {x:-8, y:4, z:10}
const transformer = {x:4.68, y:5.7, z:13.49}
const sign = {x:-4.74, y:5, z:16.56}
const lamp = {x:2.03, y:5.3, z:-11.45}
const church = {x:9.22, y:8, z:-12.99}

export function createAmbience(ctx, audio, play, bank) {
  const {state} = ctx
  const tones = []
  function bed(sound, level, period, options, outdoor = false) {
    const gain = play(sound, level, {loop:true, bed:true, ...options})
    tones.push({gain, level, period, outdoor})
  }
  // Low turbulent air, wide through the trees and muffled under cover.
  bed(65.41, .009, 7.4, {pan:-.33})
  bed(65.7, .008, 11.2, {pan:.35})
  bed(98, .22, 5.1, {q:1.35}, true)
  for (const pan of [-.79,.79]) {
    const opts = {pan, rate:1 + pan*.035}
    if (bank.rain) bed('rain', .105, 13+pan, opts, true)
    else bed(2580, .038, 13+pan, {q:.7, pan}, true)
    if (bank.wind) bed('wind', .21, 9.3+pan, opts, true)
    else bed(350, .13, 9.3+pan, {q:.52, pan}, true)
    bed(185+pan*45, .135, 4.9+pan*2, {q:1.13, pan}, true)
  }
  bed(120, .023, 4.4, {position:transformer, open:true})
  bed(240, .009, 1.71, {position:transformer, open:true, wave:'triangle'})
  bed(1610, .073, 2.8, {q:3, position:canopy, open:true})
  bed(61, .014, 6.3, {position:canopy, open:true})

  let nextMod = 0, flickering = false, detail, weather, rumble
  function reset() {
    detail = 1.5
    weather = 5.8
    rumble = 3.1
    flickering = false
  }
  reset()

  function wave(number) {
    // Toll the church bell over a short, rising evacuation siren.
    const first = number === 1
    const p = {duration:5.5, position:church, range:17, open:true}
    for (const [tone, gain] of [[186,.09],[372,.046],[445,.026],[753,.014]]) {
      play(tone, gain, p)
    }
    if (first) {
      // The receiver opens and cuts out. No recorded dialogue.
      play(1850,.17,{q:1.7, to:2410, duration:.51, delay:.31, bed:true})
      play(1120,.036,{duration:.135, delay:.35, bed:true, wave:'triangle'})
      play(3110,.083,{q:2.41, duration:.18, delay:.64, bed:true})
      return
    }
    const alert = {duration:1.64, attack:.37, wave:'triangle'}
    play(174, .054, {...alert, to:322})
    play(340, .031, {...alert, to:620, delay:.054})
    play(87, .116, {duration:1.95, to:44, delay:.38})
  }

  function lightning(position) {
    // The recording starts with a quiet rumble. Time its first loud peak
    // to the short directional crack, 1.4 s after the flash.
    const p = {position, range:75, open:true}
    play('thunder', .43, {...p, rate:1.1, bed:true})
    play(870, .52, {...p, q:.64, to:117, delay:1.4, attack:.018, duration:1.64})
    play(185, .91, {...p, q:1.3, to:74, delay:1.53, attack:.082, duration:3.78})
    rumble = between(8,14)
  }

  function update(dt, time) {
    const t = audio.currentTime
    if (t >= nextMod) {
      nextMod = t + .092
      const shelter = shelterAt(ctx.camera.position)
      for (const {gain, level, period, outdoor} of tones) {
        const swell = .8 + .24*Math.sin(t*2*Math.PI / period)
        gain.setTargetAtTime(level * swell * (outdoor ? 1-.73*shelter : 1), t, .11)
      }
    }
    // Match the failing light circuit in kit.updateLamps.
    const fault = faultActive(time)
    if (fault && !flickering) {
      for (const position of [sign,lamp]) {
        play(3220, .195, {position, q:.81, duration:.12, to:670, attack:.001})
        play(147, .029, {position, duration:.23, wave:'sawtooth', delay:.055})
      }
    }
    flickering = fault
    if ((detail -= dt) <= 0) {
      // Loose sheet metal under the service-station canopy.
      play('grate', .21, {position:canopy, rate:between(.48,.76), range:6})
      play(414, .11, {q:15, to:350, duration:1.15, position:canopy, range:6})
      detail = between(6,12)
    }
    if ((weather -= dt) <= 0) {
      play('crow', .09, {rate:between(.78,.98), pan:between(-.7,.7), bed:true})
      weather = between(16,28)
    }
    // Irregular reports on the horizon intensify as the streets fill.
    if ((rumble -= dt) <= 0 && !state.grabbed) {
      const age = Math.min(1,(state.wave-1+state.waveProgress)/3)
      const crowd = Math.max(0,Math.min(1,(state.remaining-3)/19))
      const pressure = .51*age + .49*crowd
      const pan = between(-.85,.85)
      play(98,.041+.022*pressure,{to:48, duration:1.83, attack:.067, pan, bed:true})
      play(185,.49,{q:.78, to:63, duration:3.14, attack:.21, pan, bed:true})
      play(420,.24,{q:.88, to:144, duration:2.15, attack:.11, delay:.43, pan:-pan, bed:true})
      rumble = between(9,19)*(1-.49*pressure)
    }
  }
  return {reset, update, wave, lightning}
}

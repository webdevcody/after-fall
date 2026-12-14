import {between} from './audio/mixer.js'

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
  // Two slowly beating pitches slip out of phase with the transformer.
  bed(65.41, .008, 7.4, {pan:-.33})
  bed(65.7, .006, 11.2, {pan:.35})
  bed(98, .12, 5.1, {q:6})
  for (const pan of [-.79,.79]) {
    const opts = {pan, rate:1 + pan*.035}
    if (bank.rain) bed('rain', .095, 13+pan, opts, true)
    else bed(2580, .038, 13+pan, {q:.7, pan}, true)
    if (bank.wind) bed('wind', .11, 9.3+pan, opts, true)
    else bed(350, .13, 9.3+pan, {q:.52, pan}, true)
  }
  bed(120, .023, 4.4, {position:transformer, open:true})
  bed(240, .009, 1.71, {position:transformer, open:true, wave:'triangle'})
  bed(1610, .073, 2.8, {q:3, position:canopy, open:true})
  bed(61, .014, 6.3, {position:canopy, open:true})

  let nextMod = 0, flickering = false, detail, weather, pulse, phase
  function reset() {
    detail = 1.5
    weather = 5.8
    pulse = 0
    phase = 0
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
    if (first) return
    const alert = {duration:1.64, attack:.37, wave:'triangle'}
    play(174, .054, {...alert, to:322})
    play(340, .031, {...alert, to:620, delay:.054})
    play(87, .116, {duration:1.95, to:44, delay:.38})
  }

  function pressure(dt) {
    // Intensity follows the actual crowd as well as elapsed time. Alternate
    // deep strikes with a higher offbeat, then leave space for close grabs.
    const age = Math.min(1,(state.wave - 1 + state.waveProgress) / 3)
    const crowd = Math.max(0,Math.min(1,(state.remaining - 3) / 19))
    const level = age*.51 + crowd*.49
    if (level < .08 || state.grabbed || state.health < 35) return
    pulse -= dt
    if (pulse > 0) return
    const odd = phase % 2 === 1
    const velocity = (.014 + level*.063) * (odd ? .55 : 1)
    if (!odd || level > .43) {
      play(odd ? 142 : 92, velocity, {duration:.71, to:odd ? 101 : 48, bed:true, wave:'triangle'})
      play(235, velocity*1.83, {duration:.51, q:2, to:74, bed:true})
    }
    pulse += (phase === 3 ? 1.5 : 1) * (.96 - .52*level)
    phase = (phase+1) % 4
  }

  function update(dt, time) {
    const t = audio.currentTime
    if (t >= nextMod) {
      nextMod = t + .092
      const {x,z} = ctx.camera.position
      const indoors = x < -12.3 && x > -17.5 && z > 5 && z < 15
      for (const {gain, level, period, outdoor} of tones) {
        const swell = .8 + .24*Math.sin(t*2*Math.PI / period)
        gain.setTargetAtTime(level * swell * (outdoor && indoors ? .27 : 1), t, .11)
      }
    }
    // Match the failing light circuit in kit.updateLamps.
    const fault = Math.sin(time*3.48) + Math.cos(time*7.9) > 1.51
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
      const crow = Math.random() < .32
      play(crow ? 'crow' : 'thunder', crow ? .09 : .22, {rate:between(.78,.98), pan:between(-.7,.7), bed:true})
      weather = between(16,28)
    }
    pressure(dt)
  }
  return {reset, update, wave}
}

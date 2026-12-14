import foley from './foley.json' with { type:'json' }
import field from './field.json' with { type:'json' }
import {physicalCues, sampleRate} from './physical.js'
import {gearCues} from './gear.js'

const files = [
  [new URL('./foley.mp3', import.meta.url), foley],
  [new URL('./field.mp3', import.meta.url), field]
]

function register(bank, audio, name, samples) {
  const buffer = audio.createBuffer(1, samples.length, sampleRate)
  buffer.copyToChannel(samples, 0)
  bank[name] = {buffer, takes:[[0,buffer.duration]], last:-1}
}

async function synthesize(bank, decoder, signal) {
  for (const [name, render] of Object.entries(gearCues(sampleRate))) {
    // Give scene loading and input a chance between the longer waveforms.
    await new Promise(resolve=>setTimeout(resolve,0))
    if (signal.aborted) return
    register(bank, decoder, name, render())
  }
}

// Decode two mono sound sprites off the live audio graph. Clip times in each
// manifest refer to the decoded recording, independent of output sample rate.
export async function loadRecordings(bank, signal) {
  if (!globalThis.OfflineAudioContext) return
  const decoder = new OfflineAudioContext(1, 1, sampleRate)
  const recordings = files.map(async ([url, cues]) => {
    try {
      const res = await fetch(url, {signal})
      if (!res.ok) throw Error('HTTP ' + res.status)
      const buffer = await decoder.decodeAudioData(await res.arrayBuffer())
      if (!signal.aborted) {
        for (const [name, takes] of Object.entries(cues)) bank[name] = {buffer, takes, last: -1}
      }
    } catch (err) {
      if (!signal.aborted) console.warn('Sound recording unavailable', url.href, err)
    }
  })
  await Promise.all([...recordings,synthesize(bank,decoder,signal)])
}

export const between = (a, b) => a + Math.random() * (b - a)

// The shop has hard walls on every side. The canopy shelters the forecourt
// from rain but still leaves the main street and the pumps audible.
export function shelterAt({x,z}) {
  if (x > 15.84 && x < 20.68 && z > -17.2 && z < -9.48) return 1
  if (z < 5 || z > 15) return 0
  if (x < -12.3 && x > -17.5) return 1
  return x <= -5.3 && x >= -12.3 ? .4 : 0
}

// Early street reflections followed by a short decorrelated tail. Keep the
// direction of the dry sound intelligible when several actors are nearby.
function impulse(audio) {
  const rate = audio.sampleRate
  const response = audio.createBuffer(2, Math.round(rate * 1.14), rate)
  for (let side = 0; side < 2; side++) {
    const data = response.getChannelData(side)
    const first = .032
    for (const tap of [1, 1.45, 2.32, 3.88]) {
      const frame = Math.round(rate * first * tap * between(.94, 1.06))
      data[frame] = .48 / tap
    }
    let tail = 0
    for (let i = Math.floor(rate * first * 1.2); i < data.length; i++) {
      tail = tail * .67 + between(-1, 1)
      data[i] += tail * Math.exp(-6 * i / data.length) * 4 / Math.sqrt(data.length)
    }
  }
  return response
}

export function createMixer(ctx, audio, bank) {
  // These cues do not wait for the two recordings or their decoders.
  for (const [name, samples] of Object.entries(physicalCues())) {
    register(bank, audio, name, samples)
  }
  const master = audio.createGain()
  master.gain.value = 0
  // Transparent below the knee. Keep the sum of attacks and reflections
  // bounded without the gain pumping of a compressor on the rain bed.
  const limiter = audio.createWaveShaper()
  limiter.curve = Float32Array.from({length: 2049}, (_, i) => {
    const x = i / 1024 - 1
    return Math.abs(x) <= .68 ? x : Math.sign(x) * (.68 + .28 * Math.tanh((Math.abs(x) - .68) / .28))
  })
  master.connect(limiter).connect(audio.destination)
  const world = audio.createGain()
  const background = audio.createGain()
  const effects = audio.createGain()
  const room = audio.createConvolver()
  const wet = audio.createGain()
  const lowCut = audio.createBiquadFilter()
  lowCut.type = 'highpass'
  lowCut.frequency.value = 37
  lowCut.Q.value = -3
  const presence = audio.createBiquadFilter()
  presence.type = 'peaking'
  presence.frequency.value = 1720
  presence.Q.value = .75
  presence.gain.value = 1.25
  room.normalize = false
  room.buffer = impulse(audio)
  wet.gain.value = .26
  background.connect(world)
  effects.connect(world).connect(lowCut).connect(presence).connect(master)
  effects.connect(room).connect(wet).connect(world)
  const noise = audio.createBuffer(1, audio.sampleRate * 3, audio.sampleRate)
  const data = noise.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = between(-1, 1)

  const active = new Set()
  let muted = false
  function fade(voice) {
    const now = audio.currentTime
    if (voice.stopping || voice.end <= now) return
    voice.stopping = true
    const gain = voice.level.gain
    if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now)
    else {
      const level = gain.value
      gain.cancelScheduledValues(now)
      gain.setValueAtTime(level, now)
    }
    gain.setTargetAtTime(0, now, .005)
    voice.end = Math.min(voice.end, voice.start >= now ? now : now + .032)
    voice.source.stop(voice.end)
  }
  function stop(group) {
    for (const voice of active) if (voice.group === group) fade(voice)
  }

  // A close transient briefly reduces what the recorder picks up behind
  // it. Leave every directional threat and the player's controls untouched.
  function duck(amount) {
    const gain = background.gain
    const now = audio.currentTime
    gain.cancelScheduledValues(now)
    gain.setTargetAtTime(1-amount, now, .007)
    gain.setTargetAtTime(1, now+.062, .21)
  }

  function locate(voice, immediate) {
    const {position, range, pan, filter, distance} = voice
    const camera = ctx.camera
    if (!camera) return
    const dx = position.x - camera.position.x, dz = position.z - camera.position.z
    const d = Math.hypot(dx, dz)
    const angle = Math.atan2(dx, -dz) + camera.rotation.y
    const blocked = d > 2 && !voice.open && ctx.level && !ctx.visible(camera.position, position)
    const behind = Math.max(0, -Math.cos(angle))
    const target = (param, value) => {
      if (immediate) param.value = value
      else param.setTargetAtTime(value, audio.currentTime, .027)
    }
    target(pan.pan, Math.sin(angle) * .86 * Math.min(d, 1))
    target(distance.gain, (blocked ? .49 : 1) / Math.hypot(1, d / range))
    const cutoff = blocked ? 950 : (16500 - 9700 * behind) / (1 + .053 * d)
    target(filter.frequency, Math.min(cutoff, audio.sampleRate * .49))
  }

  let nextTick = 0, shelter = 0
  function update() {
    if (audio.currentTime < nextTick) return
    nextTick = audio.currentTime + .033
    const local = shelterAt(ctx.camera.position)
    if (local !== shelter) {
      shelter = local
      wet.gain.setTargetAtTime(.26+.29*shelter, audio.currentTime, .085)
    }
    for (const voice of active) if (voice.position) locate(voice, false)
  }

  // String sources are recordings. Numeric sources are tones, or bands of
  // filtered noise when a resonance q is specified. All use the same buses.
  function play(sound, volume, options = {}) {
    const {delay = 0, loop = false, rate = 1, position, ui, bed, q} = options
    if (muted && !loop) return
    const t = audio.currentTime + delay
    const level = audio.createGain()
    let node, source, start = 0, duration = options.duration ?? .1
    if (typeof sound === 'string') {
      const clip = bank[sound]
      if (!clip) return
      const n = clip.takes.length
      const choices = clip.last === -1 ? n : Math.max(1, n - 1)
      const i = options.take ?? (clip.last + 1 + Math.floor(Math.random() * choices)) % n
      clip.last = i
      const [offset, length] = clip.takes[i]
      source = node = audio.createBufferSource()
      node.buffer = clip.buffer
      node.playbackRate.value = rate
      start = offset
      duration = length / rate
      if (loop) {
        node.loop = true
        node.loopStart = offset
        node.loopEnd = offset + length
        start += Math.random() * length
      }
      level.gain.value = volume
    } else {
      if (q) {
        source = audio.createBufferSource()
        source.buffer = noise
        source.loop = true
        start = Math.random() * noise.duration
        node = audio.createBiquadFilter()
        node.type = 'bandpass'
        node.Q.value = q
        source.connect(node)
      } else {
        source = node = audio.createOscillator()
        source.type = options.wave ?? 'sine'
      }
      node.frequency.setValueAtTime(sound, t)
      if (options.to) node.frequency.exponentialRampToValueAtTime(options.to, t + duration)
      level.gain.value = 0
      level.gain.setValueAtTime(0, t)
      level.gain.linearRampToValueAtTime(volume, t + (options.attack ?? Math.min(duration * .08, .019)))
      if (!loop) level.gain.exponentialRampToValueAtTime(.00001, t + duration)
    }
    node.connect(level)
    node = level
    const voice = {source, level, position, loop, group:options.group, start:t, end:loop ? Infinity : t+duration}
    if (position) {
      voice.range = options.range ?? 3.4
      voice.open = options.open
      voice.filter = audio.createBiquadFilter()
      voice.filter.Q.value = -.5
      voice.distance = audio.createGain()
      voice.pan = audio.createStereoPanner()
      node = level.connect(voice.filter).connect(voice.distance).connect(voice.pan)
      locate(voice, true)
    } else if (options.pan) {
      node = level.connect(audio.createStereoPanner())
      node.pan.value = options.pan
    }
    node.connect(ui ? master : loop ? background : bed ? world : effects)
    active.add(voice)
    source.onended = () => {
      active.delete(voice)
      node.disconnect()
    }
    if (source.buffer) source.start(t, start)
    else source.start(t)
    if (!loop) source.stop(voice.end)
    return level.gain
  }

  function mode(value) {
    // Menu/UI feedback stays on the dry bus when the world is paused.
    if (value !== 'playing') for (const voice of active) if (!voice.loop) fade(voice)
    const gain = {loading: 0, paused: 0, menu: .4, dead: .09, playing: 1}[value]
    world.gain.setTargetAtTime(gain ?? 0, audio.currentTime, .038)
  }
  function mute(value) {
    muted = value
    if (value) for (const voice of active) if (!voice.loop) fade(voice)
    master.gain.setTargetAtTime(value ? 0 : .83, audio.currentTime, .008)
  }
  return {play, stop, duck, mode, mute, update}
}

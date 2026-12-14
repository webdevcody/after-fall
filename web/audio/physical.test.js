import { test } from 'node:test'
import assert from 'node:assert/strict'
import { physicalCues, sampleRate } from './physical.js'
import { gearCues } from './gear.js'
import { cueGain } from '../../shared/cues.js'
import { playerSounds } from './actions.js'
import { equipment } from '../../shared/campaign.js'
import { reloadCues } from '../../shared/reload-motion.js'

test('original heartbeat and swipe have bounded levels, silent edges and reproducible renders', () => {
  const cues = physicalCues()
  assert.deepEqual(cues, physicalCues())
  for (const samples of Object.values(cues)) {
    const peak = Math.max(...samples.map(Math.abs))
    const seconds = samples.length/sampleRate
    assert.ok(seconds > .2 && seconds < .35)
    assert.ok(peak > .8 && peak < .84)
    assert.equal(Math.abs(samples[0]), 0)
    assert.ok(Math.abs(samples.at(-1)) < .001)
  }
  const level = t => {
    const part = cues.heartbeat.slice(t*sampleRate, (t+.03)*sampleRate)
    return Math.sqrt(part.reduce((s,x)=>s+x*x,0) / part.length)
  }
  assert.ok(level(.004)>level(.16) && level(.16)>5*level(.11))
})

test('synthesized gear and threat sounds match their timing and peak budget', () => {
  const sources = gearCues(sampleRate)
  assert.deepEqual(Object.keys(sources).sort(),Object.keys(cueGain).sort())
  for(const [name,render] of Object.entries(sources)) {
    const data = render()
    assert.equal(Math.abs(data[0]),0)
    assert.equal(Math.abs(data.at(-1)),0)
    const peak=Math.max(...data.map(Math.abs))
    assert.ok(peak>.80 && peak<.82,name)
    assert.ok(peak*cueGain[name] < .54,name)
    if (name==='sword' || name==='sledge') {
      const contact = name==='sword' ? .245 : .41
      const t=data.findIndex(n=>Math.abs(n)===peak)/sampleRate
      assert.ok(t>contact-.1 && t<contact,name+' peak at '+t)
    }
  }
  assert.ok(sources.deagle().length > sources.ak().length)
  assert.ok(sources.windup().length/sampleRate<.92)
})

test('the rooftop warning precedes take-off and ends before the separate impact', () => {
  const cues = gearCues(sampleRate)
  const climb = cues.scrabble()
  const call = cues.pounce()
  const level = (signal, from, to) => {
    const part = signal.subarray(from*sampleRate, to*sampleRate)
    return Math.sqrt(part.reduce((total,value)=>total+value**2,0)/part.length)
  }
  assert.ok(climb.length/sampleRate < 2.5)
  assert.ok(level(climb,.1,.29) > .08)
  assert.ok(level(climb,1.69,1.95) > .12)
  assert.ok(level(call,.06,.53) > .11)
  assert.ok(level(call,.76,1.09) > .11)
  assert.ok(call.length/sampleRate < 1.74)
  assert.ok(cues.slam().length/sampleRate/.78 < .98)
})

function recordReload(weapon) {
  let frame = 0, stops = 0
  const clips = []
  const sounds = playerSounds({
    play(name, volume, options = {}) {
      if (options.group === 'reload') clips.push({name, time:frame/60, ...options})
    },
    stop(group) { if (group === 'reload') stops++ }
  })
  const data = {weapon, duration:equipment[weapon].reload}
  const tick = (count, muted = false) => {
    for (let i = 0; i < count; i++, frame++) sounds.update(1/60, muted)
  }
  sounds.event('reload', data)
  return {sounds, data, tick, clips, stopped:() => stops}
}

test('recorded accents match all five animations within one frame, including the pitch adjustment', () => {
  const peaks = {draw:.0225, latch:.1225, rack:.0475}
  for (const [weapon, stats] of Object.entries(equipment)) {
    if (!stats.reload) continue
    const {sounds, data, tick, clips} = recordReload(weapon)
    tick(18)
    sounds.event('reload', data)
    sounds.reset(true)
    tick(Math.floor(stats.reload * 60) - 18)
    assert.deepEqual(clips.map(c => c.name), ['cloth', 'draw', 'latch', 'rack'])
    assert.ok(clips.every(c => c.take === 0))
    for (const [i, clip] of clips.slice(1).entries()) {
      const peak = clip.time + peaks[clip.name] / clip.rate
      assert.ok(Math.abs(peak - stats.reload * reloadCues[weapon][i]) < 1/60, weapon)
    }
  }
})

test('muted and interrupted animations cannot leak old Foley into another action', () => {
  for (const event of ['reloadCancel', 'reloadEnd', 'weapon', 'grab', 'start', 'death']) {
    const {sounds, tick, clips, stopped} = recordReload('pistol')
    tick(20)
    if (event === 'death') sounds.reset(false)
    else sounds.event(event, {weapon:'knife'})
    tick(120)
    assert.equal(stopped(), 1)
    assert.deepEqual(clips.map(c => c.name), ['cloth', 'draw'], event)
  }
  const {tick, clips} = recordReload('pistol')
  tick(72, true)
  tick(30)
  assert.deepEqual(clips.map(c => c.name), ['cloth', 'rack'])
})

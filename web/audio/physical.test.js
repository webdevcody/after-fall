import { test } from 'node:test'
import assert from 'node:assert/strict'
import { physicalCues, sampleRate } from './physical.js'
import { gearCues } from './gear.js'
import { cueGain } from '../../shared/cues.js'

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

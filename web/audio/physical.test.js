import { test } from 'node:test'
import assert from 'node:assert/strict'
import { physicalCues, sampleRate } from './physical.js'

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

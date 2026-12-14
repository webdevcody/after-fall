import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPulse, injuryLevel } from './trauma.js'

test('injury is clamped and falls to zero at full health', () => {
  assert.deepEqual([-4,0,25,50,75,100,104].map(injuryLevel), [1,1,.75,.5,.25,0,0])
})

function beats(health, fps) {
  const pulse = createPulse()
  return Array.from({length:10*fps}, () => pulse.advance(health, 1/fps)).filter(Boolean)
}

test('heart rate and strength rise with damage and ease out on recovery', () => {
  for (const fps of [24,60,120]) {
    const quiet = beats(99, fps), hurt = beats(89, fps), severe = beats(8, fps)
    assert.ok(quiet.length < hurt.length && hurt.length < severe.length)
    assert.ok(quiet[0] < .04 && hurt[0] > .14 && severe[0] > hurt[0] && severe[0] < .28)
    assert.ok(hurt.length >= 16 && severe.length <= 26)
    for (const hp of [0,100]) assert.deepEqual(beats(hp, fps), [])
  }
})

test('concurrent hits change timing without stacking extra heartbeats', () => {
  const p = createPulse()
  let last = -100
  for (let frame = 0; frame < 600; frame++) {
    const volume = p.advance(92 - (frame % 90), 1/60)
    if (volume) {
      assert.ok(frame - last >= 23)
      last = frame
    }
  }
  p.reset()
  assert.equal(p.advance(12, .1), 0)
  assert.equal(p.advance(100, .1), 0)
  assert.equal(p.advance(12, .1), 0)
  assert.ok(p.advance(12, .04) > 0)
})

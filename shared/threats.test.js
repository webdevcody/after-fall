import test from 'node:test'
import assert from 'node:assert/strict'
import { director, pointsForKill, waveAt, waveDuration } from './director.js'
import { threatProfile, runnerPace, canShock, shock, shockDamage } from './threats.js'

test('the first wave stays intact and failed entries cannot consume a boss', () => {
  const schedule = director(() => .9)
  const waves = Array.from({ length: 9 }, () => [])
  const rejects = new Set()
  for (let i = 0; i < waveDuration * 9 * 10; i++) {
    const time = i / 10
    const { wave } = waveAt(time)
    schedule(time, 3, (kind, serial) => {
      if (kind === 'boss' && !rejects.has(serial)) {
        rejects.add(serial)
        return false
      }
      waves[wave - 1].push(kind)
      return true
    }, () => {})
  }
  assert.deepEqual(waves[0].slice(0, 3), ['zombie', 'zombie', 'zombie'])
  assert.ok(!waves[0].includes('runner'))
  assert.equal(rejects.size, 2)
  for (const [i, wave] of waves.entries()) {
    if (i > 0) assert.ok(wave.includes('runner'))
    assert.equal(wave.filter(k => k === 'boss').length, i % 4 === 3 ? 1 : 0)
    if (i % 4 === 3) assert.equal(wave[0], 'boss')
  }
})

test('co-op scales boss health within limits and all variants have stable rewards', () => {
  const profile = (kind, allies = 0, wave = 4) => threatProfile(kind, wave, 12, allies, () => .5)
  const walker = profile('zombie'), runner = profile('runner')
  const boss = profile('boss'), mutant = profile('mutant')
  assert.ok(runner.speed > walker.speed && runner.hp < walker.hp && !runner.mutant)
  assert.ok(boss.mutant && boss.scale > mutant.scale && boss.hp > mutant.hp * 2)
  assert.equal(boss.hp, 420)
  assert.equal(profile('boss', 3).hp, 735)
  assert.equal(profile('boss', 5, 80).hp, 915)
  assert.equal(pointsForKill(runner, 'pistol'), 125)
  assert.equal(pointsForKill(boss, 'sword'), 825)
  assert.equal(pointsForKill({ ...boss, headshot: true }, 'carbine'), 800)
})

test('a runner only sprints after a warning, slows around corners and recovers', () => {
  const runner = { ...threatProfile('runner', 2, 6, 0, () => .5), rushAt: -100 }
  const speed = (time, d = 6, clear = true) => runnerPace(runner, time, d, clear)
  speed(1, 6, false)
  speed(1, 3)
  assert.equal(runner.rushAt, -100)
  speed(2)
  assert.equal(runner.rushAt, 2)
  for (let i = 0; i < 40; i++) assert.ok(speed(2 + i * .01) <= runner.speed)
  assert.ok(speed(2.8) > 3.8)
  assert.ok(speed(2.81, 1.2) <= runner.speed)
  assert.ok(speed(2.82, 5, false) <= runner.speed)
  assert.ok(speed(3.62) < runner.speed)
  assert.equal(speed(6.24), runner.speed)
  assert.equal(runner.rushAt, 2)
  speed(6.25)
  assert.equal(runner.rushAt, 6.25)
  runner.crawling = true
  speed(12)
  assert.equal(runner.rushAt, 6.25)
})

test('the boss pulse is telegraphed, interruptible and avoidable by jumping or retreating', () => {
  const e = { role: 'boss', shockReady: 7, severed: 0 }
  assert.equal(canShock(e, 6.99, 1), false)
  assert.equal(canShock(e, 7, 2.6), false)
  assert.ok(canShock(e, 7, 2.5))
  assert.ok(shock.contact > .9 && shock.cooldown > shock.duration + shock.recovery)
  assert.ok(shockDamage(.7, 0) <= 34)
  assert.ok(shockDamage(1, 0) > shockDamage(2.7, 0))
  assert.equal(shockDamage(shock.radius, 0), 0)
  assert.equal(shockDamage(.9, .55), 0)
  assert.equal(canShock({ ...e, crawling: true }, 7, 2), false)
  assert.equal(canShock({ ...e, severed: 3 }, 7, 2), false)
  assert.ok(canShock({ ...e, severed: 2 }, 7, 2))
})

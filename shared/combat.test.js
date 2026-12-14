import test from 'node:test'
import assert from 'node:assert/strict'
import { regain, attackStyle, attackProfile, strikeLands } from './combat.js'

test('recovery awaits five quiet seconds and is independent of tick rate', () => {
  assert.equal(regain(75, 5, 1), 75)
  assert.equal(regain(50, 5.25, 1), 51.5)
  assert.equal(regain(0, 29, 9), 0)
  assert.equal(regain(99, 18, .25), 100)
  for (const fps of [15, 30, 60, 120]) {
    let hp = 12
    for (let i = 1; i <= 15 * fps; i++) hp = regain(hp, i / fps, 1 / fps)
    assert.ok(Math.abs(hp - 72) < 1e-8)
  }
})

test('every enemy cycles through attacks with one grab per five windups', () => {
  for (let id = 1; id < 25; id++) for (const low of [false, true]) {
    const styles = Array.from({ length: 10 }, (_, i) => attackStyle(id, i, low))
    assert.equal(styles.filter(style => style === 'grab').length, 2)
    assert.deepEqual([...new Set(styles)].sort(), ['grab', 'maul', 'swipeL', 'swipeR'])
    for (const style of styles) {
      const p = attackProfile(style)
      assert.equal(p.contact, p.duration * .46)
      assert.ok(p.contact >= .45 && p.damage < attackProfile(style, true).damage)
      assert.ok(strikeLands(style, p.reach, 0, 1, low))
      assert.ok(!strikeLands(style, -.1, 0, 1, low))
      assert.ok(!strikeLands(style, .7, p.contact * 2.85, 1.16, low))
      assert.ok(!strikeLands(style, p.reach + .4, 0, 1, low))
    }
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { controls } from './controls.js'

test('Option and alternate aim support movement, overlapping mouse input, menus and focus loss', t => {
  const browser = new EventTarget(), canvas = new EventTarget()
  const input = { keys: new Set(), pressed: new Set(), aim: false }
  const state = { mode: 'menu' }
  globalThis.document = new EventTarget()
  globalThis.addEventListener = browser.addEventListener.bind(browser)
  t.after(() => {
    delete globalThis.document
    delete globalThis.addEventListener
  })
  controls({
    input, state, renderer: { domElement: canvas }, emit() {},
    action(name) { if (name === 'pause') state.mode = 'paused' }
  })
  function send(type, code, altKey = false) {
    const target = type === 'mousedown' ? canvas : browser
    return target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, altKey, button: 2 }))
  }
  assert.ok(send('keydown','AltLeft',true))
  assert.equal(input.aim,false)
  state.mode='playing'
  for (const key of ['AltLeft','AltRight','KeyZ']) {
    const alt = key.startsWith('Alt')
    assert.equal(send('keydown',key,alt),false)
    assert.ok(input.aim)
    send('keydown','KeyW',alt)
    assert.ok(input.keys.has('KeyW'))
    send('keyup','KeyW',alt)
    send('mousedown')
    send('keyup',key)
    assert.ok(input.aim)
    send('mouseup')
    assert.equal(input.aim,false)
  }
  send('keydown','AltLeft',true)
  send('keydown','AltRight',true)
  send('keyup','AltLeft',true)
  assert.ok(input.aim)
  send('blur')
  assert.equal(input.aim,false)
  assert.equal(input.keys.size,0)
  assert.equal(state.mode,'paused')
})

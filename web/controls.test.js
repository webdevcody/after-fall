import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera } from 'three'
import { controls } from './controls.js'

function mockBrowser(t) {
  const browser = new EventTarget()
  globalThis.document = new EventTarget()
  globalThis.addEventListener = browser.addEventListener.bind(browser)
  t.after(() => {
    delete globalThis.document
    delete globalThis.addEventListener
  })
  return browser
}

test('Option and alternate aim support movement, overlapping mouse input, menus and focus loss', t => {
  const browser = mockBrowser(t), canvas = new EventTarget()
  const input = { keys: new Set(), pressed: new Set(), aim: false }
  const state = { mode: 'menu' }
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

test('a pin or ordinary grab consumes one fresh Space press without jumping', t => {
  const browser = mockBrowser(t)
  const camera = new PerspectiveCamera()
  const input = { keys: new Set(), pressed: new Set() }
  const state = { mode: 'playing', sensitivity: 1, reducedMotion: true }
  const events = []
  const control = controls({
    input, state, camera, renderer: { domElement: new EventTarget() },
    level: { height: () => 0 }, move() {}, emit: name => events.push(name),
    survivors: {
      blockPlayer() {},
      grabber: () => ({ x: 0, z: -1, y: 0 }),
      grabFocus: () => ({ x: 0, z: state.pinned ? -.31 : -1, y: state.pinned ? .7 : .5 }),
      shove() {
        events.push('shove')
        state.grabbed = state.pinned = false
      }
    }
  })
  function space(type, repeat = false) {
    browser.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code: 'Space', repeat }))
  }
  for (const pinned of [true, false]) {
    events.length = 0
    control.spawn([0, 0, 0], .22)
    state.grabbed = true
    state.pinned = pinned
    for (let i = 0; i < 30; i++) control.update(1 / 60)
    // The pin lowers the eye beneath the face. Ordinary grabs stay upright.
    assert.ok(Math.abs(camera.position.y - (pinned ? .6 : 1.57)) < .01)
    assert.equal(camera.rotation.x > .3, pinned)
    space('keydown')
    control.update(1 / 60)
    assert.equal(input.pressed.has('Space'), false)
    for (let i = 0; i < 60; i++) {
      space('keydown', true)
      control.update(1 / 60)
      assert.ok(state.grounded)
    }
    assert.equal(events.filter(name => name === 'shove').length, 1)
    assert.equal(events.includes('jump'), false)
    if (pinned) assert.ok(Math.abs(camera.rotation.x - .22) < .01)
    space('keyup')
    space('keydown')
    control.update(1 / 60)
    assert.equal(state.grounded, false)
    assert.equal(events.at(-1), 'jump')
  }
})

test('mouse travel during a camera pulse preserves manual pitch and yaw at both limits',t=>{
  const browser=mockBrowser(t),canvas=new EventTarget(),camera=new PerspectiveCamera()
  const state={mode:'playing',weapon:'scatter',sensitivity:1}
  const control=controls({state,camera,input:{keys:new Set(),pressed:new Set()},
    renderer:{domElement:canvas},level:{height:()=>0},move(){},emit(){}})
  document.pointerLockElement=canvas
  const mouse=(movementX,movementY)=>browser.dispatchEvent(Object.assign(
    new Event('mousemove'),{movementX,movementY}))
  for(const pitch of [-1.48,0,1.48]){
    control.spawn([0,0,.34],pitch)
    control.event('shot')
    control.update(1/60)
    assert.ok(camera.rotation.x>pitch)
    mouse(14,0)
    mouse(-8,Math.sign(pitch)*8)
    for(let i=0;i<20;i++)control.update(1/60)
    assert.ok(Math.abs(camera.rotation.y-(.34-6*.00215))<1e-8)
    assert.ok(Math.abs(camera.rotation.x-(pitch-Math.sign(pitch)*8*.00215))<1e-8)
    control.event('shot')
    control.update(1/60)
    control.spawn([0,0,.34],pitch)
    control.update(1/60)
    assert.equal(camera.rotation.x,pitch)
  }
})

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

test('Q is edge-triggered and ignores repeats, related shortcuts and menus',t=>{
  const browser=mockBrowser(t),state={mode:'menu'}
  const input={keys:new Set(),pressed:new Set()}
  controls({state,input,renderer:{domElement:new EventTarget()},emit(){}})
  function q(type,details={}){
    browser.dispatchEvent(Object.assign(new Event(type),{code:'KeyQ',...details}))
    return input.pressed.delete('KeyQ')
  }
  assert.equal(q('keydown'),false)
  state.mode='playing'
  assert.equal(q('keydown',{metaKey:true}),false)
  assert.equal(q('keydown'),true)
  assert.equal(q('keydown',{repeat:true}),false)
  assert.equal(q('keydown'),false)
  q('keyup')
  assert.equal(q('keydown'),true)
})

test('unlocked mouse distinguishes a tap, drag and sustained hold, cancelling on pointer loss',t=>{
  const browser=mockBrowser(t),canvas=new EventTarget(),camera=new PerspectiveCamera()
  const input={keys:new Set(),pressed:new Set()}
  const state={mode:'playing',sensitivity:1}
  let cancelled=0
  const control=controls({camera,input,state,renderer:{domElement:canvas},level:{height:()=>0},
    move(){},emit(){},action(name){if(name==='pause')state.mode='paused'},clearPending(){cancelled++}})
  control.spawn([0,0,0])
  const mouse=(type,details={})=>(type==='mousedown'?canvas:browser).dispatchEvent(
    Object.assign(new Event(type),{button:0,buttons:1,...details}))
  const frames=n=>{for(let i=0;i<n;i++)control.update(1/60)}
  mouse('mousedown')
  frames(4)
  mouse('mouseup')
  assert.equal(input.pressed.delete('Mouse0'),true)
  mouse('mousedown')
  mouse('mousemove',{movementX:7,movementY:0})
  frames(25)
  assert.equal(input.fire,false)
  mouse('mouseup')
  assert.equal(input.pressed.has('Mouse0'),false)
  assert.notEqual(camera.rotation.y,0)
  mouse('mousedown')
  frames(10)
  assert.ok(input.fire&&input.pressed.delete('Mouse0'))
  mouse('mousemove',{movementX:-10,movementY:0})
  frames(10)
  assert.ok(input.fire)
  mouse('mouseup')
  assert.ok(!input.fire&&!input.pressed.has('Mouse0'))
  for(const [loss,details] of [
    ['mouseout',{}],['mouseout',{relatedTarget:canvas,clientX:-1,clientY:0}],
    ['mousemove',{clientX:-31,clientY:-31}],['pointercancel',{}],['blur',{}]
  ]){
    mouse('mousedown')
    frames(12)
    const before=cancelled
    mouse(loss,details)
    frames(15)
    assert.ok(cancelled>before)
    assert.ok(!input.fire&&!input.pressed.has('Mouse0'))
    mouse('mouseup')
    assert.equal(input.pressed.has('Mouse0'),false)
  }
  state.mode='paused'
  mouse('mousedown')
  mouse('mouseup')
  assert.ok(!input.fire&&!input.pressed.has('Mouse0'))
})

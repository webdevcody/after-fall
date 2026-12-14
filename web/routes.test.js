import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, PerspectiveCamera } from 'three'
import { playerState, playerActions, equipment } from '../shared/campaign.js'
import { createPickups } from './pickup-models.js'
import { resetSupplies, supplies } from './routes.js'

function setup(types) {
  const items = createPickups(new Scene(), {
    height: () => 0,
    pickups: types.map((type,i) => ({ type, x:i*5, z:0 }))
  })
  const events = []
  const ctx = {
    state: playerState(), input: { pressed: new Set() },
    camera: new PerspectiveCamera(), visible: () => true,
    emit: (name, data) => events.push({ name, ...data })
  }
  const actions = playerActions(ctx)
  function interact(index, key, dt=.6) {
    ctx.camera.position.set(items[index].x, 1.56, .75)
    ctx.input.pressed.clear()
    if (key) ctx.input.pressed.add(key)
    ctx.state.time += dt
    actions.update(dt)
    return supplies(ctx, actions, items)
  }
  return { state:ctx.state, items, interact, ctx, events }
}

test('world pickups show current replacements, emit the collected type and restore on restart',()=>{
  const { state, items, interact, events } = setup(['scatter','carbine','sword','sledge'])
  interact(0,'KeyE')
  assert.deepEqual(state.slots,['scatter','pistol','knife'])
  interact(1,'Digit2')
  assert.match(state.prompt,/M4A1.*2.*Glock/)
  interact(1,'KeyE')
  assert.deepEqual(state.slots,['scatter','carbine','knife'])
  assert.equal(items[1].type,'pistol')
  assert.equal(items[1].mesh.visible,false)
  interact(1)
  assert.equal(items[1].displayType,'pistol')
  assert.match(state.prompt,/Glock.*2.*M4A1/)
  interact(2,'KeyE')
  interact(3,'KeyE')
  assert.deepEqual(state.slots,['scatter','carbine','sledge'])
  interact(3)
  assert.equal(items[3].displayType,'sword')
  assert.deepEqual(events.filter(e=>e.name==='pickup').map(e=>e.type),['scatter','carbine','sword','sledge'])
  resetSupplies(items,false)
  assert.ok(items.every(p => !p.mesh.visible && !p.dropped && !p.readyAt))
  assert.deepEqual(items.map(p=>p.displayType),['scatter','carbine','sword','sledge'])
})

test('only the three slot keys switch gear and nearby cases cannot bypass walls or a hold',()=>{
  const { state, interact, ctx } = setup(['ak','deagle'])
  ctx.visible=()=>false
  interact(0,'KeyE')
  assert.equal(state.prompt,'')
  ctx.visible=()=>true
  state.grabbed=true
  interact(0,'KeyE')
  assert.equal(state.prompt,'SPACE · Shove')
  assert.equal(state.slots[0],null)
  state.grabbed=false
  interact(0,'KeyE')
  interact(1,'Digit4')
  interact(1,'KeyQ')
  assert.equal(state.weapon,'ak')
  interact(1,'Digit2')
  interact(1,'Digit3')
  assert.match(state.prompt,/Desert Eagle.*2.*Glock/)
  interact(1,'KeyE')
  assert.deepEqual(state.slots,['ak','deagle','knife'])
  interact(1,undefined,43)
  assert.equal(state.prompt,'E · Desert Eagle ammo')
  assert.equal(Object.keys(equipment).length,8)
})

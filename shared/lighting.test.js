import test from 'node:test'
import assert from 'node:assert/strict'
import { faultActive, lampStrength, iris, injuryVeil } from './lighting.js'

test('shared lamp curves retain an accessible steady mode across a full wave', () => {
  assert.ok(iris.min < 1 && iris.max > 1 && iris.close > iris.open)
  let faults=0
  for(let i=0;i<45*60;i++){
    const time=i/60
    if(faultActive(time)) faults++
    assert.equal(lampStrength('fault',time)<1,faultActive(time))
    for(const mode of ['beacon','fault','normal']){
      const value=lampStrength(mode,time)
      assert.ok(value>0 && value<=1)
      assert.equal(lampStrength(mode,time,true),1)
    }
  }
  assert.ok(faults>0 && faults<45*60)
})

test('wound tint responds smoothly, persists while injured and clears with recovery',()=>{
  const state={mode:'playing',health:83}
  const first=injuryVeil(0,state,1/60)
  assert.ok(first>0 && first<.2)
  assert.ok(injuryVeil(0,state,1/60,true)<first)
  const held=injuryVeil(first,state,5)
  assert.ok(held>first)
  assert.equal(injuryVeil(held,state,8),held)
  state.health=19
  const severe=injuryVeil(held,state,1)
  assert.ok(severe>held && severe<1)
  state.mode='paused'
  state.health=100
  assert.equal(injuryVeil(severe,state,1),severe)
  state.teamSize=2
  const healing=injuryVeil(severe,state,1/60)
  assert.ok(healing>0 && healing<severe)
  assert.equal(injuryVeil(healing,state,4),0)
  assert.equal(injuryVeil(severe,{mode:'menu'},1/60),0)
})

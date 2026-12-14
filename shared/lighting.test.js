import test from 'node:test'
import assert from 'node:assert/strict'
import { faultActive, lampStrength, iris } from './lighting.js'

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

import test from 'node:test'
import assert from 'node:assert/strict'
import {carriage,collapse} from './motion.js'

const runner=()=>({speed:5.1,running:true,grounded:true,exertion:1,breathPhase:1})

test('even a fast turn under sprint and repeated hits keeps the horizon controllable',()=>{
  for(const fps of [16,30,60,144]){
    const rig=carriage(),s=runner()
    for(let i=0;i<fps*4;i++){
      if(i%fps===0)rig.event('hurt')
      if(i%fps===4)rig.event('land')
      const offset=rig.update(s,1/fps,1000,-1)
      assert.ok(Math.abs(s.roll)<.18&&Math.abs(offset.pitch)<.09&&Math.abs(offset.height)<.13)
    }
    s.speed=0
    s.exertion=s.breathPhase=0
    for(let i=0;i<fps*2;i++)rig.update(s,1/fps,0,0)
    assert.ok(Math.abs(s.roll)<.0001)
  }
})

test('fall ends above the local floor regardless of player height',()=>{
  for(const height of [.94,1.57,2.4]){
    const start={y:3+height,pitch:-.24,roll:.01}
    assert.deepEqual(collapse(start,3,0,false),start)
    for(let i=0;i<=120;i++){
      const pose=collapse(start,3,i/60,false)
      assert.ok(pose.y>3.17&&pose.y<=start.y)
    }
    const end=collapse(start,3,2,false)
    assert.ok(Math.abs(end.y-3.24)<.001&&Math.abs(end.roll+1.21)<.001)
  }
})

test('reduced motion suppresses step, hit and death offsets',()=>{
  const rig=carriage(),s={...runner(),reducedMotion:true}
  rig.event('grab')
  const offset=rig.update(s,1/30,-2,1)
  assert.ok(!s.roll&&!offset.pitch&&!offset.height)
  const start={y:1.3,pitch:.27,roll:0}
  assert.deepEqual(collapse(start,0,1,true),start)
})

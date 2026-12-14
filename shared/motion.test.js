import test from 'node:test'
import assert from 'node:assert/strict'
import {carriage,collapse,focusPitch,cameraEye} from './motion.js'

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

test('alternating shoulder arcs bank the horizon without deflecting the view',()=>{
  const sample=(swingSway,reducedMotion=false)=>{
    const s={...runner(),swingSway,swingDrive:1,swingImpact:.5,reducedMotion}
    const offset=carriage().update(s,1/60,0,0)
    return {offset,roll:s.roll}
  }
  const rest=sample(0),left=sample(-1),right=sample(1)
  assert.deepEqual(rest.offset,left.offset)
  assert.deepEqual(rest.offset,right.offset)
  assert.ok(left.roll<rest.roll&&rest.roll<right.roll)
  assert.ok(Math.abs(right.roll-left.roll)<.08)
  assert.ok(!sample(1,true).roll)
})

test('ankle holds frame a low attacker and return smoothly unless the player intervenes',()=>{
  for(const fps of [16,60,144]){
    const track=focusPitch()
    let pitch=.07
    for(let i=0;i<fps;i++)pitch=track(pitch,1/fps,true,-1.24,.54)
    assert.ok(pitch< -1&&pitch> -1.26)
    for(let i=0;i<fps*2;i++)pitch=track(pitch,1/fps,false,null,0)
    assert.ok(Math.abs(pitch-.07)<.001)
    pitch=track(pitch,1/fps,true,-1.24,.54)
    assert.equal(track(pitch,1/fps,false,null,0,true),pitch)
    assert.equal(track(pitch,1/fps,false,null,0),pitch)
    for(let i=0;i<fps;i++)pitch=track(pitch,1/fps,false,-1.24,.54)
    assert.ok(pitch>-.60)
  }
})

test('pin camera settles at face level and returns to the selected posture at different frame rates',()=>{
  for(const fps of [15,30,60,120]){
    for(const crouching of [true,false]){
      const origin=crouching?.94:1.57
      let eye=origin
      for(let i=0;i<fps/3;i++){
        const next=cameraEye(eye,{pinned:true,crouching},1/fps)
        assert.ok(next>=.60&&next<=eye)
        eye=next
      }
      assert.ok(Math.abs(eye-.60)<.002)
      for(let i=0;i<fps;i++)eye=cameraEye(eye,{pinned:false,crouching},1/fps)
      assert.ok(Math.abs(eye-origin)<.001)
    }
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {carriage,collapse,focusPitch,cameraEye} from './motion.js'
import {handMotion} from './hand-motion.js'
import {shotPose} from './hold-motion.js'
import {equipment,playerState,playerActions} from './campaign.js'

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

test('long-prop focus banks briefly and returns level without shifting the center ray',()=>{
  for(const fps of [15,30,60,144])for(const weapon of ['carbine','ak','scatter']){
    const rig=carriage(),reference=carriage()
    const s={...runner(),weapon,speed:0,running:false,breathPhase:0,mode:'playing'}
    let entering=0,leaving=0
    for(let i=0;i<fps*2;i++){
      s.aiming=i<fps
      const shift=rig.update(s,1/fps,0,0)
      const baseline=reference.update({...s,weapon:'pistol'},1/fps,0,0)
      assert.deepEqual(shift,baseline)
      if(s.aiming)entering=Math.max(entering,-s.roll)
      else leaving=Math.max(leaving,s.roll)
      if(i%fps===fps-1){
        assert.equal(s.roll,0)
        assert.equal(s.shoulderRise,0)
      }
    }
    assert.ok(entering>.014&&entering<.016)
    assert.ok(leaving>.008&&leaving<.01)
  }
})

test('interrupted focus cannot accumulate motion or leak through a pause, pin or reduced motion',()=>{
  const rig=carriage()
  const s={...runner(),weapon:'carbine',speed:0,running:false,mode:'playing'}
  const hands=handMotion({camera:{rotation:{x:0,y:0}},state:s})
  const step=dt=>{
    rig.update(s,dt,0,0)
    return hands.update(dt)
  }
  for(let i=0;i<800;i++){
    s.aiming=i%7<3
    const out=step(i%11===4?.063:1/90)
    assert.ok(Math.abs(s.roll)<.016)
    assert.ok(Math.abs(s.shoulderRise)<2.25&&Math.abs(out.y)<3)
  }
  for(const block of [{mode:'paused'},{grabbed:true,pinned:true},{reducedMotion:true},
    {weapon:'pistol'},{weapon:'knife'},{reloading:true}]){
    Object.assign(s,{mode:'playing',weapon:'carbine',grabbed:false,pinned:false,
      reducedMotion:false,reloading:false,aiming:false})
    for(let i=0;i<60;i++)step(1/60)
    s.aiming=true
    step(1/18)
    assert.ok(s.roll<-.014&&s.shoulderRise>2)
    Object.assign(s,block)
    step(1/60)
    assert.equal(s.roll,0)
    assert.equal(s.shoulderRise,0)
  }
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

test('a planted stride keeps a weighted but bounded horizon at speed and stops with actual travel',()=>{
  for(const fps of [15,30,60,144]){
    const rig=carriage(),s={...runner(),moving:true}
    const roll=[],eye=[]
    for(let i=0;i<fps*3;i++){
      const shift=rig.update(s,1/fps,0,0)
      if(i<fps)continue
      roll.push(s.roll)
      eye.push(shift.height)
    }
    const span=values=>Math.max(...values)-Math.min(...values)
    assert.ok(span(roll)>.022&&span(roll)<.032)
    assert.ok(span(eye)>.043&&span(eye)<.057)
    const phase=s.stridePhase
    s.moving=false
    for(let i=0;i<fps;i++)rig.update(s,1/fps,0,0)
    assert.equal(s.stridePhase,phase)
    assert.ok(s.strideWeight<.0001&&Math.abs(s.roll)<.0001)
    Object.assign(s,{moving:true,grabbed:true,pinned:true})
    rig.update(s,1/fps,0,1)
    assert.equal(s.stridePhase,phase)
  }
})

test('rapid actions recover before the next center sample at every refresh rate',()=>{
  for(const weapon of ['pistol','deagle','ak','carbine','scatter']){
    for(const fps of [15,30,60,144])for(const aim of [false,true]){
      const s={...playerState(),weapon,aiming:aim}
      s.inventory[weapon]={...equipment[weapon],ammo:6}
      const rig=carriage(),dt=1/fps
      let events=0,at=-1,offset,peak=0,lift=0
      const actions=playerActions({
        state:s,input:{pressed:new Set(),fire:true,aim},
        emit(name){if(name==='shot'){at=s.time;rig.event(name)}},
        survivors:{attack(){
          events++
          assert.equal(offset.pitch,0)
          assert.equal(s.shotLift,0)
        }}
      })
      for(let i=0;i<fps;i++)rig.update(s,dt,0,0)
      for(let i=0;i<fps*5&&events<5;i++){
        s.time+=dt
        offset=rig.update(s,dt,0,0)
        assert.equal(s.roll,0)
        const age=s.time-at
        const pose=shotPose(weapon,age,+aim,false)
        const quiet=shotPose(weapon,age,+aim,true)
        assert.ok(Math.abs(quiet.pitch)<=.29*Math.abs(pose.pitch))
        assert.ok(Math.abs(quiet.z)<=.29*Math.abs(pose.z))
        assert.ok(Math.abs(pose.pitch)<.075)
        if(pose.z>1)assert.ok(pose.z>5*Math.abs(pose.y))
        if(age>=equipment[weapon].cadence)assert.deepEqual(pose,{pitch:0,y:0,z:0})
        peak=Math.max(peak,pose.z)
        lift=Math.max(lift,s.shotLift)
        actions.update(dt)
      }
      assert.equal(events,5)
      assert.ok(peak>1&&peak<8.3&&lift>.0001&&lift<.0043,weapon+' at '+fps)
      s.reducedMotion=true
      assert.equal(rig.update(s,dt,0,0).pitch,0)
      assert.equal(s.shotLift,0)
    }
  }
})

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Euler,Quaternion,Vector3,MathUtils} from 'three'
import {playerActions,playerState} from '../../shared/campaign.js'
import {pose} from './pose.js'

const poses=JSON.parse(readFileSync(new URL('./poses.json',import.meta.url),'utf8'))
function sample(id='pistol'){
  return {time:2,moving:false,running:false,crouching:false,grabbed:false,aiming:false,
    weapon:id,shotAt:-100,swingAt:-100,reloadAt:-100,shoveAt:-100,weaponAt:-100}
}

function attachment(frame){
  const {feetPosition:p,rotation:r}=frame
  const rotation=new Quaternion().setFromEuler(new Euler(r.pitch*MathUtils.DEG2RAD,
    r.yaw*MathUtils.DEG2RAD,r.roll*MathUtils.DEG2RAD,'YXZ'))
  const b=poses[frame.id]
  return v=>v.sub(new Vector3(b.x,b.y,-b.depth)).applyQuaternion(rotation)
    .add(new Vector3(p.x,p.y,-p.depth))
}

function palm(frame,x,y,z){
  const base=poses[frame.id]
  const point=new Vector3(x,y,z)
  if(base.pivot)point.applyQuaternion(new Quaternion(...base.orientation)).add(new Vector3(...base.pivot))
  return attachment(frame)(point)
}

test('native sleeves stay attached across changes in grip, zoom, tilt and reload',()=>{
  for(const id of ['pistol','carbine','scatter','knife']){
    const s=sample(id)
    s.reloadDuration=1.65
    let reach=0
    for(let i=0;i<250;i++){
      s.time+=1/60
      s.moving=i<150
      s.running=i<35
      s.aiming=i>=35&&i<90&&id!=='knife'
      s.inertia={activity:1,alert:.62,low:Math.max(0,1-i/20),roll:.1*Math.sin(i*.31),
        x:6.5*Math.sin(i*.1),y:3*Math.cos(i*.13),z:2*Math.sin(i*.37)}
      if(i===90)s.reloadAt=s.swingAt=s.shotAt=s.time
      s.reloading=id!=='knife'&&i>=90&&i<189
      const f=pose(poses,s,1/60)
      const off=f.free||f.support
      assert.equal(off.id,id==='knife'?'free':'support')
      assert.equal(f.focus,f.right.focus)
      assert.equal(off.focus,f.left.focus)
      const left=palm(off,-.03,-.0047,.0716)
      const right=palm(f,.03,id==='knife'?-.0047:-.0736,.0716)
      assert.ok(left.distanceTo(attachment(f.left)(new Vector3()))<1e-8,id)
      assert.ok(right.distanceTo(attachment(f.right)(new Vector3()))<1e-8,id)
      if(s.reloading)reach=Math.max(reach,left.distanceTo(right))
    }
    if(id!=='knife')assert.ok(reach>.16,id)
  }
})

test('all three native knife motions cross the optical center at contact and recover',()=>{
  const s=sample('knife')
  const initial=pose(poses,s,.01)
  const start=palm(initial,0,0,0)
  const distances=[.179,.1645,.1722]
  for(let i=0;i<distances.length;i++){
    s.swingAt=s.time
    s.time+=.19
    s.hitAt=s.time
    const f=pose(poses,s,.19)
    assert.equal(s.pose.combo,i)
    const center=palm(f,0,distances[i],0)
    assert.ok(Math.hypot(center.x,center.y)<1e-7)
    s.time+=.04
    const hit=pose(poses,s,.04)
    assert.ok(s.swingImpact>.5)
    const miss=pose(poses,{...s,pose:{...s.pose},hitAt:-100},0)
    assert.ok(palm(hit,0,0,0).distanceTo(palm(miss,0,0,0))>.01)
    s.time+=.4
    const rest=pose(poses,s,.4)
    assert.ok(palm(rest,0,0,0).distanceTo(start)<1e-8)
    assert.ok(Math.abs(s.swingImpact)<1e-8)
  }
})

test('native contact frame survives ticks that step past the animation key',()=>{
  for(const rate of [12,24,30,60,120]){
    const s={...playerState(),...sample('knife'),hitAt:-100}
    const actions=playerActions({
      state:s,input:{fire:true,pressed:new Set()},
      survivors:{attack(){s.hitAt=s.time}},
      emit(name){if(name==='swing')s.swingAt=s.time}
    })
    let contacts=0
    for(let i=0;i<1.6*rate;i++){
      s.time+=1/rate
      actions.update(1/rate)
      const frame=pose(poses,s,1/rate)
      if(s.hitAt!==s.time)continue
      const point=palm(frame,0,[.179,.1645,.1722][contacts++],0)
      assert.ok(Math.hypot(point.x,point.y)<1e-7,rate+' Hz')
    }
    assert.equal(contacts,3)
  }
})

test('native motion, zoom and return keep the original center projection',()=>{
  for(const id of ['pistol','carbine','scatter']){
    const s=sample(id)
    const base=poses[id]
    const pivot=new Vector3(...base.pivot)
    const q=new Quaternion(...base.orientation)
    const offset=(y,z)=>new Vector3(0,y,z).applyQuaternion(q).add(pivot)
    for(let i=0;i<204;i++){
      s.time+=1/60
      s.moving=i>12
      s.running=i>20&&i<46
      s.aiming=i>=50&&i<140
      s.crouching=i>80
      const frame=pose(poses,s,1/60)
      assert.equal(frame.id,id)
      assert.equal(frame.feetPosition.attach,'camera')
      const transform=attachment(frame)
      const front=transform(offset(0,-.15)),back=transform(offset(0,.032))
      assert.ok(Math.abs(front.x*back.y-front.y*back.x)<1e-8,id)
      if(i>122&&i<140){
        const markers=id==='pistol'?[offset(.0209,.0356),offset(.0225,-.143)]:
          [offset(id==='scatter'?.0535:.0642,.026)]
        for(const v of markers){
          const marker=transform(v)
          assert.ok(Math.hypot(marker.x,marker.y)<1e-7,id)
        }
      }
    }
  }
})

test('each native pose is finite and recovers after the matching animation',()=>{
  for(const id of ['pistol','carbine','scatter','knife']){
    const s=sample(id)
    const frame=()=>{s.time+=.01;return pose(poses,s,.01)}
    const rest=frame()
    if(id==='knife')s.swingAt=s.time
    else s.shotAt=s.time
    let peak=0
    for(let i=0;i<95;i++){
      const f=frame()
      assert.ok(Object.values(f.rotation).every(Number.isFinite))
      peak=Math.max(peak,Math.abs(f.rotation.roll),Math.abs(f.rotation.pitch))
    }
    assert.ok(peak>1)
    assert.ok(Math.abs(frame().feetPosition.y-rest.feetPosition.y)<.005)
    s.reloading=id!=='knife'
    s.reloadAt=s.time
    s.reloadDuration=2.1
    for(let i=0;i<70;i++)frame()
    if(s.reloading)assert.ok(Math.abs(frame().rotation.roll)>10)
    s.grabbed=true
    s.reloading=false
    for(let i=0;i<14;i++)frame()
    const brace=frame()
    assert.equal(brace.id,'shove')
    s.grabbed=false
    s.shoveAt=s.time
    for(let i=0;i<14;i++)frame()
    const push=frame()
    assert.equal(push.id,'shove')
    assert.ok(push.feetPosition.depth>brace.feetPosition.depth+.13)
    for(let i=0;i<33;i++)frame()
    assert.equal(frame().id,id)
    s.weapon=id==='knife'?'carbine':'knife'
    s.weaponAt=s.time
    assert.equal(frame().id,id)
    for(let i=0;i<12;i++)frame()
    const low=frame()
    assert.equal(low.id,s.weapon)
    assert.ok(low.feetPosition.y<-.9)
    for(let i=0;i<16;i++)frame()
    assert.equal(frame().id,s.weapon)
  }
})

test('every baked attachment retains its measured bottom-center anchor and embedded maps',()=>{
  for(const [id,spec] of Object.entries(poses)){
    const data=readFileSync(new URL('./'+id+'.glb',import.meta.url))
    assert.equal(data.toString('ascii',0,4),'glTF')
    assert.equal(data.readUInt32LE(4),2)
    assert.equal(data.readUInt32LE(8),data.length)
    const gltf=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)))
    const surfaces=gltf.meshes.flatMap(m=>m.primitives)
    const positions=surfaces.map(p=>gltf.accessors[p.attributes.POSITION])
    const low=[0,1,2].map(i=>Math.min(...positions.map(p=>p.min[i])))
    const high=[0,1,2].map(i=>Math.max(...positions.map(p=>p.max[i])))
    assert.ok(Math.abs(high[0]+low[0])+Math.abs(low[1])+Math.abs(low[2]+high[2])<1e-5,id)
    assert.ok(Math.abs(spec.width-high[0]+low[0])+Math.abs(spec.height-high[1])<1e-5,id)
    assert.ok((gltf.images||[]).every(i=>Number.isInteger(i.bufferView)),id)
    assert.ok(surfaces.length<10,id)
  }
})

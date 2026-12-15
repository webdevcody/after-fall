import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Euler,Quaternion,Vector3,MathUtils} from 'three'
import {equipment,isMelee,playerActions,playerState,swapDuration} from '../../shared/campaign.js'
import {cradleWrist,cupped} from '../../shared/hold-motion.js'
import {pose} from './pose.js'
import {insertBits,insertCenter} from '../../shared/reload-motion.js'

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
  for(const id of Object.keys(equipment)){
    const s=sample(id)
    s.reloadDuration=1.65
    let reach=0
    for(let i=0;i<250;i++){
      s.time+=1/60
      s.moving=i<150
      s.running=i<35
      s.aiming=i>=35&&i<90&&!isMelee(id)
      s.inertia={activity:1,alert:.62,low:Math.max(0,1-i/20),roll:.1*Math.sin(i*.31),
        x:6.5*Math.sin(i*.1),y:3*Math.cos(i*.13),z:2*Math.sin(i*.37)}
      if(i===90)s.reloadAt=s.swingAt=s.shotAt=s.time
      s.reloading=!isMelee(id)&&i>=90&&i<189
      const f=pose(poses,s,1/60)
      const off=f.free||f.support||f.cradle
      assert.equal(off.id,cupped(id)?'cradle':isMelee(id)&&id!=='sledge'?'free':'support')
      assert.equal(f.focus,f.right.focus)
      assert.equal(off.focus,f.left.focus)
      const left=cupped(id)?palm(off,...cradleWrist.map(x=>x*.01)):palm(off,-.03,-.0047,.0716)
      const right=palm(f,.03,isMelee(id)?-.0047:-.0736,.0716)
      assert.ok(left.distanceTo(attachment(f.left)(new Vector3()))<1e-8,id)
      assert.ok(right.distanceTo(attachment(f.right)(new Vector3()))<1e-8,id)
      if(s.reloading)reach=Math.max(reach,left.distanceTo(right))
    }
    if(!isMelee(id))assert.ok(reach>.16,id)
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
  for(const id of ['pistol','carbine','scatter','ak','deagle']){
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
        const markers=id==='pistol'||id==='deagle'?[offset(.0209,.0356),offset(.0225,-.143)]:
          [offset(id==='scatter'?.0349:id==='ak'?.0379:.0515,.026)]
        for(const v of markers){
          const marker=transform(v)
          assert.ok(Math.hypot(marker.x,marker.y)<1e-7,id)
        }
      }
    }
  }
})

test('native quick switch keeps the painted face below the horizon and returns after focus',()=>{
  for(const id of ['carbine','ak','scatter','pistol','deagle']){
    const s=sample(id)
    const height={carbine:.0515,ak:.0379,scatter:.0349}[id]
    s.weaponAt=s.time
    function projected(steps){
      let frame
      for(let i=0;i<steps;i++){
        s.time+=1/60
        frame=pose(poses,s,1/60)
      }
      const point=palm(frame,0,height??.0209,height?.026:.0356)
      return .5+.5*point.y/point.z/Math.tan(poses[id].fov*Math.PI/360)
    }
    const ready=projected(42)
    assert.ok(ready>.58&&ready<.71,id+' after switch '+ready)
    s.running=s.moving=true
    const sprint=projected(36)
    assert.ok(sprint>ready+.04&&sprint<.8,id+' sprint '+sprint)
    s.running=s.moving=false
    s.aiming=true
    assert.ok(Math.abs(projected(70)-.5)<1e-6)
    s.aiming=false
    assert.ok(Math.abs(projected(70)-ready)<1e-6)
  }
})

test('each native pose is finite and recovers after the matching animation',()=>{
  for(const id of Object.keys(equipment)){
    const s=sample(id)
    const frame=()=>{s.time+=.01;return pose(poses,s,.01)}
    const rest=frame()
    if(isMelee(id))s.swingAt=s.time
    else s.shotAt=s.time
    let peak=0
    for(let i=0;i<124;i++){
      const f=frame()
      assert.ok(Object.values(f.rotation).every(Number.isFinite))
      peak=Math.max(peak,Math.abs(f.rotation.roll),Math.abs(f.rotation.pitch))
    }
    assert.ok(peak>1)
    assert.ok(Math.abs(frame().feetPosition.y-rest.feetPosition.y)<.005)
    s.reloading=!isMelee(id)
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
    for(let i=0;i<Math.floor(swapDuration*50)-2;i++)frame()
    const low=frame()
    assert.equal(low.id,s.weapon)
    assert.ok(low.feetPosition.y<-.83,id+' dropped to '+low.feetPosition.y)
    for(let i=0;i<Math.ceil(swapDuration*50);i++)frame()
    assert.equal(frame().id,s.weapon)
  }
})

test('every baked attachment retains its measured bottom-center anchor and embedded maps',()=>{
  for(const [id,spec] of Object.entries(poses)){
    const data=readFileSync(new URL('./'+id+'.glb',import.meta.url))
    assert.equal(data.toString('ascii',0,4),'glTF')
    assert.equal(data.readUInt32LE(4),2)
    assert.equal(data.readUInt32LE(8),data.length)
    assert.ok(data.length<3_000_000,id)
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

test('long silhouettes align at contact and keep the second wrist anchored during recoil',()=>{
  for(const id of ['sword','sledge']){
    const {cadence,contact}=equipment[id]
    const s=sample(id)
    const rest=palm(pose(poses,s,.01),0,0,0)
    for(let i=0;i<3;i++){
      s.swingAt=s.time
      s.time+=contact+.036
      s.hitAt=s.time
      const contactPose=pose(poses,s,.036)
      assert.equal(s.pose.combo,i)
      const point=palm(contactPose,0,id==='sword'?.435:.467,0)
      assert.ok(Math.hypot(point.x,point.y)<1e-7,id)
      for(let j=0;j<48;j++){
        s.time=s.swingAt+contact+(j+1)/48*(cadence-contact)
        const frame=pose(poses,s,.01)
        if(id==='sledge'){
          const separation=palm(frame.support,0,0,0).distanceTo(palm(frame,0,0,0))
          assert.ok(separation>.139&&separation<.24)
        }else assert.equal(frame.free.id,'free')
        if(j===47)assert.ok(palm(frame,0,0,0).distanceTo(rest)<1e-7)
      }
    }
  }
})

test('native painted pieces follow the palm and remain host-selected across missed frames',()=>{
  for(const [id,bit] of Object.entries(insertBits)){
    const s=sample(id)
    Object.assign(s,{moving:true,ammo:11,reserve:48,reloadDuration:equipment[id].reload})
    const [x,y,z]=insertCenter[id].map(n=>n*.01)
    const distance=(frame,part)=>attachment(part)(new Vector3()).distanceTo(palm(frame,x,y-.0689,z))
    const step=()=>pose(poses,s,1/60)
    let f=step()
    assert.ok(f.insert&&!f.alternate&&distance(f,f.insert)<1e-7)
    s.reloadAt=s.time
    s.reloading=true
    s.time+=.414*s.reloadDuration
    f=step()
    assert.ok(f.insert&&f.alternate)
    assert.ok(distance(f,f.insert)>.19&&distance(f,f.alternate)>.10)
    // An entire completion and subsequent action can happen between
    // snapshots. Neither a count change nor elapsed time decides a finish.
    s.time+=1.5*s.reloadDuration
    s.reloading=false
    s.reserve=71
    s.insertMask=bit
    f=step()
    assert.ok(!f.insert&&f.alternate&&distance(f,f.alternate)<1e-7)
    s.reloadAt=s.time
    s.reloading=true
    s.time+=.41*s.reloadDuration
    f=step()
    assert.ok(f.insert&&f.alternate&&distance(f,f.alternate)>distance(f,f.insert))
    s.reloading=false
    s.ammo=12
    s.reserve=20
    f=step()
    assert.ok(!f.insert&&f.alternate&&distance(f,f.alternate)<1e-7)
    s.pose={}
    f=step()
    assert.ok(!f.insert&&f.alternate&&distance(f,f.alternate)<1e-7)
    s.insertMask=0
    f=step()
    assert.ok(f.insert&&!f.alternate&&distance(f,f.insert)<1e-7)
  }
})

test('three consecutive native sword contacts match the simulation on both misses and hits',()=>{
  for(const rate of [12,24,30,60,120])for(const fold of [0,1]){
    const s={...playerState(),...sample('sword'),hitAt:-100}
    const input={fire:true,pressed:new Set()}
    let starts=0,contacts=0,passes=0,cross=false
    const actions=playerActions({state:s,input,
      survivors:{attack(){
        cross=true
        if(++contacts!==2)s.hitAt=s.time
      }},
      emit(name){
        if(name!=='swing')return
        s.swingAt=s.time
        if(++starts===3)input.fire=false
      }
    })
    for(let i=0;i<rate*2.85;i++){
      s.time+=1/rate
      actions.update(1/rate)
      const frame=pose(poses,s,1/rate,fold)
      const point=palm(frame,0,.435,0)
      const centered=Math.hypot(point.x,point.y)<1e-7
      if(centered)passes++
      if(cross){
        assert.ok(centered,rate+' Hz missed center at '+contacts)
        assert.equal(s.pose.combo,contacts-1)
      }
      cross=false
    }
    assert.deepEqual([starts,contacts,passes],[3,3,3])
    assert.ok(Math.abs(s.swingSway)+s.swingDrive+s.swingImpact<1e-6)
  }
})

test('native kick compresses both hands toward the eye and recovers without lateral drift',()=>{
  for(const id of ['pistol','deagle','ak','carbine','scatter']){
    for(const aiming of [false,true]){
      const s=sample(id)
      s.aiming=aiming
      const at=age=>{
        s.time=s.shotAt+age
        const f=pose(poses,s,1/60)
        return [palm(f,0,0,0),attachment(f.right)(new Vector3()),attachment(f.left)(new Vector3())]
      }
      s.shotAt=s.time
      for(let i=0;i<90;i++)pose(poses,s,1/60)
      const start=at(0),peak=at(.03),rest=at(equipment[id].cadence)
      const push=peak[0].clone().sub(start[0])
      assert.ok(push.z>.035&&push.z<.085,id+' depth '+push.z)
      assert.ok(Math.abs(push.x)<1e-7&&Math.abs(push.y)<.1*push.z)
      for(let i=0;i<3;i++){
        assert.ok(peak[i].z-start[i].z>.72*push.z,id+' hand left behind')
        assert.ok(start[i].distanceTo(rest[i])<1e-7,id+' incomplete return')
      }
      s.reducedMotion=true
      s.shotAt=s.time
      const reduced=at(.03)
      assert.ok(reduced[0].z-start[0].z<.31*push.z)
    }
  }
})

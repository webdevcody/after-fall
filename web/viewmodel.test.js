import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createViewmodel} from './viewmodel.js'
import {playerState,equipment} from '../shared/campaign.js'
import {createPickupModel} from '../shared/models/arena-models.js'
import {handMotion} from '../shared/hand-motion.js'

// Exercise the actual model and camera in Node. Only painting texture pixels
// and submitting GL calls are skipped.
function fixture(t,weapon='pistol',survivors) {
  const noop=()=>{}
  const gradient=()=>({addColorStop:noop})
  const paint={createLinearGradient:gradient,createRadialGradient:gradient,
    fillRect:noop,clearRect:noop,fillText:noop,translate:noop,rotate:noop,
    save:noop,restore:noop,beginPath:noop,ellipse:noop,fill:noop,moveTo:noop,
    bezierCurveTo:noop,quadraticCurveTo:noop,resetTransform:noop,drawImage:noop}
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document')
  Object.defineProperty(globalThis,'document',{configurable:true,value:{
    createElement:()=>({getContext:()=>paint})
  }})
  t.after(()=>{
    if(previous)Object.defineProperty(globalThis,'document',previous)
    else delete globalThis.document
  })
  const camera=new T.PerspectiveCamera(68,16/9,.045,110)
  const state=playerState()
  const {capacity,reserve}=equipment[weapon]
  Object.assign(state,{weapon,ammo:capacity,capacity,reserve})
  let overlay,eye
  const renderer={compileAsync:noop,clearDepth:noop,render(scene,cam){
    overlay=scene
    eye=cam
    scene.updateMatrixWorld()
  }}
  const vm=createViewmodel({renderer,camera,state,survivors,zone:1,scene:new T.Scene()})
  t.after(()=>vm.dispose())
  vm.update(.016)
  vm.render()
  const sidearm=weapon==='pistol'
  const model=overlay.getObjectByName('First-person '+(sidearm?'sidearm':weapon))
  const halfWidth={pistol:2.195,scatter:3.955,carbine:3.085}[weapon]
  const dots=model.children.find(o=>o.material?.isMeshBasicMaterial && o.geometry.attributes.color)
  const near=new T.Box3(),far=new T.Box3()
  const points=dots.geometry.attributes.position
  for(let i=0;i<points.count;i++){
    const p=new T.Vector3().fromBufferAttribute(points,i)
    if(p.z>0&&(sidearm||p.y>10))near.expandByPoint(p)
    if(p.z<0&&sidearm)far.expandByPoint(p)
  }
  // Derive the long shell's center from the painted side panels.
  const box=new T.Box3()
  for(const mesh of model.children){
    if(!mesh.isMesh)continue
    const {position}=mesh.geometry.attributes
    for(let i=0;i<position.count;i++)if(Math.abs(Math.abs(position.getX(i))-halfWidth)<.000001){
      box.expandByPoint(new T.Vector3().fromBufferAttribute(position,i))
    }
  }
  assert.ok(!near.isEmpty()&&(!sidearm||!far.isEmpty())&&!box.isEmpty())
  const center=box.getCenter(new T.Vector3())
  const front=center.clone().setZ(box.min.z),back=center.clone().setZ(box.max.z)
  const marker=near.getCenter(new T.Vector3())
  const secondary=sidearm?far.getCenter(new T.Vector3()):marker
  function pixels(p,width,height){
    const q=p.clone().applyMatrix4(model.matrixWorld).project(eye)
    return new T.Vector2(q.x*width/2,q.y*height/2)
  }
  function frame(width,height,dt){
    camera.aspect=width/height
    camera.fov=state.aiming?52:state.running?71:68
    camera.updateProjectionMatrix()
    vm.update(dt)
    vm.render()
    assert.equal(model.visible,true)
    const a=pixels(front,width,height),b=pixels(back,width,height)
    assert.ok(a.length()<b.length(),'model extends toward the reticle')
    const miss=Math.abs(a.cross(b))/a.distanceTo(b)
    assert.ok(miss<.001,'projected line missed by '+miss+' pixels')
    return Math.max(pixels(marker,width,height).length(),pixels(secondary,width,height).length())
  }
  return {state,camera,frame,vm,overlay,model}
}

for(const id of ['pistol','scatter','carbine'])test(id+' projects toward screen center through motion and zoom',t=>{
  const {camera,state,frame,vm}=fixture(t,id)
  for(const [w,h] of [[1920,1080],[1280,960],[900,900],[660,1080],[2100,900]]){
    camera.position.set(.82,1.57,-16)
    for(let i=0;i<145;i++){
      state.aiming=i>=50&&i<125
      state.running=i>=20&&i<40
      state.moving=i>5
      state.crouching=i>75
      state.grounded=i<40||i>=55
      if(i===55)vm.event('land')
      if(i===15)vm.event('shot')
      camera.rotation.set(1.28*Math.sin(i*.068),-.015*i,0,'YXZ')
      camera.position.x+=.021
      // The rendered flash starts in line. The subsequent kick is deliberate.
      const dt=i===16?(id==='scatter'?.37:.24):1/60
      const offset=frame(w,h,dt)
      if(i>=105&&i<125)assert.ok(offset<.001,'zoom markers missed by '+offset+' pixels')
    }
  }
})

test('grabbing cancels the pose, shows two hands and restores the selected item after shove',t=>{
  const {vm,state,overlay,model}=fixture(t,'carbine')
  const left=overlay.getObjectByName('Shove left')
  const right=overlay.getObjectByName('Shove right')
  const step=n=>{for(let i=0;i<n;i++)vm.update(1/60);vm.render()}
  vm.event('reload',{duration:1.85})
  step(28)
  state.grabbed=true
  vm.event('reloadCancel')
  vm.event('grab')
  step(11)
  assert.ok(left.visible&&right.visible&&!model.visible)
  const z=left.position.z
  state.grabbed=false
  vm.event('shove')
  step(9)
  assert.ok(left.position.z<z-20&&right.position.z<z-20)
  assert.ok(left.position.x<0&&right.position.x>0)
  step(20)
  assert.ok(!left.visible&&!right.visible&&model.visible)
  vm.event('weapon',{weapon:'knife'})
  state.weapon='knife'
  step(20)
  assert.ok(!model.visible&&overlay.getObjectByName('First-person knife').visible)
})

test('world pickups are centered, small and inexpensive to draw',()=>{
  for(const id of ['scatter','carbine']){
    const model=createPickupModel(id)
    const bounds=new T.Box3().setFromObject(model)
    assert.ok(bounds.getCenter(new T.Vector3()).length()<.001)
    const size=bounds.getSize(new T.Vector3())
    assert.ok(size.z>.45&&size.z<.62&&size.z>size.y&&size.y>size.x)
    assert.equal(model.children.length,2)
    const triangles=model.children.reduce((n,m)=>n+m.geometry.attributes.position.count/3,0)
    assert.ok(triangles<800)
  }
})

test('body-mounted hands stay low until a visible threat, input or recent attack',t=>{
  let threat=null
  const {camera,vm,state,frame}=fixture(t,'scatter',{visibleThreat:()=>threat})
  const tick=n=>{for(let i=0;i<n;i++)frame(1920,1080,1/60)}
  tick(70)
  assert.ok(state.fpvRaised<.001)
  threat=new T.Vector3(0,0,-8)
  tick(19)
  assert.ok(state.fpvRaised>.98)
  threat=null
  tick(33)
  assert.ok(state.fpvRaised>.98,'brief occlusion preserves the stance')
  tick(100)
  assert.ok(state.fpvRaised<.01)
  vm.event('shot',{weapon:'scatter'})
  tick(1)
  assert.equal(state.fpvRaised,1,'first attack is immediate')
  vm.update(.4)
  tick(180)
  state.aiming=true
  camera.rotation.set(1.2,2.47,.14,'YXZ')
  tick(64)
  vm.event('pickup',{type:'ammo'})
  for(let i=0;i<32;i++)assert.ok(frame(1920,1080,1/60)<.001)
  const phase=state.breathPhase
  vm.update(0)
  assert.equal(state.breathPhase,phase)
})

test('inertia settles after a turn, tracks shared exertion and honors reduced motion',()=>{
  const camera=new T.PerspectiveCamera()
  const state={health:100,moving:true,running:true,grounded:true}
  const motion=handMotion({state,camera})
  for(let i=0;i<130;i++)motion.update(1/60)
  assert.ok(state.exertion>.97&&state.breathPhase>=0&&state.breathPhase<2*Math.PI)
  camera.rotation.y=1.2
  const inertia=motion.update(.042)
  assert.ok(inertia.x>1)
  state.reducedMotion=true
  assert.ok(Math.abs(motion.update(.01).x)<1.6)
  state.moving=state.running=false
  for(let i=0;i<190;i++)motion.update(1/30)
  assert.ok(state.exertion<.1&&Math.abs(inertia.x)<.1)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createViewmodel} from './viewmodel.js'
import {cases,caseMarks} from '../shared/case-marks.js'
import {playerActions,playerState,equipment,isMelee} from '../shared/campaign.js'
import {createPickupModel} from '../shared/models/arena-models.js'
import {handMotion} from '../shared/hand-motion.js'
import {cradleWrist,cupped} from '../shared/hold-motion.js'

// Exercise the actual model and camera in Node. Only painting texture pixels
// and submitting GL calls are skipped.
function fixture(t,weapon='pistol',survivors) {
  const noop=()=>{}
  const gradient=()=>({addColorStop:noop})
  const paint={createLinearGradient:gradient,createRadialGradient:gradient,
    fillRect:noop,clearRect:noop,fillText:noop,translate:noop,rotate:noop,
    save:noop,restore:noop,beginPath:noop,lineTo:noop,stroke:noop,ellipse:noop,fill:noop,moveTo:noop,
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
  const sidearm=weapon==='pistol'||weapon==='deagle'
  const model=overlay.getObjectByName('First-person '+(weapon==='pistol'?'sidearm':weapon))
  if(isMelee(weapon))return {state,camera,eye,vm,overlay,model}
  const halfWidth={pistol:2.195,scatter:2.67,carbine:2.76,ak:2.57,deagle:2.53}[weapon]
  const dots=model.children.find(o=>o.material?.name==='Satin paint' && o.geometry.attributes.color)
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
    if(mesh.material?.name!=='Painted exterior')continue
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
  return {state,camera,eye,frame,vm,overlay,model,marker}
}

for(const id of ['pistol','scatter','carbine','ak','deagle'])test(id+' projects toward screen center through motion and zoom',t=>{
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
      const dt=i===16?(id==='scatter'||id==='deagle'?.37:.24):1/60
      const offset=frame(w,h,dt)
      if(i>=105&&i<125)assert.ok(offset<.001,'zoom markers missed by '+offset+' pixels')
    }
  }
})

for(const id of ['ak','carbine','scatter'])test(id+' centers its whole silhouette after raising and returning from motion',t=>{
  const {state,camera,eye,frame,model}=fixture(t,id)
  // Sample the rendered shape itself, from the narrow section to the
  // broad lower edge. A centered ring alone can mask a skewed foreground.
  const contour=id==='carbine'?[12.83,15.97,18.19]:[12.42,14.49,18.29]
  const sections=[...contour,21.26,22.56,24.43,26.72].map(z=>{
    const box=new T.Box3()
    for(const mesh of model.children){
      const p=mesh.geometry?.attributes.position
      if(!p)continue
      for(let i=0;i<p.count;i++)if(Math.abs(p.getZ(i)-z)<.00001)box.expandByPoint(new T.Vector3().fromBufferAttribute(p,i))
    }
    assert.ok(!box.isEmpty())
    const center=box.getCenter(new T.Vector3())
    return [center.clone().setX(box.min.x),center.clone().setX(box.max.x)]
  })
  for(const [width,height] of [[1920,1080],[900,900],[660,1080],[2100,900]]){
    for(let i=0;i<158;i++){
      state.aiming=i>=20&&i<80||i>=105
      state.moving=i>=52
      state.running=i>=81&&i<97
      camera.rotation.set(.73*Math.sin(i*.04),.02*i,.19*Math.cos(i*.09),'YXZ')
      const marker=frame(width,height,1/60)
      if(!(i>=70&&i<80||i>=155))continue
      assert.ok(marker<.001)
      for(const [a,b] of sections){
        const left=model.localToWorld(a.clone()).project(eye)
        const right=model.localToWorld(b.clone()).project(eye)
        assert.ok(Math.abs(left.x+right.x)*width/4<.001,'asymmetric foreground')
        assert.ok(Math.abs(left.y-right.y)*height/2<.001,'rolled foreground')
      }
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

// Projection can hide a sleeve passing through the foreground. A common
// diagonal plane must separate the entire rear contour from the jacket,
// even as both shapes overlap on screen during the exchange.
function jacketClearance(model,arm){
  const normal=new T.Vector3(1,-1.2,-.89).normalize()
  const p=new T.Vector3(),matrix=new T.Matrix4()
  let limit=-Infinity
  for(const child of model.children){
    const a=child.geometry.attributes.position
    for(let i=0;i<a.count;i++)if(a.getZ(i)>=10){
      limit=Math.max(limit,p.fromBufferAttribute(a,i).dot(normal))
    }
  }
  assert.ok(Number.isFinite(limit))
  return ()=>{
    let gap=Infinity
    arm.traverse(mesh=>{
      if(!mesh.geometry)return
      matrix.copy(model.matrixWorld).invert().multiply(mesh.matrixWorld)
      const a=mesh.geometry.attributes.position
      for(let i=0;i<a.count;i++){
        const d=p.fromBufferAttribute(a,i).applyMatrix4(matrix).dot(normal)
        gap=Math.min(gap,d-limit)
      }
    })
    return gap
  }
}

for(const id of ['ak','carbine','scatter'])test(id+' keeps both rendered cuffs joined and the jacket clear throughout its action',t=>{
  const {state,vm,camera,overlay,model}=fixture(t,id)
  const object=name=>overlay.getObjectByName(name)
  const left=object('Cupped glove'),right=object('Fitted hand')
  const cuffs=[
    [left,new T.Vector3(...cradleWrist),object('Left sleeve')],
    [right,new T.Vector3(3,-.47,7.16),object('Right sleeve')]
  ]
  const clearance=jacketClearance(model,cuffs[1][2])
  const rest=left.position.clone()
  const previous=rest.clone()
  const duration=equipment[id].reload
  let excursion=0
  // Sample the much longer contact arc four times more densely so
  // the glove cannot jump between frames, even below the screen edge.
  const velocity=new T.Vector3(),delta=new T.Vector3()
  for(let n=0;n<=240*4;n++){
    const i=n/4
    camera.aspect=i<90?16/9:i<180?2/3:21/9
    camera.rotation.set(.56*Math.sin(i*.1),-.034*i,.077*Math.cos(i*.15),'YXZ')
    state.aiming=i<29||i>204
    state.crouching=i>=94&&i<155
    state.moving=i<174
    if(i===30)vm.event('shot',{weapon:id})
    if(i===60)vm.event('reload',{duration})
    if(i===210)vm.event('reloadEnd')
    vm.update(duration/576)
    vm.render()
    assert.ok(left.visible&&right.visible&&!object('Support glove').visible&&!object('Grip hand').visible)
    if(n%12===0)assert.ok(clearance()>0,'jacket overlaps rear contour at frame '+i)
    for(const [hand,point,sleeve] of cuffs){
      const wrist=hand.localToWorld(point.clone())
      const cuff=sleeve.getWorldPosition(new T.Vector3())
      assert.ok(wrist.distanceTo(cuff)<1e-8,'visible wrist separated on frame '+i)
    }
    if(i<=60||i>=204)assert.ok(rest.distanceTo(left.position)<1e-8)
    delta.subVectors(left.position,previous)
    assert.ok(delta.length()<.75,'hand skipped a frame at '+i)
    assert.ok(delta.distanceTo(velocity)<.043,'hand velocity jumped at '+i)
    velocity.copy(delta)
    excursion=Math.max(excursion,rest.distanceTo(left.position))
    previous.copy(left.position)
  }
  assert.ok(excursion>(id==='scatter'?4:14))
})

test('pin braces both palms around the center, then releases back to a fitted grip',t=>{
  const {state,vm,overlay,model}=fixture(t,'ak')
  const left=overlay.getObjectByName('Shove left')
  const right=overlay.getObjectByName('Shove right')
  const hold=overlay.getObjectByName('Cupped glove')
  const step=n=>{for(let i=0;i<n;i++)vm.update(1/60);vm.render()}
  state.grabbed=state.pinned=true
  vm.event('grab')
  step(8)
  assert.ok(left.visible&&right.visible&&!hold.visible&&!model.visible)
  assert.ok(left.position.x<-14&&right.position.x>14&&left.position.y<right.position.y)
  const brace=left.position.z
  state.grabbed=state.pinned=false
  vm.event('shove')
  step(10)
  assert.ok(left.position.z<brace-20)
  step(20)
  assert.ok(hold.visible&&model.visible&&!left.visible&&!right.visible)
})

test('world pickups are centered, small and inexpensive to draw',()=>{
  for(const id in equipment){
    const model=createPickupModel(id)
    const bounds=new T.Box3().setFromObject(model)
    assert.ok(bounds.getCenter(new T.Vector3()).length()<.001)
    const size=bounds.getSize(new T.Vector3())
    const {length,width,scale}=cases[id]
    assert.ok(size.z>.2&&size.z*scale<length&&size.x*scale<width,id)
    assert.ok(size.z>size.y&&size.z>size.x,id)
    for(const [x,y,w,h] of caseMarks(id)){
      assert.ok(Math.abs(x)+w*.5<.27&&Math.abs(y)+h*.5<.4,id)
    }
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
  assert.ok(state.fpvRaised>.12&&state.fpvRaised<.38,'respond immediately without teleporting')
  const first=state.fpvRaised
  vm.update(1/60)
  assert.ok(state.fpvRaised>first&&state.fpvRaised<.8)
  for(let i=0;i<4;i++)vm.update(1/60)
  assert.ok(state.fpvRaised>.98)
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

for(const id of ['carbine','ak','scatter','pistol','deagle'])test(id+' keeps the street clear after quick switch, in stride and after a shot',t=>{
  const {vm,model,marker,eye,overlay,state}=fixture(t,id,{visibleThreat:()=>null})
  const grip=overlay.getObjectByName(cupped(id)?'Fitted hand':'Grip hand')
  const point=new T.Vector3()
  function tick(n){
    for(let i=0;i<n;i++)vm.update(1/60)
    vm.render()
  }
  function check(running=false){
    // Sample the actual painted face and visible extent of the mesh.
    // A low pivot alone need not keep the horizon free.
    point.copy(marker).applyMatrix4(model.matrixWorld).project(eye)
    const down=.5-point.y*.5
    assert.ok(down>(running?.66:.58)&&down<(running?.80:.71),id+' face '+down)
    assert.ok(point.x>.12&&point.x<.57,'right of center')
    let top=1,inFrame=0,total=0
    for(const group of [model,grip])group.traverseVisible(mesh=>{
      const a=mesh.geometry?.attributes.position
      if(!a)return
      for(let i=0;i<a.count;i++){
        point.fromBufferAttribute(a,i).applyMatrix4(mesh.matrixWorld).project(eye)
        if(group===grip)total++
        if(Math.abs(point.z)>1||Math.abs(point.x)>1)continue
        if(group===model)top=Math.min(top,.5-point.y*.5)
        else if(Math.abs(point.y)<=1)inFrame++
      }
    })
    assert.ok(top>.516&&top<.69,id+' upper edge '+top)
    assert.ok(inFrame>total*(running?.16:.57),id+' glove in frame '+inFrame+'/'+total)
  }
  for(const reduced of [false,true]){
    state.reducedMotion=reduced
    vm.event('weapon',{weapon:id})
    tick(42) // the raised hold 700 ms after Q
    assert.ok(state.fpvRaised>.99)
    check()
    state.moving=state.running=true
    tick(36)
    check(true)
    state.moving=state.running=false
    vm.event('shot',{weapon:id})
    tick(42)
    check()
    tick(162)
    assert.ok(state.fpvRaised<.01,'returns to quiet exploration')
  }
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

for(const id of ['knife','sword','sledge'])test(id+' has three distinct arcs with a centered contact and recovery',t=>{
  const {state,eye,vm,model,overlay}=fixture(t,id)
  const {cadence,contact}=equipment[id]
  const rest=model.parent.position.clone()
  const support=overlay.getObjectByName('Support glove')
  const hand=overlay.getObjectByName('Counterbalance hand')
  assert.equal(support.visible,id==='sledge')
  assert.equal(hand.visible,id!=='sledge')
  const lead=new Set()
  for(let i=0;i<3;i++){
    vm.event('swing',{weapon:id,duration:cadence})
    vm.update(.01)
    vm.update(contact*.71)
    lead.add(Math.round(model.parent.rotation.z*10))
    vm.event('hit',{weapon:id})
    vm.update(contact*.31)
    vm.render()
    const reach=id==='knife'?[17.9,16.45,17.22][i]:id==='sledge'?46.7:43.5
    const center=model.localToWorld(new T.Vector3(0,reach,0)).project(eye)
    assert.ok(Math.hypot(center.x,center.y)<1e-7,id)
    vm.update(.056)
    assert.ok(state.swingImpact>.5)
    vm.update(cadence-contact-.055)
    assert.ok(Math.abs(model.parent.position.y-rest.y)<1)
    assert.ok(state.swingImpact<.001&&state.swingDrive<.001)
  }
  assert.equal(lead.size,3)
})

test('the heavy head stays clear of the center at rest and within the frame while lifting',t=>{
  const {eye,model,vm}=fixture(t,'sledge')
  const head=()=>model.localToWorld(new T.Vector3(0,46.7,0)).project(eye)
  assert.ok(head().x>.16)
  vm.event('swing',{weapon:'sledge',duration:equipment.sledge.cadence})
  for(let i=0;i<28;i++){
    vm.update(1/60)
    vm.render()
    const p=head()
    assert.ok(Math.abs(p.y)<.8&&Math.abs(p.x)<.9)
    for(const x of [-13.7,13.7])for(const z of [-5.38,5.38]){
      const top=model.localToWorld(new T.Vector3(x,52.06,z)).project(eye)
      assert.ok(top.y<.98,'windup edge '+top.y)
    }
  }
})

for(const id of ['ak','carbine','scatter','pistol','deagle'])test(id+' shows two separate solids, an empty seat and a persistent replacement',t=>{
  const {state,vm,overlay,eye}=fixture(t,id)
  const old=overlay.getObjectByName(id+'-insert')
  const fresh=overlay.getObjectByName(id+'-insert-alt')
  const palm=overlay.getObjectByName(id==='pistol'||id==='deagle'?'Support glove':'Cupped glove')
  assert.notEqual(old.children[0].geometry,fresh.children[0].geometry)
  const seat=old.position.clone()
  const duration=equipment[id].reload
  const frame=dt=>{vm.update(dt);vm.render()}
  const enter=()=>{
    state.reloading=true
    vm.event('reload',{weapon:id,duration})
    frame(.001)
  }
  assert.ok(old.visible&&!fresh.visible)
  enter()
  frame(duration*.21)
  assert.ok(old.position.distanceTo(seat)>0)
  assert.ok(old.position.distanceTo(palm.position)<3.5)
  frame(duration*.10)
  assert.ok(old.visible&&!fresh.visible&&old.position.distanceTo(seat)>14)
  frame(duration*.095)
  assert.ok(old.visible&&fresh.visible)
  const screen=p=>p.getWorldPosition(new T.Vector3()).project(eye)
  const a=screen(old),b=screen(fresh)
  for(const p of [a,b])assert.ok(Math.abs(p.x)<1&&Math.abs(p.y)<1,'shape outside player view')
  assert.ok(a.x+.16<b.x,'the two painted shapes should separate visibly')
  assert.ok(fresh.position.distanceTo(seat)>10&&old.position.distanceTo(seat)>20)
  assert.ok(fresh.position.distanceTo(palm.position)<3.5,'incoming shape separated from the glove')
  frame(duration*.31)
  assert.ok(!old.visible&&fresh.visible&&fresh.position.distanceTo(seat)<1e-6)
  state.reloading=false
  vm.event('reloadEnd',{weapon:id})
  frame(.08)
  assert.ok(!old.visible&&fresh.visible&&fresh.position.distanceTo(seat)<1e-6)
  enter()
  frame(duration*.42)
  assert.ok(old.visible&&fresh.visible&&screen(fresh).x<screen(old).x,'roles did not reverse')
  state.reloading=false
  vm.event('reloadCancel')
  frame(.02)
  assert.ok(!old.visible&&fresh.visible&&fresh.position.distanceTo(seat)<1e-6)
  enter()
  frame(duration*.42)
  state.pinned=state.grabbed=true
  state.reloading=false
  vm.event('grab')
  frame(.14)
  assert.ok(!old.visible&&!fresh.visible,'loose shapes remained during a pin')
  state.pinned=state.grabbed=false
  vm.event('start')
  frame(.42)
  assert.ok(old.visible&&!fresh.visible&&old.position.distanceTo(seat)<1e-6)
})

test('sword stays legible and crosses the center once per attack at low and high frame rates',t=>{
  const {state,vm,eye,overlay,model}=fixture(t,'sword')
  const glove=overlay.getObjectByName('Grip hand')
  const sleeve=overlay.getObjectByName('Right sleeve')
  const free=overlay.getObjectByName('Counterbalance hand')
  const other=overlay.getObjectByName('Left sleeve')
  const handPoint=new T.Vector3(3,-.47,7.16)
  const sample=(x,y)=>model.localToWorld(new T.Vector3(x,y,0)).project(eye)
  const marker=()=>sample(0,43.5)
  for(const rate of [12,24,30,60,120]){
    const input={pressed:new Set(),fire:true}
    let starts=0,contacts=0,centerPasses=0,hitNow=false,minimum=Infinity,postContact=0
    const actions=playerActions({state,input,emit(name,data){
      if(name==='swing'&&++starts===3)input.fire=false
      vm.event(name,data)
    },survivors:{attack(weapon){
      hitNow=true
      if(++contacts!==2)vm.event('hit',{weapon})
    }}})
    state.reducedMotion=rate===24
    vm.event('start')
    vm.update(2)
    for(let i=0;i<rate*2.85;i++){
      state.time+=1/rate
      actions.update(1/rate)
      vm.update(1/rate)
      vm.render()
      for(const [hand,cuff] of [[glove,sleeve],[free,other]]){
        const wrist=hand.localToWorld(handPoint.clone())
        assert.ok(wrist.distanceTo(cuff.getWorldPosition(new T.Vector3()))<1e-7)
      }
      const mark=marker(),atCenter=Math.hypot(mark.x,mark.y)<1e-6
      if(atCenter)centerPasses++
      if(hitNow){
        assert.ok(atCenter,rate+' Hz lost the cue on action '+contacts)
        hitNow=false
        postContact=1
      }else if(postContact){
        assert.ok(!atCenter,'paused at center')
        postContact=0
      }
      const tip=sample(-3.38,80),base=sample(0,10.9)
      minimum=Math.min(minimum,Math.hypot((tip.x-base.x)*640,(tip.y-base.y)*360))
      assert.ok(Math.max(Math.abs(tip.x),Math.abs(tip.y))<1,'tip left the screen at '+rate+' Hz')
    }
    assert.ok(minimum>245,'collapsed to '+minimum+' px at '+rate+' Hz')
    assert.deepEqual([starts,contacts,centerPasses],[3,3,3])
    assert.ok(Math.abs(state.swingSway)+state.swingDrive+state.swingImpact<1e-6)
  }
})

test('the sword rises smoothly from exploration, clears during a pin and releases on a switch',t=>{
  const {vm,state,model,overlay}=fixture(t,'sword',{visibleThreat:()=>null})
  const tick=n=>{for(let i=0;i<n;i++)vm.update(1/60);vm.render()}
  const begin=()=>vm.event('swing',{weapon:'sword',duration:equipment.sword.cadence})
  tick(65)
  assert.ok(state.fpvRaised<.01)
  begin()
  tick(1)
  assert.ok(state.fpvRaised>0&&state.fpvRaised<.2)
  tick(10)
  assert.ok(state.fpvRaised>.98)
  const before=model.matrixWorld.clone()
  vm.update(0)
  vm.render()
  assert.ok(model.matrixWorld.equals(before))
  state.grabbed=state.pinned=true
  vm.event('grab')
  tick(10)
  assert.ok(!model.visible&&overlay.getObjectByName('Shove right').visible)
  assert.equal(state.swingDrive,0)
  state.grabbed=state.pinned=false
  vm.event('shove')
  tick(50)
  begin()
  tick(16)
  const previous=model.parent.position.clone()
  state.weapon='knife'
  vm.event('weapon',{weapon:'knife'})
  tick(1)
  assert.ok(previous.distanceTo(model.parent.position)<8,'outgoing hand snapped to rest')
  tick(26)
  assert.ok(!model.visible&&overlay.getObjectByName('First-person knife').visible)
})

for(const id of ['pistol','deagle','ak','carbine','scatter'])test(id+' compresses toward the camera without jumping above the rendered center',t=>{
  const {state,eye,vm,model,marker}=fixture(t,id)
  state.aiming=true
  const sample=dt=>{
    vm.update(dt)
    vm.render()
    const world=marker.clone().applyMatrix4(model.matrixWorld)
    const p=world.clone().project(eye).multiplyScalar(360)
    return {x:p.x,y:p.y,depth:-world.z}
  }
  for(let i=0;i<50;i++)sample(1/60)
  for(const fps of [30,60,120]){
    let previous
    for(const reduced of [false,true]){
      state.reducedMotion=reduced
      vm.event('shot',{weapon:id})
      const dt=1/fps,start=sample(dt)
      let push=0
      for(let i=1;i<=Math.ceil(equipment[id].cadence*fps);i++){
        const p=sample(dt)
        assert.ok(Math.abs(p.x)<.001,'pulse drifted across center')
        push=Math.max(push,start.depth-p.depth)
        assert.ok(Math.abs(p.y-start.y)<5,'vertical jump of '+p.y+' pixels')
        if(i*dt>=equipment[id].cadence){
          assert.ok(Math.abs(p.y-start.y)<.001)
          assert.ok(Math.abs(p.depth-start.depth)<1e-6)
        }
      }
      if(reduced)assert.ok(push<previous*.31)
      else assert.ok(push>.035&&push<.08,id+' pressure '+push)
      previous=push
    }
  }
})

for(const id of ['carbine','ak','scatter'])test(id+' keeps the full mesh but frames the end outside the lens',t=>{
  const {state,vm,model,overlay,eye}=fixture(t,id)
  const hand=overlay.getObjectByName('Fitted hand')
  const end=[]
  for(const mesh of model.children){
    const a=mesh.geometry.attributes.position
    for(let i=0;i<a.count;i++)if(a.getZ(i)>=26)end.push(new T.Vector3().fromBufferAttribute(a,i))
  }
  assert.ok(end.some(p=>p.z>=26.72-1e-5),'missing full-length art')
  const point=new T.Vector3()
  for(let i=0;i<290;i++){
    state.running=state.moving=i>=30&&i<60
    state.aiming=i>=82&&i<130
    if(i===60||i===110)vm.event('shot',{weapon:id})
    if(i===150)vm.event('reload',{duration:2})
    vm.update(1/60)
    vm.render()
    if(i<20)continue
    assert.ok(hand.visible)
    for(const v of end){
      point.copy(v).applyMatrix4(model.matrixWorld).applyMatrix4(eye.matrixWorldInverse)
      if(point.z>=0)continue
      point.applyMatrix4(eye.projectionMatrix)
      assert.ok(Math.abs(point.x)>1||Math.abs(point.y)>1,'end in frame at '+i)
    }
  }
})

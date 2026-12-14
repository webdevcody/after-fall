import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createSurvivors} from './survivors.js'
import {pursuit} from './pursuit.js'
import {move,visible} from './navigation.js'
import {livingLimit,slotLimit} from './infected-pool.js'

async function encounter(spawns=[],world={}) {
  const events=[],camera=new T.PerspectiveCamera(68,1,.04,55)
  const level={spawns:[],spawn:[0,0,0],height:()=>0,bounds:[-40,-40,40,40],obstacles:[],walls:[],...world}
  const ctx={
    camera,scene:new T.Scene(),zone:1,state:{mode:'playing',health:100,wave:1,waveProgress:0},
    level,visible:(a,b)=>visible(level,a,b),
    emit(name,data) {events.push({name,...data})},
    damage(amount) {ctx.state.health=Math.max(0,ctx.state.health-amount)},
    move:(p,x,z,r)=>move(level,p,x,z,r)
  }
  const group=createSurvivors(ctx)
  await group.ready
  // Stage the close encounters before bringing the camera into the crowd.
  camera.position.set(33,1.57,33)
  for(const args of spawns) assert.ok(group.spawn(...args))
  camera.position.set(0,1.57,0)
  function advance(seconds,fps=60) {
    for(let k=0;k<Math.round(seconds*fps);k++)group.update(1/fps)
  }
  function untilGrab(fps=60) {
    for(let i=0;i<fps*9 && !ctx.state.grabbed;i++)group.update(1/fps)
    assert.ok(ctx.state.grabbed)
  }
  const roots=()=>ctx.scene.getObjectByName('Infected').children.filter(o=>o.isGroup && o.visible)
  return {group,ctx,events,advance,untilGrab,roots}
}

test('spawns are synchronous, bounded and clear of walls, players and each other',async()=>{
  const {group,ctx}=await encounter([],{walls:[[-2,-8,2,-7]]})
  assert.equal(group.remaining(),0)
  assert.equal(group.spawn(0,-7.5,'zombie'),false)
  assert.equal(group.spawn(0,-1.5,'mutant'),false)
  assert.equal(group.spawn(0,-9,'unknown'),false)
  for(let i=0;i<livingLimit;i++) {
    assert.ok(group.spawn(i-11,8,i%2?'mutant':'zombie'))
    assert.equal(group.spawn(i-10.95,8,'zombie'),false)
  }
  assert.equal(group.remaining(),22)
  assert.equal(group.spawn(0,-20,'zombie'),false)
  group.dispose()
  assert.equal(ctx.scene.children.length,0)
  assert.equal(group.spawn(0,-20,'mutant'),false)
})

test('front actor shields the second, the kill scores once and leaves no blocker',async()=>{
  const {group,ctx,events,advance}=await encounter([[0,-3,'zombie'],[0,-6,'mutant']])
  ctx.camera.lookAt(0,1.12,-3)
  assert.ok(group.attack('pistol'))
  assert.equal(events.find(e=>e.name==='hit').headshot,false)
  assert.equal(group.remaining(),2)
  advance(.1)
  assert.ok(group.attack('pistol'))
  assert.equal(group.remaining(),1)
  assert.ok(group.nearest().z> -6 && group.nearest().z< -5)
  advance(1.5)
  assert.equal(events.filter(e=>e.name==='kill').length,1)
  group.dispose()
})

test('critical hits report the correct kill flag and bonus',async()=>{
  for(const kind of ['zombie','mutant']) {
    const {group,ctx,events,roots}=await encounter([[0,-3,kind]])
    const head=roots()[0].getObjectByName('Head')
    ctx.camera.lookAt(head.getWorldPosition(new T.Vector3()).add(new T.Vector3(0,.098,0)))
    assert.ok(group.attack('pistol'))
    const event=events.find(e=>e.name==='hit')
    assert.equal(event.headshot,true)
    assert.equal(event.killed,kind==='zombie')
    if(kind==='zombie')assert.equal(events.find(e=>e.name==='kill').headshot,true)
    group.dispose()
  }
})

test('all infected pursue immediately and later waves advance faster',async()=>{
  const travel=[]
  for(const wave of [1,10]) {
    const {group,ctx,advance}=await encounter([[0,-22,'zombie']])
    ctx.state.wave=wave
    ctx.state.crouching=true
    advance(4)
    travel.push(group.nearest().z+22)
    group.dispose()
  }
  assert.ok(travel[0]>4)
  assert.ok(travel[1]>travel[0]+.75)
})

test('a single press frees the player and staggers the attacker at low and high FPS',async()=>{
  for(const fps of [15,120])for(const kind of ['zombie','mutant']) {
    const {group,ctx,events,advance,untilGrab}=await encounter([[0,-3,kind]])
    untilGrab(fps)
    const point=group.grabber().clone()
    assert.equal(ctx.state.health,100)
    assert.equal(group.attack('knife'),false)
    assert.equal(group.shove(),true)
    assert.equal(group.grabber(),null)
    assert.equal(group.shove(),false)
    advance(.65,fps)
    assert.ok(point.distanceTo(group.nearest())>1.61)
    advance(.93,fps)
    assert.equal(ctx.state.grabbed,false)
    assert.equal(ctx.state.health,100)
    assert.deepEqual(events.filter(e=>['grab','shove','release'].includes(e.name)).map(e=>e.name),
      ['grab','shove','release'])
    untilGrab(fps)
    group.dispose()
    assert.equal(ctx.state.grabbed,false)
  }
})

test('holding deals delayed damage and releases cleanly on pause, death or disposal',async()=>{
  const {group,ctx,events,advance,untilGrab}=await encounter([[0,-2,'zombie']])
  untilGrab()
  advance(.83)
  assert.equal(ctx.state.health,100)
  advance(.16)
  assert.equal(ctx.state.health,90)
  ctx.state.mode='paused'
  group.event('pause')
  advance(5)
  assert.equal(group.grabber(),null)
  assert.equal(group.shove(),false)
  assert.equal(ctx.state.health,90)
  ctx.state.mode='playing'
  ctx.state.health=10
  untilGrab()
  advance(1.2)
  assert.equal(ctx.state.health,0)
  assert.equal(ctx.state.grabbed,false)
  assert.equal(events.filter(e=>e.name==='release').length,2)
  group.dispose()
})

test('stationary shoving in a crowd draws one counter, moving escapes it',async()=>{
  for(const dodge of [false,true]) {
    const {group,ctx,advance,untilGrab}=await encounter([[0,-1,'zombie'],[-1,0,'zombie'],[1,0,'mutant']])
    untilGrab()
    assert.ok(group.shove())
    advance(1.03)
    assert.equal(ctx.state.health,100)
    if(dodge)ctx.camera.position.z=1
    advance(.6)
    assert.equal(ctx.state.grabbed,false)
    assert.ok(dodge ? ctx.state.health===100 : [89,93].includes(ctx.state.health))
    group.dispose()
  }
})

test('a living actor blocks the player, a corpse does not',async()=>{
  const {group}=await encounter([[0,-1,'zombie']])
  const point=new T.Vector3(0,0,-.92)
  group.blockPlayer(point,.22)
  assert.ok(point.z>-.5)
  for(let i=0;i<2;i++)group.attack('knife')
  point.z=-.92
  group.blockPlayer(point,.22)
  assert.equal(point.z,-.92)
  assert.equal(group.nearest(),null)
  group.dispose()
})

test('neither contact nor an attack can pass through a wall',async()=>{
  const {group,ctx,events,advance}=await encounter([[0,-1.05,'mutant']])
  ctx.visible=()=>false
  assert.equal(group.attack('knife'),false)
  assert.equal(group.attack('carbine'),false)
  advance(2)
  assert.equal(ctx.state.grabbed,false)
  ctx.visible=()=>true
  advance(.12)
  assert.ok(events.some(e=>e.name==='enemyAttack'))
  ctx.camera.position.z=2
  advance(.7)
  assert.equal(ctx.state.grabbed,false)
  group.dispose()
})

test('recycling is atomic and never removes a visible threat or awards a kill',async()=>{
  const {group,events,roots,advance}=await encounter([[0,-27,'mutant'],[0,27,'zombie']])
  advance(4)
  const front=roots().find(o=>o.position.z<0)
  assert.equal(group.recycle(0,-1,'mutant'),false)
  assert.equal(group.remaining(),2)
  assert.ok(group.recycle(5,9,'mutant'))
  assert.equal(group.remaining(),2)
  assert.equal(group.nearest().z,9)
  assert.ok(roots().includes(front))
  assert.equal(group.recycle(-8,-6,'zombie'),false)
  assert.ok(!events.some(e=>e.name==='kill'))
  group.dispose()
})

test('long streaks reuse rigs and do not double-score scatter contacts',async()=>{
  const {group,ctx,events,advance,roots}=await encounter()
  ctx.camera.lookAt(0,1.15,-4)
  for(let i=0;i<280;i++) {
    assert.ok(group.spawn(0,-4,i%2?'mutant':'zombie'))
    for(let j=0;j<3 && group.remaining();j++)assert.ok(group.attack('scatter'))
    assert.equal(group.remaining(),0)
    group.update(1/30)
  }
  assert.equal(events.filter(e=>e.name==='kill').length,280)
  assert.ok(roots().length<=30)
  assert.ok(ctx.scene.getObjectByName('Infected').children.filter(o=>o.isGroup).length<=slotLimit)
  advance(10)
  assert.equal(roots().length,0)
  group.dispose()
})

test('a slow infected can take a detour around a wall and a car',()=>{
  const route=pursuit({bounds:[-8,-8,8,8],obstacles:[[3,1,1.1]],walls:[[-6,-2,2,-1.7]]})
  const p=new T.Vector3(0,0,4), target=new T.Vector3(0,0,-6), dir=new T.Vector3()
  for(let i=0; i<600 && p.distanceTo(target)>.2; i++) {
    route(p,target,dir).sub(p).normalize()
    p.addScaledVector(dir,.043)
    assert.ok(p.x>2 || p.x< -6 || p.z< -2 || p.z> -1.7)
    assert.ok(Math.hypot(p.x-3,p.z-1)>1.12)
  }
  assert.ok(p.distanceTo(target)<.2)
})

test('readiness uses the closest visible actor in view, including once a nearer actor moves behind',async()=>{
  const {group,ctx}=await encounter([[0,1.5,'zombie'],[0,-5,'zombie'],[6,-7,'mutant']])
  assert.equal(group.nearest().z,1.5)
  assert.equal(group.visibleThreat().z,-5)
  ctx.visible=(from,to)=>to.x>1
  assert.equal(group.visibleThreat().x,6)
  ctx.visible=()=>false
  assert.equal(group.visibleThreat(),null)
  group.dispose()
})

test('one attacker at a time reaches the lens and focus follows the actual head',async()=>{
  const {group,events,advance,untilGrab}=await encounter([[-.88,-.55,'zombie'],[0,-1.1,'zombie'],[.88,-.55,'mutant']])
  assert.equal(group.grabFocus(),null)
  untilGrab()
  advance(.32)
  assert.equal(events.filter(e=>e.name==='enemyAttack').length,1)
  const face=group.grabFocus()
  assert.ok(face.y>1.11 && face.y<2.1)
  assert.ok(face.distanceTo(group.grabber())>1.1)
  assert.ok(group.shove())
  assert.equal(group.grabFocus(),null)
  group.dispose()
})

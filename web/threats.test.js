import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Group,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {encounter} from './test-support/encounter.js'
import {pointsForKill} from '../shared/director.js'
import {infectedBody,infectionGrain} from './infected.js'
import {createImpacts} from './impacts.js'

test('runner warns once before accelerating and loses the burst on a disabled leg',async()=>{
  const {group,ctx,events,advance,roots}=await encounter([[0,-8,'runner']])
  const [actor]=roots()
  advance(.35)
  const warnings=events.filter(e=>e.name==='runnerRush')
  assert.equal(warnings.length,1)
  assert.equal(warnings[0].role,'runner')
  assert.equal(warnings[0].kind,'zombie')
  assert.ok(actor.position.z< -7.35)
  advance(.32)
  const before=actor.position.z
  advance(.48)
  assert.ok(actor.position.z-before>1.42)
  const leg=actor.getObjectByName('ShinL').getWorldPosition(new Vector3())
  ctx.camera.lookAt(leg)
  assert.ok(group.attack('pistol'))
  assert.equal(events.find(e=>e.name==='hit').crawling,true)
  const injured=actor.position.z
  advance(1.8)
  assert.ok(actor.position.z-injured<1.05)
  assert.equal(events.filter(e=>e.name==='runnerRush').length,1)
  group.dispose()
})

test('boss gives a visible warning, then resolves one pulse against a target still in range',async()=>{
  for(const escape of ['jump','retreat','stay','cover']) {
    const {group,ctx,events,advance}=await encounter([[0,-2.32,'boss']])
    assert.equal(events[0].name,'bossArrival')
    assert.ok(group.spawn(-15,-7,'boss'))
    assert.equal(group.remaining(),1)
    advance(.65)
    const ring=ctx.scene.getObjectByName('Shock warning')
    assert.equal(events.filter(e=>e.name==='bossWindup').length,1)
    assert.ok(ring.visible)
    assert.equal(ctx.state.health,100)
    if(escape==='jump')ctx.camera.position.y+=.75
    if(escape==='retreat')ctx.camera.position.z+=1.3
    if(escape==='cover')ctx.level.walls.push([-1,-1.3,1,-.9,2.35])
    advance(.88)
    assert.equal(events.filter(e=>e.name==='bossShock').length,1)
    assert.equal(ring.visible,false)
    if(escape==='stay')assert.ok(ctx.state.health>=66 && ctx.state.health<100)
    else assert.equal(ctx.state.health,100)
    assert.equal(ctx.state.grabbed,false)
    group.dispose()
  }
})

test('a stagger can interrupt a shock and a downed boss awards a single large bounty',async()=>{
  const {group,ctx,events,advance,roots}=await encounter([[0,-2.25,'boss']])
  const [actor]=roots()
  advance(.48)
  assert.ok(ctx.scene.getObjectByName('Shock warning').visible)
  for(let i=0;i<12&&group.remaining();i++) {
    const head=actor.getObjectByName('Head')
    ctx.camera.lookAt(head.localToWorld(new Vector3(0,.075,0)))
    assert.ok(group.attack('pistol'))
    advance(.19)
    assert.equal(ctx.scene.getObjectByName('Shock warning').visible,false)
  }
  assert.equal(events.filter(e=>e.name==='bossShock').length,0)
  assert.equal(events.filter(e=>e.name==='bossCancel').length,1)
  const kills=events.filter(e=>e.name==='kill')
  assert.equal(kills.length,1)
  assert.equal(kills[0].role,'boss')
  assert.equal(pointsForKill(kills[0],'pistol'),800)
  assert.equal(group.remaining(),0)
  group.dispose()
})

test('special roles reuse the original skinned body, lighting and outfit cache on retirement',async()=>{
  for(const mutant of [false,true]) {
    const file=mutant?'mutant':'walker'
    const b=readFileSync(new URL('../public/creatures/'+file+'.glb',import.meta.url))
    const loader=new GLTFLoader().register(()=>({name:'SkipImages',loadTexture:async()=>null}))
    const model=await loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')
    const role=mutant?'boss':'runner'
    const actor={mutant,root:new Group(),id:1,hp:20,combatId:1,role,style:1,kind:mutant?'mutant':'zombie'}
    const cache=new Map(),grain=infectionGrain(),lit=[]
    const body=infectedBody(actor,model,grain,()=>0,cache,o=>lit.push(o))
    const base=actor.root.getObjectByProperty('isSkinnedMesh',true)
    body.reset()
    const panel=actor.root.getObjectByName(mutant?'Crest':'Workwear')
    assert.equal(panel.skeleton,base.skeleton)
    assert.deepEqual(lit,[panel])
    const original=panel.geometry
    actor.role=mutant?'mutant':'walker'
    body.reset()
    if(mutant)assert.ok(!panel.visible)
    else assert.notEqual(panel.geometry,original)
    actor.role=role
    body.reset()
    assert.ok(panel.visible)
    assert.equal(panel.geometry,original)
    assert.equal(lit.length,1)
    assert.equal(cache.size,mutant?1:2)
    grain.dispose()
    for(const g of cache.values())g.dispose()
  }
})

test('web impacts stay bounded during a dense burst and all marks fade out',()=>{
  const group=new Group()
  const fx=createImpacts(group,{height:()=>0},new Vector3(),3)
  const p=new Vector3(0,1,-4),path=new Vector3(0,0,-1)
  for(let i=0;i<80;i++)fx.burst(p,path,true,i%2===0)
  const mist=group.children.find(o=>o.isPoints)
  const spray=group.children.find(o=>o.isInstancedMesh)
  const stains=group.children.find(o=>o.material.map)
  fx.update(.03)
  assert.ok(mist.visible)
  assert.ok(spray.count>0 && spray.count<=84)
  assert.equal(stains.geometry.attributes.position.count,16*121)
  assert.ok(stains.visible)
  fx.update(.38)
  assert.ok(!mist.visible)
  assert.equal(spray.count,0)
  fx.update(5.1)
  const alpha=stains.geometry.attributes.color.getW(0)
  assert.ok(alpha>0 && alpha<1)
  fx.update(1.2)
  assert.ok(!stains.visible)
  fx.dispose()
})

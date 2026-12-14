import * as T from 'three'
import {infectedBody,loadInfected,infectionGrain} from './infected.js'
import {createBodyPhysics} from '../shared/actors/body-physics.js'
import {createSeverance} from './severance.js'
import {crawlDriver} from '../shared/actors/crawl.js'
import {maxEnemies as livingLimit} from '../shared/director.js'
import {threatProfile} from '../shared/threats.js'

// Live slots and fallen bodies share room. Even if the wave director switches
// species completely, the retained rigs and shadow buffers have a hard bound.
export {livingLimit}
const bodies=livingLimit+8
export const slotLimit=bodies*2
const {hypot,cos,sin,atan2}=Math

export function infectedPool(ctx,group,fx) {
  const {level,scene,camera}=ctx
  const slots=[], models=new Map(), wardrobe=new Map()
  const probe=new T.Vector3(), grain=infectionGrain()
  const sun=scene.children.find(o=>o.isDirectionalLight)
  let shadows=false,disposed=false,serial=0,loaded=false,walkerCount=0
  function allocate(kind) {
    const mutant=kind==='mutant', root=new T.Group(),id=slots.length
    const scale=(mutant ? 1.116 : 1)+sin(7.18*id+2)*.04
    root.scale.set(scale*(1+cos(18*id)*.044),scale,scale)
    root.visible=false
    group.add(root)
    const a={
      kind,id,mutant,root,scale,baseScale:scale,position:root.position,style:mutant?0:++walkerCount%8,
      hp:0,lost:0,crawling:false,radius:mutant ? .298 : .252,
      waypoint:new T.Vector3(),push:new T.Vector3(),sequence:0,generation:0
    }
    a.body=infectedBody(a,models.get(kind),grain,level.height,wardrobe,level.lightActor)
    level.lightActor?.(root)
    a.physics=createBodyPhysics(a,a.body.bones,level)
    a.sever=createSeverance(a,a.body.bones,level,group)
    a.crawl=crawlDriver(a,a.body.bones,level.height)
    if(shadows) a.body.castShadow()
    slots.push(a)
    return a
  }
  const ready=Promise.all(['zombie','mutant'].map(async kind=>{
    const model=await loadInfected(kind)
    if(disposed) {
      if(model) disposeGroup(model.scene)
      return
    }
    models.set(kind,model)
  })).then(()=>{
    if(disposed) return
    // Prepare enough bodies for the first wave while the level loads.
    for(let i=0;i<5;i++) allocate('zombie')
    allocate('mutant')
    loaded=true
  })
  function retire(a) {
    a.root.visible=false
    a.sever?.reset()
    a.hp=0
    fx.shade(a.id,0,0,0,0,0)
  }
  function spawn(x,z,requested,replace) {
    if(!['zombie','mutant','runner','boss','leaper'].includes(requested))return null
    const profile=threatProfile(requested,ctx.state.wave??1,serial+1)
    const mutant=profile.mutant,kind=mutant?'mutant':'zombie'
    if(!loaded || disposed || !models.has(kind) || !Number.isFinite(x+z)) return null
    const player=camera.position
    if(hypot(player.x-x,player.z-z)<3.2) return null
    probe.set(x,level.height(x,z),z)
    ctx.move(probe,0,0,mutant ? .298 : .252)
    if(!Number.isFinite(probe.y) || hypot(probe.x-x,probe.z-z)>.002) return null
    let oldest=null,active=0,free=null
    for(const a of slots) {
      if(!a.root.visible) {
        if(!free && a.kind===kind)free=a
        continue
      }
      active++
      if(a.hp>0 && hypot(a.position.x-x,a.position.z-z)<.86) return null
      if(a.hp<=0 && (!oldest || a.elapsed>oldest.elapsed)) oldest=a
    }
    // Validate the destination first. A failed replacement never removes
    // an existing enemy from the wave or changes any scoring counters.
    if(replace) {
      retire(replace)
      active--
      if(replace.kind===kind) free=replace
    }
    if(active>=bodies) {
      if(!oldest) return null
      retire(oldest)
      if(oldest.kind===kind) free=oldest
    }
    const a=free??allocate(kind)
    const seed=sin(++serial*8.829)
    a.generation++
    a.sequence++
    a.position.copy(probe)
    a.root.rotation.set(0,atan2(player.x-x,player.z-z)+seed*.46,0,'YXZ')
    a.root.visible=true
    const {role}=profile
    const special=role==='boss'||role==='leaper'
    const scale=special ? profile.scale : role==='runner' ? a.baseScale*.94 : a.baseScale
    const girth=role==='boss'?1.13:role==='leaper'?.87:1+cos(18*a.id)*.044
    a.role=role
    a.leap=a.drop=null
    a.damageScale=profile.damageScale
    a.points=profile.points
    a.hp=a.maxHp=profile.hp
    a.shockReady=a.rushReady=0
    a.rushAt=-100
    if(scale!==a.scale||a.root.scale.x!==scale*girth) {
      // The physical solver caches segment lengths in metres. Rebuild it
      // only when reusing a slot across body sizes, never per animation.
      a.physics?.dispose?.()
      a.scale=scale
      a.root.scale.set(scale*girth,scale,scale)
      a.physics=createBodyPhysics(a,a.body.bones,level)
      a.crawl=crawlDriver(a,a.body.bones,level.height)
    }
    a.crawl.reset()
    a.crawling=false
    a.lost=0
    a.sever?.reset()
    a.alive=0
    a.strideScale=1
    a.distance=10
    a.eyeHeight=1.57
    // A particular actor favours one foot and one reaching arm. Retain
    // those traits through hits and recoveries, reroll them on reuse.
    a.lead=serial%2 ? 1 : -1
    a.limp=role==='runner' ? .04 : serial%3===0 ? .88 : .13+.085*seed
    a.baseSpeed=special||role==='runner' ? profile.speed :
      (mutant ? 1.63 : 1.31)+seed*.144-.118*a.limp
    a.speed=a.baseSpeed
    a.asymmetry=a.lead*(.051+a.limp*.178)
    a.rushRange=3.96+.93*cos(serial*3.69)
    a.surgeReady=serial%3!==0
    a.rush=a.rushTime=0
    a.hunch=sin(serial*5.749)
    a.strikeSide=a.lead
    a.combatId=serial
    a.attempt=0
    a.profile=null
    a.styleName=null
    a.gait=.136+.047*seed+.5*(serial%2)
    a.call=.83+.18*(serial%11)
    a.action='idle'
    a.duration=1
    a.elapsed=a.cooldown=a.brace=a.stopped=a.velocity=a.turnRate=a.turnLead=0
    a.swipe=a.struck=a.settled=a.noticed=false
    a.push.set(0,0,0)
    a.body.reset()
    a.physics?.reset()
    a.body.pose(1/60)
    return a
  }
  function updateShadows() {
    // The first directional shadow is baked. Only the dynamic flashlight
    // should receive the moving silhouettes of the infected.
    if(shadows || !sun?.shadow.map) return
    for(const a of slots) a.body.castShadow()
    shadows=true
  }
  function dispose() {
    disposed=true
    for(const a of slots) {
      a.physics?.dispose?.()
      a.sever?.dispose()
    }
    for(const model of models.values()) if(model) group.add(model.scene)
    models.clear()
    slots.length=0
    grain.dispose()
    disposeGroup(group,wardrobe.values())
    wardrobe.clear()
  }
  return {slots,ready,retire,spawn,updateShadows,dispose}
}

function disposeGroup(group,extras) {
  const resources=new Set(extras)
  group.traverse(node=>{
    if(node.geometry) resources.add(node.geometry)
    if(node.skeleton) resources.add(node.skeleton)
    if(node.isInstancedMesh) resources.add(node)
    if(!node.material) return
    resources.add(node.material)
    for(const value of Object.values(node.material)) if(value?.isTexture) resources.add(value)
  })
  for(const resource of resources) resource.dispose()
  group.removeFromParent()
}

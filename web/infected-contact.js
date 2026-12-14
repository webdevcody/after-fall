import * as T from 'three'
import {limbBits} from '../shared/actors/infected-segments.js'

const {hypot,max,min}=Math
const {clamp}=T.MathUtils
const V=T.Vector3

// Capsules follow the animated joints. These are evaluated only on an attack,
// so there is no triangle raycast or CPU skinning pass in the frame loop.
const parts = [
  ['Head','Head',.151], ['Chest','Neck',.196], ['Pelvis','Chest',.201],
  ['UpperArmL','UpperArmR',.124], ['ThighL','ThighR',.14],
  ...['L','R'].flatMap(s=>[
    ['UpperArm'+s,'LowerArm'+s,.091,'arm'+s,true],
    ['LowerArm'+s,'Hand'+s,.077,'arm'+s],
    ['Hand'+s,'Fingers'+s,.064,'arm'+s],
    ['Thigh'+s,'Shin'+s,.11,'leg'+s,true],
    ['Shin'+s,'Foot'+s,.092,'leg'+s],
    ['Foot'+s,'Foot'+s,.092,'leg'+s]
  ])
]
function contact(a,ray,melee) {
  const avg=a.root.position.clone()
  avg.y+=a.scale*(a.crawling ? .32 : 1.17)
  const approach=avg.sub(ray.origin)
  if(melee) {
    const range=hypot(approach.x,approach.z)
    if(range>1.93 || approach.normalize().dot(ray.direction)<.5) return null
    const point=a.root.position.clone()
    point.y+=a.crawling ? .34*a.scale : clamp(ray.origin.y+ray.direction.y*range-point.y,.48,1.49*a.scale)
    return {distance:range, point, headshot:false,bone:'Chest'}
  }
  if(approach.dot(ray.direction)<-.04 || ray.distanceSqToPoint(avg.add(ray.origin))>2.65) return null
  a.root.updateWorldMatrix(true,true)
  const p=new V(), q=new V(), closest=new V()
  let best=null
  for(const [start,end,size,limb,upper] of parts) {
    const lost=limb && (a.lost&limbBits[limb])
    if(lost && !upper)continue
    const bones=a.body.bones
    if(!bones[start] || !bones[end]) continue
    p.setFromMatrixPosition(bones[start].matrixWorld)
    q.setFromMatrixPosition(bones[end].matrixWorld)
    const headshot=start==='Head'
    if(headshot) q.addScaledVector(closest.setFromMatrixColumn(bones.Head.matrixWorld,1),.123)
    if(start.startsWith('Foot'))q.addScaledVector(closest.setFromMatrixColumn(bones[start].matrixWorld,2),.13)
    // Keep a short, hittable stump without an invisible arm or boot.
    if(lost)q.lerp(p,.28)
    const bulk=a.mutant && (end==='LowerArmL'||end==='HandL')
    const r=(bulk ? .22 : size)*a.scale*(a.mutant ? 1.16 : 1)+.021
    const depth=r*r-ray.distanceSqToSegment(p,q,closest)
    if(depth<0) continue
    const distance=max(.04,ray.origin.distanceTo(closest)-Math.sqrt(depth))
    if(!best || distance<best.distance) {
      best={distance,point:ray.at(distance,new V()),headshot,bone:start,limb:lost ? undefined : limb}
    }
  }
  return best
}

// Resolve the central ray first. The extra samples for a scatter hit can
// catch nearby actors, but one target still emits one reaction and one score.
const spread=[[0,0],[1,0],[-1,0],[0,1],[0,-1],[.8,.8],[.8,-.8],[-.8,.8],[-.8,-.8]]
export function resolveContacts(ctx,actors,kind,apply) {
  const {camera}=ctx
  const melee=kind==='knife',wide=kind==='scatter'
  const ray=new T.Ray(camera.position,new V())
  const hits=new Map()
  for(let i=0;i<(wide ? spread.length : 1);i++) {
    const [x,y]=spread[i]
    ray.direction.set(x*.058,y*.058,-1).normalize().applyQuaternion(camera.quaternion)
    let target=null,best=null
    for(const a of actors) {
      if(a.hp<=0) continue
      const hit=contact(a,ray,melee)
      if(!hit || (best && hit.distance>=best.distance) || !ctx.visible(camera.position,hit.point)) continue
      best=hit
      target=a
    }
    if(!target) continue
    const record=hits.get(target)
    if(record) {
      record.samples++
      if(best.headshot && !record.best.limb)record.best=best
    } else hits.set(target,{samples:1,best,direction:ray.direction.clone()})
  }
  for(const [a,{samples,best,direction}] of hits) {
    const damage=melee ? 45 : wide ? min(142,19+samples*15+(best.headshot ? 24 : 0))
      : kind==='carbine' ? best.headshot ? 67 : 28 : best.headshot ? 79 : 35
    // A direct limb hit should visibly change how a healthy enemy moves.
    // A spread of near-identical samples cannot dismember the same limb twice.
    apply(a,best,direction,best.limb ? min(52,Math.ceil(damage*.84)) : damage)
  }
  return hits.size>0
}

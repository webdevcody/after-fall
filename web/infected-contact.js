import * as T from 'three'
import {roofVisible} from '../shared/leaper.js'
import {limbBits} from '../shared/actors/infected-segments.js'
import {isMelee,meleeContacts,weaponDamage} from '../shared/campaign.js'

const {hypot,max}=Math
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
function contact(a,ray,reach) {
  const avg=a.root.position.clone()
  avg.y+=a.scale*(a.crawling ? .32 : 1.17)
  const approach=avg.sub(ray.origin)
  if(reach) {
    const range=hypot(approach.x,approach.z)
    if(range>reach || ((a.leap||a.drop) && approach.length()>reach) || approach.normalize().dot(ray.direction)<.5) return null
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
  const wide=kind==='scatter'
  const ray=new T.Ray(camera.position,new V())
  if(isMelee(kind)){
    ray.direction.set(0,0,-1).applyQuaternion(camera.quaternion)
    const swept=meleeContacts(actors,kind,(a,reach)=>{
      const hit=contact(a,ray,reach)
      return hit&&ctx.visible(camera.position,hit.point)?hit:null
    })
    for(const [a,hit] of swept)apply(a,hit,ray.direction.clone(),weaponDamage(kind))
    return swept.length>0
  }
  const hits=new Map()
  for(let i=0;i<(wide ? spread.length : 1);i++) {
    const [x,y]=spread[i]
    ray.direction.set(x*.058,y*.058,-1).normalize().applyQuaternion(camera.quaternion)
    let target=null,best=null
    for(const a of actors) {
      if(a.hp<=0) continue
      const hit=contact(a,ray)
      if(!hit || (best && hit.distance>=best.distance))continue
      if(!ctx.visible(camera.position,hit.point) &&
        !(a.leap && roofVisible(ctx.level,a.leap.roof,camera.position,hit.point)))continue
      best=hit
      target=a
    }
    if(!target) continue
    const record=hits.get(target)
    if(record) {
      record.samples++
      if(best.headshot && !record.best.limb)record.best=best
    } else hits.set(target,{samples:1,best,first:best,direction:ray.direction.clone()})
  }
  for(const [a,{samples,best,direction,first}] of hits) {
    // Critical bonus stays unchanged, but feedback follows the first contact.
    best.firstPoint=first.point
    best.firstBone=first.bone
    best.firstHead=first.headshot
    apply(a,best,direction,weaponDamage(kind,samples,best.headshot,best.limb))
  }
  return hits.size>0
}

// Resolve the signed offset against the animated torso rather than the
// camera. A turning or crawling actor keeps its own left and right.
export function contactZone(bones,point,headshot) {
  const joint=name=>new V().setFromMatrixPosition(bones[name].matrixWorld)
  const pelvis=joint('Pelvis'),chest=joint('Chest'),up=chest.sub(pelvis)
  const offset=point.clone().sub(pelvis)
  const t=offset.dot(up)/Math.max(.0001,up.lengthSq())
  const across=joint('UpperArmL').sub(joint('UpperArmR'))
  const width=across.length()
  across.normalize()
  const x=offset.addScaledVector(up,-t).dot(across)
  return {region:headshot?'head':t<.74?'waist':'chest',
    side:headshot||Math.abs(x)<width*.16?0:x>0?-1:1,across}
}

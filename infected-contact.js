import * as T from 'three'

const {hypot,max,min}=Math
const {clamp}=T.MathUtils
const V=T.Vector3

// Capsules follow the animated joints. These are evaluated only on an attack,
// so there is no triangle raycast or CPU skinning pass in the frame loop.
const parts = [
  ['Head','Head',.151], ['Chest','Neck',.196], ['Pelvis','Chest',.201],
  ['UpperArmL','UpperArmR',.135], ['ThighL','ThighR',.155],
  ...['L','R'].flatMap(s=>[
    ['UpperArm'+s,'LowerArm'+s,.091], ['LowerArm'+s,'Hand'+s,.077],
    ['Thigh'+s,'Shin'+s,.11], ['Shin'+s,'Foot'+s,.092]
  ])
]
function contact(a,ray,melee) {
  const avg=a.root.position.clone()
  avg.y+=a.scale*1.17
  const approach=avg.sub(ray.origin)
  if(melee) {
    const range=hypot(approach.x,approach.z)
    if(range>1.93 || approach.normalize().dot(ray.direction)<.5) return null
    const point=a.root.position.clone()
    point.y+=clamp(ray.origin.y+ray.direction.y*range-point.y,.48,1.49*a.scale)
    return {distance:range, point, headshot:false,bone:'Chest'}
  }
  if(approach.dot(ray.direction)<-.04 || ray.distanceSqToPoint(avg.add(ray.origin))>2.65) return null
  a.root.updateWorldMatrix(true,true)
  const p=new V(), q=new V(), closest=new V()
  let best=null
  for(const [start,end,size] of parts) {
    const bones=a.body.bones
    if(!bones[start] || !bones[end]) continue
    p.setFromMatrixPosition(bones[start].matrixWorld)
    q.setFromMatrixPosition(bones[end].matrixWorld)
    const headshot=start==='Head'
    if(headshot) q.y+=.123*a.scale
    const bulk=a.mutant && (end==='LowerArmL'||end==='HandL')
    const r=(bulk ? .22 : size)*a.scale*(a.mutant ? 1.16 : 1)+.021
    const depth=r*r-ray.distanceSqToSegment(p,q,closest)
    if(depth<0) continue
    const distance=max(.04,ray.origin.distanceTo(closest)-Math.sqrt(depth))
    if(!best || distance<best.distance) best={distance,point:ray.at(distance,new V()),headshot,bone:start}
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
      if(best.headshot) record.best=best
    } else hits.set(target,{samples:1,best,direction:ray.direction.clone()})
  }
  for(const [a,{samples,best,direction}] of hits) {
    const damage=melee ? 45 : wide ? min(142,19+samples*15+(best.headshot ? 24 : 0))
      : kind==='carbine' ? best.headshot ? 67 : 28 : best.headshot ? 79 : 35
    apply(a,best,direction,damage)
  }
  return hits.size>0
}

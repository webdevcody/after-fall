import {Vector3,Quaternion,Matrix4,MathUtils} from 'three'
import {bodyContacts} from './body-contact.js'

const V=Vector3,Q=Quaternion
const {clamp}=MathUtils
const {min,max,sqrt,exp,sin,cos}=Math
const step=1/90

// Each particle is a weighted collision proxy on the current skinned pose.
// Distances capture this particular pose's segment lengths, including the
// mutant's longer arms and the shoulders' animated lift and forward reach.
function marker(bone,r,mass,offset=new V()) {
  return {bone,offset,r,inv:1/mass,x:new V(),v:new V(),old:new V(),local:new V(),
    wall:false,grounded:false}
}

function solveLink({a,b,lo,hi,gain}) {
  const dx=b.x.x-a.x.x,dy=b.x.y-a.x.y,dz=b.x.z-a.x.z
  const dd=dx*dx+dy*dy+dz*dz
  if(dd<1e-12||dd>=lo*lo&&dd<=hi*hi)return
  const distance=sqrt(dd)
  const factor=gain*(1-(distance<lo ? lo : hi)/distance)/(a.inv+b.inv)
  const l=factor*a.inv, r=factor*b.inv
  a.x.x+=dx*l;a.x.y+=dy*l;a.x.z+=dz*l
  b.x.x-=dx*r;b.x.y-=dy*r;b.x.z-=dz*r
}

// A compact position-based rig. No additional physics world or body allocations
// on respawn. Missing detail joints select the emergency low-detail pose path.
export function createBodyPhysics(actor,bones,level) {
  if(!bones.Spine||!bones.HandL||!bones.FootL||!bones.FingersR||!bones.Neck)return null
  const {root,mutant}=actor,s=actor.scale??root.scale.y
  const points=[], links=[], limbs=[]
  let livePoints=points, liveLinks=links, liveLimbs=limbs
  const contact=bodyContacts(level)
  const inverse=new Matrix4(),basis=new Matrix4()
  const dx=new V(),dy=new V(),dz=new V(),scratch=new V()
  const lower=new Q(),upper=new Q(),q=new Q(),q2=new Q()
  const joints={}
  let dead=false,sleeping=false,sampled=false,age=0,quiet=0,carry=0
  function point(name,r,mass,offset) {
    const p=marker(bones[name],r*s,mass,offset)
    points.push(p)
    return p
  }
  function link(a,b,gain=1,lo,hi) {
    links.push({a,b,gain,lo,hi,fixed:lo===undefined})
  }
  const pelvis=point('Pelvis',.156,10)
  const chest=point('Chest',mutant ? .217 : .169,11)
  const neck=point('Neck',.117,3.2)
  const head=point('Head',.155,5.1,new V(0,.096,.02))
  const back=point('Chest',mutant ? .13 : .093,3.4,new V(0,.108,mutant ? -.183 : -.089))
  const sides=['L','R'].map(side=>{
    const large=mutant&&side==='L'
    const hip=point('Thigh'+side,.119,4.2)
    const knee=point('Shin'+side,.098,4.1)
    const heel=point('Foot'+side,.105,1.6)
    const toe=point('Foot'+side,.084,1.2,new V(0,-.014,.167))
    const shoulder=point('UpperArm'+side,large ? .206 : .116,large ? 5.5 : 2.3)
    const elbow=point('LowerArm'+side,large ? .124 : .075,large ? 3.3 : 1.55)
    const wrist=point('Hand'+side,large ? .105 : .074,large ? 2 : 1.1)
    const hand=point('Fingers'+side,large ? .091 : .082,.68)
    wrist.mask=hand.mask=side==='L' ? 1 : 2
    heel.mask=toe.mask=side==='L' ? 4 : 8
    // A limp hand slides out from under the body instead of bracing it.
    wrist.friction=hand.friction=.10
    elbow.friction=.36
    heel.friction=toe.friction=.32
    // Bend limits are intervals, not rigid braces across the joints.
    link(hip,knee);link(knee,heel);link(heel,toe)
    link(hip,heel,.88,.526*s,.810*s)
    link(hip,heel,.009,.756*s,Infinity)
    link(knee,toe,.73,.391*s,.528*s)
    link(shoulder,elbow);link(elbow,wrist);link(wrist,hand)
    link(shoulder,wrist,.66,.158*s,(large ? .650 : .488)*s)
    link(elbow,hand,.65,.237*s,(large ? .534 : .384)*s)
    for(const a of [elbow,wrist,hand]) for(const b of [chest,head,pelvis]) {
      link(a,b,.66,(a.r+b.r)*.90,Infinity)
    }
    link(knee,chest,.65,.385*s,Infinity)
    link(heel,chest,.60,.530*s,Infinity)
    link(heel,neck,.70,.576*s,Infinity)
    link(knee,neck,.70,.463*s,Infinity)
    link(knee,head,.65,.287*s,Infinity)
    for(const [a,b] of [[hip,knee],[knee,heel],[heel,toe],
      [shoulder,elbow],[elbow,wrist],[wrist,hand]]) {
      limbs.push({a,b,dir:new V()})
    }
    return {hip,knee,heel,shoulder,elbow,wrist,hand}
  })
  const [left,right]=sides
  link(left.hip,right.hip)
  link(left.knee,right.knee,.9,.215*s,.706*s)
  link(left.hip,right.knee,.8,.432*s,Infinity)
  link(right.hip,left.knee,.8,.432*s,Infinity)
  link(left.heel,right.heel,.9,.155*s,Infinity)
  link(left.shoulder,right.shoulder)
  link(neck,head)
  link(pelvis,chest)
  link(chest,neck)
  link(chest,back)
  link(neck,back)
  link(chest,head,.46,.359*s,.47*s)
  link(pelvis,neck,.18)
  link(pelvis,back,.45)
  for(const {hip,shoulder} of sides) {
    link(hip,pelvis)
    link(hip,chest)
    link(hip,shoulder,.48)
    link(shoulder,neck)
    link(shoulder,chest)
    link(shoulder,back)
    link(shoulder,pelvis,.52)
    link(shoulder,head,.58,.234*s,.362*s)
  }
  // Diagonal bracing resists a shoulder twisting through the spine.
  link(left.hip,right.shoulder,.23)
  link(right.hip,left.shoulder,.23)

  // The current animated pose is the reference for both velocities and bone
  // twist. Store the local rotations separately for immediate slot recycling.
  for(const name in bones) {
    const bone=bones[name]
    if(!bone.isBone) continue
    joints[name]={bone,local:new Q(),rest:new Q(),world:new Q(),kick:new V(),bend:new V(),base:new Q(),overlay:new Q()}
  }
  const origin=new V(),baseLower=new Q(),baseUpper=new Q(),skull=new V()
  function sample(dt) {
    root.updateWorldMatrix(true,true)
    for(const p of points) {
      p.old.copy(p.x)
      p.x.copy(p.offset).applyMatrix4(p.bone.matrixWorld)
      if(sampled&&dt>0) {
        scratch.subVectors(p.x,p.old).multiplyScalar(1/dt).clampLength(0,5)
        p.v.lerp(scratch,1-exp(-32*dt))
      }
    }
    sampled=true
  }

  function frame(target,l,r,top,base) {
    dx.subVectors(l.local,r.local).normalize()
    dy.subVectors(top.local,base.local)
    dz.crossVectors(dx,dy).normalize()
    dy.crossVectors(dz,dx)
    return target.setFromRotationMatrix(basis.makeBasis(dx,dy,dz))
  }
  function capture() {
    sample(0)
    // The upper arm and thigh still participate in a fall. Shorten their
    // contact proxies and remove constraints beyond each exposed end so
    // an absent hand or foot cannot prop the rest of the body off the floor.
    const lost=actor.lost??0
    if(lost) {
      for(const {hip,knee,heel,shoulder,elbow,wrist} of sides) {
        if(wrist.mask&lost)elbow.x.lerp(shoulder.x,.36)
        if(heel.mask&lost)knee.x.lerp(hip.x,.31)
      }
      livePoints=points.filter(p=>!(p.mask&lost))
      const intact=({a,b})=>!((a.mask|b.mask)&lost)
      liveLinks=links.filter(intact)
      liveLimbs=limbs.filter(intact)
    }
    inverse.copy(root.matrixWorld).invert()
    origin.copy(bones.Pelvis.position)
    for(const p of points) p.local.copy(p.x).applyMatrix4(inverse)
    frame(baseLower,left.hip,right.hip,chest,pelvis).invert()
    frame(baseUpper,left.shoulder,right.shoulder,neck,chest).invert()
    for(const j of Object.values(joints)) {
      j.local.copy(j.bone.quaternion)
      j.rest.copy(j.local)
      for(let p=j.bone.parent;p&&p!==root;p=p.parent)j.rest.premultiply(p.quaternion)
      j.world.copy(j.rest)
    }
    for(const l of links)if(l.fixed)l.lo=l.hi=l.a.x.distanceTo(l.b.x)
    for(const l of limbs)l.dir.subVectors(l.b.local,l.a.local).normalize()
    skull.subVectors(head.local,neck.local).normalize()
    contact.prepare(pelvis.x.x,pelvis.x.z)
  }

  function orient(j,rotation) {
    j.world.copy(rotation)
    const parent=joints[j.bone.parent.name]
    if(parent)j.bone.quaternion.copy(parent.world).invert().multiply(j.world)
    else j.bone.quaternion.copy(j.world)
  }
  function apply() {
    for(const p of points)p.local.copy(p.x).applyMatrix4(inverse)
    bones.Pelvis.position.copy(pelvis.local)
    frame(lower,left.hip,right.hip,chest,pelvis).multiply(baseLower)
    frame(upper,left.shoulder,right.shoulder,neck,chest).multiply(baseUpper)
    orient(joints.Pelvis,q.multiplyQuaternions(lower,joints.Pelvis.rest))
    orient(joints.Spine,q.copy(lower).slerp(upper,.46).multiply(joints.Spine.rest))
    orient(joints.Chest,q.multiplyQuaternions(upper,joints.Chest.rest))
    // Share neck flexion between joints while preserving the initial head tilt.
    dx.copy(skull).applyQuaternion(upper)
    dy.subVectors(head.local,neck.local).normalize()
    q2.setFromUnitVectors(dx,dy).multiply(upper)
    orient(joints.Neck,q.multiplyQuaternions(q2,joints.Neck.rest))
    orient(joints.Head,q.multiplyQuaternions(q2,joints.Head.rest))
    // Parallel transport avoids 180-degree twists when a hanging arm goes up.
    for(const {a,b,dir} of liveLimbs) {
      const j=joints[a.bone.name]
      dx.subVectors(b.local,a.local).normalize()
      if(a===left.heel||a===right.heel) {
        // The boot follows the shin, with only a small extra ankle roll.
        q2.multiplyQuaternions(joints[j.bone.parent.name].world,j.local)
        dy.copy(b.offset).normalize().applyQuaternion(q2)
        q.setFromUnitVectors(dy,dx)

        orient(j,q.multiply(q2).normalize())
      } else orient(j,q.setFromUnitVectors(dir,dx).multiply(j.world).normalize())
      dir.copy(dx)
    }
  }

  // Constrain the knee to the forward side of its hinge. A sideways landing
  // turns the hinge with the hips rather than pinning it to a world axis.
  function knees() {
    dx.subVectors(left.hip.x,right.hip.x).normalize()
    for(const {hip,knee,heel} of sides) {
      if(heel.mask&actor.lost)continue
      dy.subVectors(heel.x,hip.x).normalize()
      dz.crossVectors(dy,dx)
      const bend=scratch.subVectors(knee.x,hip.x).dot(dz)
      // Keep the knee between the two long bones when it bends sideways.
      const sideways=scratch.addScaledVector(dy,-scratch.dot(dy)).dot(dx)
      if(Math.abs(sideways)>.108*s) {
        const move=clamp(sideways-clamp(sideways,-.108*s,.108*s),-.012,.012)
        knee.x.addScaledVector(dx,-move*.5)
        heel.x.addScaledVector(dx,move*.3)
        hip.x.addScaledVector(dx,move*.12)
      }
      if(bend<.030*s) {
        const push=min(.012*s,(.030*s-bend)*.4)
        knee.x.addScaledVector(dz,push)
        heel.x.addScaledVector(dz,-push*.4)
        hip.x.addScaledVector(dz,-push*.2)
      }
    }
  }
  function simulate() {
    age+=step
    let available=0
    for(const p of livePoints) {
      p.wall=p.grounded=false
      p.old.copy(p.x)
      p.v.y-=9.81*step
      available+=p.v.lengthSq()/p.inv
      p.x.addScaledVector(p.v,step)
    }
    for(let pass=0;pass<6;pass++) {
      for(let i=0;i<liveLinks.length;i++) solveLink(liveLinks[i])
      knees()
      for(let i=0;i<livePoints.length;i++)contact.solve(livePoints[i])
    }
    let energy=0,support=0
    for(const p of livePoints) {
      const down=p.v.y
      p.v.subVectors(p.x,p.old).multiplyScalar(.995/step).clampLength(0,6.2)
      if(p.grounded) {
        support++
        const grip=p.friction??1
        const drag=1-min(.8,grip*(.059+max(0,-down)*.245)/max(.01,sqrt(p.v.x*p.v.x+p.v.z*p.v.z)))
        p.v.x*=drag;p.v.z*=drag
        if(down< -1.1)p.v.y=max(p.v.y,-down*.068)
      }
      if(p.wall){p.v.x*=.25;p.v.z*=.25}
      energy+=p.v.lengthSq()/p.inv
    }
    // Projection and abrupt contacts at curb edges must never add energy.
    const scale=min(1,sqrt(available/max(energy,1e-8))) * (support>=4 ? .95 : 1)
    for(const p of livePoints)p.v.multiplyScalar(scale)
    // Once the hips hit, extended arms may momentarily brace the torso.
    // Transfer its remaining weight along the lean until a shoulder rests.
    const upright=pelvis.grounded&&chest.x.y-pelvis.x.y>.163*s
    if(upright) {
      scratch.subVectors(neck.x,pelvis.x)
      scratch.y=0
      scratch.multiplyScalar(4.9*step/max(.18,scratch.length()))
      neck.v.add(scratch)
      head.v.add(scratch)
      chest.v.addScaledVector(scratch,.65)
    }
    quiet=!upright&&support>=3&&energy*scale*scale<1.1 ? quiet+step : 0
    sleeping=(age>.58&&quiet>.15)||age>2.85
  }

  // Only the struck region and its neighbors receive a large initial
  // impulse. The remaining motion comes from the incoming pose and gravity.
  function release(hit,direction,force,joint) {
    capture()
    dead=true
    const torque=scratch.subVectors(hit,chest.x).cross(direction).y
    const yaw=clamp(torque*3.6,-1.2,1.2)
    const lateral=sin(((actor.id??0)+1)*13.1+(actor.gait??0)*5.1)*.14
    const speed=force*(mutant ? .87 : 1)
    dx.subVectors(left.hip.x,right.hip.x).normalize()
    dz.crossVectors(dx,dy.subVectors(chest.x,pelvis.x)).normalize()
    for(const p of points) {
      const height=(p.x.y-pelvis.x.y)/s
      const weight=clamp(.87+height*1.02,.025,1.52)
      const local=exp(-p.x.distanceToSquared(hit)/(s*s*.116))
      const impulse=speed*(weight+local*1.75+(joint===p.bone.name ? .70 : 0))
      p.v.multiplyScalar(.51).addScaledVector(direction,impulse)
      p.v.addScaledVector(dx,lateral*weight)
      p.v.x+=yaw*(p.x.z-pelvis.x.z)
      p.v.z-=yaw*(p.x.x-pelvis.x.x)
      p.v.y-=.13*weight
      p.v.clampLength(0,5.8)
    }
    for(const side of sides) {
      const reach=(side===left ? 1 : -1)*min(speed,1.45)
      side.knee.v.addScaledVector(dz,.56)
      side.heel.v.addScaledVector(dz,.13)
      // Distal inertia carries the loose forearms outward on impact.
      side.elbow.v.addScaledVector(dx,reach*.69)
      side.wrist.v.addScaledVector(dx,reach*1.15)
      side.hand.v.addScaledVector(dx,reach*1.32)
    }
  }

  // An underdamped angular spring adds a directional response over whatever
  // pose is playing. Its closed form is stable even at low frame rates.
  let reacting=false
  const active=new Set()
  function strike(hit,direction,force,name) {
    root.updateWorldMatrix(true,true)
    function kick(j,amount) {
      if(!j)return
      const pivot=dx.setFromMatrixPosition(j.bone.matrixWorld)
      dy.subVectors(hit,pivot)
      dy.y=max(.077*s,dy.y)
      dz.crossVectors(dy.normalize(),direction)
      j.bone.parent.getWorldQuaternion(q).invert()
      j.kick.addScaledVector(dz.applyQuaternion(q),amount*force).clampLength(0,11)
      if(!active.has(j))j.overlay.copy(j.base.copy(j.bone.quaternion))
      active.add(j)
    }
    kick(joints.Spine,2.8)
    kick(joints.Chest,3.2)
    kick(joints[name],name==='Head' ? 8 : 5)
    reacting=true
  }
  function recoil(dt) {
    const decay=exp(-15*dt),c=cos(19*dt),a=sin(19*dt)/19
    for(const j of active) {
      const {bend,kick,bone}=j
      // A paused or constant track may leave the previous overlay in place.
      if(bone.quaternion.equals(j.overlay)) bone.quaternion.copy(j.base)
      else j.base.copy(bone.quaternion)
      dx.copy(bend)
      bend.multiplyScalar(c+15*a).addScaledVector(kick,a).multiplyScalar(decay)
      kick.multiplyScalar(c-15*a).addScaledVector(dx,-586*a).multiplyScalar(decay)
      const angle=bend.length()
      if(angle>1e-5)bone.quaternion.premultiply(q.setFromAxisAngle(dy.copy(bend).normalize(),angle))
      j.overlay.copy(bone.quaternion)
      if(angle<.0005&&kick.lengthSq()<.0001) {
        bone.quaternion.copy(j.base)
        j.kick.set(0,0,0);j.bend.set(0,0,0)
        active.delete(j)
      }
    }
    reacting=active.size>0
  }

  return {
    impact(hit,direction,impulse=1,killed=false,joint='Chest') {
      if(dead)return
      if(killed)release(hit,direction,impulse,joint)
      else strike(hit,direction,impulse,joint)
    },
    update(dt) {
      if(sleeping||dt<=0)return sleeping
      if(!dead) {
        if(reacting)recoil(dt)
        sample(dt)
        return false
      }
      carry+=min(.1,dt)
      while(carry+1e-10>=step&&!sleeping) {
        simulate()
        carry-=step
      }
      apply()
      return sleeping
    },
    reset() {
      if(dead) {
        bones.Pelvis.position.copy(origin)
        for(const j of Object.values(joints))j.bone.quaternion.copy(j.local)
      }
      for(const j of active) {
        if(j.bone.quaternion.equals(j.overlay))j.bone.quaternion.copy(j.base)
        j.kick.set(0,0,0);j.bend.set(0,0,0)
      }
      for(const p of points)p.v.set(0,0,0)
      livePoints=points;liveLinks=links;liveLimbs=limbs
      active.clear()
      dead=sleeping=sampled=reacting=false
      age=quiet=carry=0
    }
  }
}

import * as T from 'three'

const {sin,cos,hypot,min,max,atan}=Math
const {smoothstep,clamp,damp}=T.MathUtils
const V=T.Vector3, Q=T.Quaternion

// Analytic two-bone IK, solved in actor space. The knee follows its plane
// in the authored animation, and the ankle retains the original heel roll.
function legChain(bones,side) {
  const thigh=bones['Thigh'+side], shin=bones['Shin'+side], foot=bones['Foot'+side]
  const pelvis=bones.Pelvis
  const a=shin.position.length(), b=foot.position.length()
  const hip=new V(), upper=new V(), lower=new V(), ankle=new V(), target=new V()
  const along=new V(), bend=new V(), knee=new V(), axis=new V()
  const u=new Q(), l=new Q(), f=new Q(), q=new Q(), tilt=new T.Euler()
  const pole=new V(side==='L' ? .18 : -.18,.02,1)
  function read() {
    u.multiplyQuaternions(pelvis.quaternion,thigh.quaternion)
    l.multiplyQuaternions(u,shin.quaternion)
    f.multiplyQuaternions(l,foot.quaternion)
    hip.copy(thigh.position).applyQuaternion(pelvis.quaternion).add(pelvis.position)
    upper.copy(shin.position).applyQuaternion(u)
    lower.copy(foot.position).applyQuaternion(l)
    ankle.copy(hip).add(upper).add(lower)
  }
  function solve(sink,pitch,roll) {
    hip.y+=sink
    along.subVectors(target,hip)
    const d=clamp(along.length(),Math.abs(a-b)+.001,a+b-.003)
    along.normalize()
    const k=(a*a-b*b+d*d)/(2*d)
    // Maintain a gentle outward knee pole even on a nearly straight stride.
    axis.addVectors(upper,lower).normalize()
    bend.copy(upper).addScaledVector(axis,-upper.dot(axis)).addScaledVector(pole,.014)
    bend.addScaledVector(along,-bend.dot(along)).normalize()
    knee.copy(along).multiplyScalar(k).addScaledVector(bend,Math.sqrt(max(0,a*a-k*k)))
    axis.copy(knee).normalize()
    u.premultiply(q.setFromUnitVectors(upper.normalize(),axis))
    axis.copy(along).multiplyScalar(d).sub(knee).normalize()
    l.premultiply(q.setFromUnitVectors(lower.normalize(),axis))
    f.premultiply(q.setFromEuler(tilt.set(pitch,0,roll)))
    thigh.quaternion.copy(pelvis.quaternion).invert().multiply(u)
    shin.quaternion.copy(u).invert().multiply(l)
    foot.quaternion.copy(l).invert().multiply(f)
  }
  return {ankle,target,hip,read,solve,length:a+b,side,anchored:false,step:0,pitch:0,roll:0}
}

export function grounding(actor,bones,height) {
  const legs=[legChain(bones,'L'),legChain(bones,'R')]
  const root=actor.root
  const hipRotation=new Q(),extension=new V()
  let drop=0,previousBrace=0,generation
  return (dt,fade)=>{
    if(fade<=0) return
    if(generation!==actor.generation) {
      generation=actor.generation
      drop=previousBrace=0
      for(const leg of legs) {
        leg.anchored=false
        leg.step=leg.pitch=leg.roll=0
      }
    }
    const {x,y,z}=root.position,scale=root.scale
    const sn=sin(root.rotation.y),cs=cos(root.rotation.y)
    // The grip changes pelvis height and tilt over an idle clip. Blend
    // back to the rig's sole height while the attacker braces on both feet.
    const brace=actor.action==='grab' ? smoothstep(actor.elapsed,0,.19) : 0
    if(!brace && previousBrace)drop*=1-previousBrace
    previousBrace=brace
    let lower=0
    for(const leg of legs) {
      leg.read()
      const {ankle,target,hip}=leg
      const stepZ=ankle.z*(actor.action==='walk' ? actor.strideScale??1 : 1)
      let px=x+cs*ankle.x*scale.x+sn*stepZ*scale.z
      let pz=z+cs*stepZ*scale.z-sn*ankle.x*scale.x
      const phase=(actor.gait+(leg.side==='L'?0:.5))%1
      const reverse=actor.action==='shove' && actor.elapsed<.62
      const walking=actor.action==='walk' || reverse
      const liftoff=actor.mutant ? .54 : .58
      let weight=walking ? 1-smoothstep(phase,.425,liftoff) : 1-smoothstep(ankle.y,.119,.157)
      if(reverse) weight*=smoothstep(phase,0,.079)
      if(brace)weight=max(weight,brace)
      let lift=0
      if(weight===0) leg.anchored=false
      else if(!leg.anchored) {
        leg.anchored=true
        leg.anchorX=px
        leg.anchorZ=pz
      }
      if(leg.anchored) {
        const dx=leg.anchorX-px,dz=leg.anchorZ-pz
        const offset=hypot(dx,dz)
        // A pivot or recovery can put a planted boot beyond the next stance.
        // Lift it, then replant it. Never drag both feet at the same time.
        if(!walking && !brace && fade===1 && !leg.step && offset>.099 && legs.every(l=>!l.step)) leg.step=.001
        if(leg.step) {
          leg.step+=dt/.21
          weight*=1-smoothstep(leg.step,0,1)
          lift=.043*sin(Math.PI*min(1,leg.step))
          if(leg.step>=1) {leg.step=0;leg.anchored=false}
        }
        const hold=weight*min(1,.146/max(.0001,offset))
        px+=dx*hold
        pz+=dz*hold
      } else leg.step=0
      const terrain=clamp((height(px,pz)-y)/scale.y,-.22,.22)
      target.set((cs*(px-x)-sn*(pz-z))/scale.x,ankle.y+terrain+lift,
        (sn*(px-x)+cs*(pz-z))/scale.z)
      if(walking && !reverse && actor.limp && ((leg.side==='L')===(actor.lead>0))) {
        // Let the weak foot skim the surface on its forward swing. Both
        // contact intervals stay locked to the authored heel strikes.
        const swing=smoothstep(phase,liftoff,.72)*(1-smoothstep(phase,.86,1))
        target.y-=swing*actor.limp*.58*clamp(ankle.y-.115,0,.13)
      }
      target.y+=(.103-ankle.y)*brace
      target.lerp(ankle,1-fade)
      const slope=height(px+.11*sn,pz+.11*cs)-height(px-.11*sn,pz-.11*cs)
      const cross=height(px+.08*cs,pz-.08*sn)-height(px-.08*cs,pz+.08*sn)
      leg.pitch=damp(leg.pitch,clamp(-atan(slope/.22),-.34,.34)*weight,17,dt)
      leg.roll=damp(leg.roll,clamp(atan(cross/.16),-.23,.23)*weight,17,dt)
      lower=min(lower,leg.length-.007-hip.distanceTo(target))
    }
    drop=damp(drop,max(-.137,lower),lower<drop ? 31 : 12,dt)
    const sink=drop*fade
    bones.Pelvis.position.y+=sink
    // Straighten through the waist to keep the grip and head at their
    // original heights when the hips have to lower to reach the ground.
    if(brace && sink) {
      hipRotation.copy(bones.Pelvis.quaternion).invert()
      bones.Spine.position.add(extension.set(0,-sink*brace,0).applyQuaternion(hipRotation))
    }
    for(const leg of legs) leg.solve(sink,leg.pitch*fade,leg.roll*fade)
  }
}

import {Euler,Quaternion,Vector3,MathUtils} from 'three'

const {clamp,smoothstep}=MathUtils
const {sin,cos,exp,sqrt,max}=Math

// The hands reach for the player's shoulders in actor space. Preserve both
// forearm lengths and use an outward elbow pole, even during a low grab.
function reachArm(bones,side) {
  const id=side>0 ? 'L':'R'
  const shoulder=bones['UpperArm'+id],elbow=bones['LowerArm'+id]
  const wrist=bones['Hand'+id],digits=bones['Fingers'+id]
  const upper=elbow.position.length(),lower=wrist.position.length()
  const upperAxis=elbow.position.clone().normalize()
  const lowerAxis=wrist.position.clone().normalize()
  const palmAxis=digits.position.clone().normalize()
  const from=new Vector3(),aim=new Vector3(),pole=new Vector3(),joint=new Vector3()
  const q=new Quaternion(),u=new Quaternion(),l=new Quaternion(),hand=new Quaternion()
  return (chest,rotation,height,distance,grip,swivel,bite)=>{
    shoulder.position.z+=(.033-shoulder.position.z)*grip
    shoulder.position.y+=(.144-shoulder.position.y)*grip
    from.copy(shoulder.position).applyQuaternion(rotation).add(chest)
    aim.set(side*(.207+.012*swivel),height-.18+side*.026+.012*swivel-.041*bite,
      clamp(distance-.318,.53,.79)+.015*swivel).sub(from)
    const d=clamp(aim.length(),.205,upper+lower-.007)
    aim.normalize()
    pole.set(side*.89,-.74,-.17)
    pole.addScaledVector(aim,-pole.dot(aim)).normalize()
    const along=(upper*upper-lower*lower+d*d)/(2*d)
    joint.copy(aim).multiplyScalar(along).addScaledVector(pole,sqrt(max(0,upper*upper-along*along)))
    u.setFromUnitVectors(upperAxis,pole.copy(joint).normalize())
    l.setFromUnitVectors(lowerAxis,aim.multiplyScalar(d).sub(joint).normalize())
    hand.setFromUnitVectors(palmAxis,pole.set(-side*.36,.26+.13*bite,1).normalize())
    shoulder.quaternion.slerp(q.copy(rotation).invert().multiply(u),grip)
    elbow.quaternion.slerp(q.copy(u).invert().multiply(l),grip)
    wrist.quaternion.slerp(q.copy(l).invert().multiply(hand),grip)
    digits.rotation.x+=grip*(.32+.23*bite)
  }
}

export function grapplePose(actor,bones) {
  const arms=[reachArm(bones,1),reachArm(bones,-1)]
  const {Pelvis,Spine,Chest,Head,Neck,Jaw}=bones
  const chest=new Vector3(),scratch=new Vector3()
  const rotation=new Quaternion(),q=new Quaternion(),e=new Euler()
  let grip=0,generation
  function turn(bone,x,y,z) {
    bone.quaternion.slerp(q.setFromEuler(e.set(x,y,z)),grip)
  }
  return (dt,phase)=>{
    if(actor.eyeHeight===undefined) return
    if(generation!==actor.generation) {grip=0;generation=actor.generation}
    const {action,elapsed}=actor
    if(action==='grab') grip=1
    else if(action==='lunge' && !actor.swipe) grip=smoothstep(phase,.155,.445)*(1-smoothstep(phase,.465,.73))
    else if(action==='shove') grip=1-smoothstep(elapsed,0,.187)
    else grip=max(0,grip-dt*6.7)
    if(action==='shove') {
      const shock=sin(Math.PI*clamp(elapsed/.53,0,1))
      Spine.rotation.x-=.27*shock
      Chest.rotation.z+=.116*shock
      Head.rotation.x-=.24*shock
    }
    if(!grip)return
    const time=action==='grab' ? elapsed : 0
    const breath=sin(time*5.37),sway=sin(time*3.74+actor.id)
    // The face drives forward on the same beat as the recurring struggle.
    const bite=exp(-11*(1-cos((time-.9)*Math.PI*2/1.15)))
    const h=clamp(actor.eyeHeight,1.16,1.61)
    const sink=clamp(1.52-h,-.038,.26)
    Pelvis.position.lerp(scratch.set(.017*sway,.88-sink+.008*breath,.076+.03*bite),grip)
    turn(Pelvis,.02,0,.015*sway)
    turn(Spine,.395+.061*bite,.036*sway,.014*breath)
    turn(Chest,.199+.054*bite,.026*breath,0)
    turn(Neck,-.37+.09*bite,-.042*sway,-.064*sway)
    turn(Head,-.304+.034*breath+.26*bite,.052*breath,-.081*sway)
    turn(Jaw,.215+.105*breath-.14*bite,0,0)
    rotation.copy(Pelvis.quaternion)
    chest.copy(Spine.position).applyQuaternion(rotation).add(Pelvis.position)
    rotation.multiply(Spine.quaternion)
    chest.add(scratch.copy(Chest.position).applyQuaternion(rotation))
    rotation.multiply(Chest.quaternion)
    for(const reach of arms) reach(chest,rotation,h,actor.distance,grip,breath,bite)
  }
}

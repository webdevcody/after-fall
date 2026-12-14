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
  return (chest,rotation,height,distance,grip,swivel,bite,lead,sweep)=>{
    shoulder.position.z+=(.033-shoulder.position.z)*grip
    shoulder.position.y+=(.144-shoulder.position.y)*grip
    from.copy(shoulder.position).applyQuaternion(rotation).add(chest)
    // Keep one hand high beside the lens, the other lower on the vest.
    // Let fingers tighten separately as each shoulder takes the weight.
    const active=side*lead
    if(sweep!==undefined) {
      // Draw back wide, cut across the lens, then carry the wrist through.
      const arc=sin(Math.PI*sweep)
      const high=lead===0
      aim.set(side*(high ? .19 : .68-1.16*sweep),
        height+(high ? .52-1.17*sweep : .14-.48*sweep),
        .23+arc*clamp(distance-.39,.33,.76)).sub(from)
    } else aim.set(side*(.263+.013*swivel-.02*bite),height-.155+active*.064+.013*swivel-.04*bite,
      clamp(distance-.324+active*.022,.493,.79)+.012*swivel).sub(from)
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
    digits.rotation.x+=grip*(.33+.26*bite+.058*swivel)
  }
}

export function grapplePose(actor,bones) {
  const arms=[reachArm(bones,1),reachArm(bones,-1)]
  const {Pelvis,Spine,Chest,Head,Neck,Jaw}=bones
  const chest=new Vector3(),scratch=new Vector3(),waist=Spine.position.clone()
  const rotation=new Quaternion(),q=new Quaternion(),e=new Euler()
  let grip=0,first=0,second=0,time=0,generation
  function turn(bone,x,y,z) {
    bone.quaternion.slerp(q.setFromEuler(e.set(x,y,z)),grip)
  }
  function chestTransform() {
    rotation.copy(Pelvis.quaternion)
    chest.copy(Spine.position).applyQuaternion(rotation).add(Pelvis.position)
    rotation.multiply(Spine.quaternion)
    chest.add(scratch.copy(Chest.position).applyQuaternion(rotation))
    rotation.multiply(Chest.quaternion)
  }
  return (dt,phase)=>{
    Spine.position.copy(waist) // Clear the previous frame’s terrain compensation.
    if(actor.eyeHeight===undefined) return
    if(generation!==actor.generation) {grip=first=second=time=0;generation=actor.generation}
    const {action,elapsed}=actor
    const lead=actor.strikeSide??1
    if(action==='grab') {
      time=elapsed
      grip=first=second=1
    } else if(action==='lunge' && !actor.swipe) {
      time=0
      const missed=1-smoothstep(phase,.465,.73)
      grip=smoothstep(phase,.13,.444)*missed
      first=smoothstep(phase,.079,.355)*missed
      second=smoothstep(phase,.198,.451)*missed
    } else if(action==='shove') {
      time+=dt
      grip=1-smoothstep(elapsed,0,.19)
      first=1-smoothstep(elapsed,.046,.248)
      second=1-smoothstep(elapsed,0,.162)
    } else {
      grip=max(0,grip-dt*6.7)
      first=max(0,first-dt*6.1)
      second=max(0,second-dt*7.4)
    }
    if(action==='shove') {
      const shock=sin(Math.PI*clamp(elapsed/.53,0,1))
      Spine.rotation.x-=.27*shock
      Chest.rotation.z+=.116*shock
      Head.rotation.x-=.24*shock
    }
    if(action==='lunge' && actor.swipe && actor.styleName!=='shock' && !actor.crawling) {
      const heavy=actor.styleName==='maul'
      const weight=smoothstep(phase,0,.22)*(1-smoothstep(phase,.62,.96))
      const sweep=smoothstep(phase,.25,.67)
      const twist=lead*(.48-1.04*sweep)*weight
      Chest.rotation.y+=heavy ? twist*.18 : twist
      Spine.rotation.x+=(heavy ? .54 : .24)*(sweep-.33)*weight
      Neck.rotation.y-=twist*.28
      chestTransform()
      const h=clamp(actor.eyeHeight,1.1,1.6)
      for(let i=0;i<2;i++) {
        const side=i===0 ? 1 : -1
        if(heavy || lead===side)arms[i](chest,rotation,h,actor.distance,weight,0,0,heavy ? 0 : lead,sweep)
      }
      return
    }
    if(!grip && !first && !second)return
    const breath=sin(time*5.37+actor.id),sway=sin(time*3.74+actor.id)
    const pull=sin((time-.325)*Math.PI/1.15)*lead
    // The face drives forward on the same beat as the recurring struggle.
    const bite=exp(-11*(1-cos((time-.9)*Math.PI*2/1.15)))
    const h=clamp(actor.eyeHeight,1.16,1.61)
    const sink=clamp(1.52-h,-.038,.26)
    Pelvis.position.lerp(scratch.set(.022*pull,.892-sink+.008*breath,.099+.044*bite),grip)
    turn(Pelvis,.02,0,.015*sway)
    turn(Spine,.427+.061*bite,.042*sway,.041*pull)
    turn(Chest,.213+.054*bite,-.113*lead+.033*breath,.039*pull)
    turn(Neck,-.378+.09*bite,.07*lead-.042*sway,-.074*sway)
    turn(Head,-.335+.034*breath+.206*bite,.063*breath+.046*lead,-.089*sway-.101*pull)
    turn(Jaw,.227+.096*breath-.14*bite,.025*pull,0)
    chestTransform()
    arms[0](chest,rotation,h,actor.distance,lead>0 ? first : second,breath,bite,lead)
    arms[1](chest,rotation,h,actor.distance,lead>0 ? second : first,-breath,bite,lead)
  }
}

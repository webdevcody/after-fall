import {MathUtils,Quaternion,Vector3} from 'three'

const {smoothstep}=MathUtils
const {cos,PI}=Math

// Additional poses operate in the authored rig's bind frame. Keep the base
// clip's leg contacts and twist in each arm, aiming the long bones only.
export function threatMotion(actor,bones) {
  const torso=new Quaternion(),arm=new Quaternion(),q=new Quaternion(),r=new Quaternion(),zero=new Quaternion()
  const v=new Vector3(),goal=new Vector3(),front=new Vector3(0,0,1)
  const sides=['L','R'].map(k=>({
    sign:k==='L'?1:-1,upper:bones['UpperArm'+k],elbow:bones['LowerArm'+k],wrist:bones['Hand'+k]
  }))
  function aim(parent,joint,child,x,y,z,weight) {
    v.copy(child.position).normalize()
    goal.set(x,y,z).normalize()
    // Aim through a forward reference. The authored heavy arm crosses
    // the opposite direction during a slam, where a shortest arc can flip.
    q.setFromUnitVectors(v,front)
    q.premultiply(r.setFromUnitVectors(front,goal))
    q.premultiply(r.copy(parent).invert())
    joint.quaternion.slerp(q,weight)
  }
  return ()=>{
    if(actor.crawling || actor.hp<=0)return
    const runner=actor.role==='runner' && actor.action==='walk'
    const slam=actor.role==='boss' && actor.action==='lunge' && actor.styleName==='shock'
    if(!runner && !slam)return
    const t=actor.elapsed/actor.duration,cycle=actor.gait*2*PI
    const f=runner?smoothstep(actor.elapsed,0,.16):0
    const rush=actor.rush??0
    const load=smoothstep(t,0,.28)*(1-smoothstep(t,.335,.459))
    const drop=smoothstep(t,.335,.45)*(1-smoothstep(t,.56,.9))
    const strike=Math.exp(-((t-.457)**2)/.00145)
    const weight=Math.min(1,load+drop)
    if(slam) {
      bones.Spine.quaternion.slerp(zero,weight)
      bones.Chest.quaternion.slerp(zero,weight)
      bones.Neck.quaternion.slerp(zero,weight*.86)
      bones.Head.quaternion.slerp(zero,weight*.9)
    }
    const lean=runner?(.125+.12*rush)*f:-.3*load+1.495*drop+.244*strike
    bones.Spine.rotation.x+=lean*.67
    bones.Chest.rotation.x+=lean*.33
    bones.Head.rotation.x-=lean*.62
    bones.Chest.rotation.y+=.2*cos(cycle+.55)*f
    torso.copy(bones.Pelvis.quaternion).multiply(bones.Spine.quaternion).multiply(bones.Chest.quaternion)
    for(const {sign:s,upper,elbow,wrist} of sides){
      if(runner){
        // The reaching hand advances as the opposite boot lands.
        const beat=-s*cos(cycle+.37)
        aim(torso,upper,elbow,s*.22,-.79,beat*(.89+.23*rush),f*.77)
        arm.copy(torso).multiply(upper.quaternion)
        aim(arm,elbow,wrist,-s*.16,-.22+.56*beat,.86+.16*beat,f*.82)
      } else {
        // Sweep outwards before folding in. This keeps the raised hand
        // clear of the face and gives the player a readable windup.
        const forward=load*drop*4
        const pull=s>0?drop:0
        aim(torso,upper,elbow,s*(.42-.25*pull),.96*load-.75*drop,.32*load+.62*drop+.5*forward-.33*pull,weight)
        arm.copy(torso).multiply(upper.quaternion)
        aim(arm,elbow,wrist,-s*.15,.91*load-.95*drop,-.31*load+.19*drop+1.1*forward,weight)
        wrist.quaternion.slerp(zero,weight)
      }
    }
  }
}

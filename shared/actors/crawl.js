import {Vector3,Quaternion,Euler,MathUtils} from 'three'

const V=Vector3,Q=Quaternion
const {sin,cos,max,min,sqrt,PI}=Math
const {smoothstep,clamp,damp}=MathUtils

// Work in actor space. A hand or boot has a desired contact point, a pair
// of fixed bone lengths and an outward elbow/knee pole. The start pose can
// be any point in a stride or an interrupted attack.
function chain(root,bones,id,arm) {
  const upper=bones[(arm?'UpperArm':'Thigh')+id]
  const lower=bones[(arm?'LowerArm':'Shin')+id]
  const end=bones[(arm?'Hand':'Foot')+id]
  const digits=arm && bones['Fingers'+id]
  const a=lower.position.length(), b=end.position.length()
  const first=lower.position.clone().normalize(),second=end.position.clone().normalize()
  const finger=digits && digits.position.clone().normalize()
  const from=new V(),dir=new V(),pole=new V(),middle=new V(),origin=new V(),elbow=new V()
  const north=new V(),socket=upper.position.clone(),initialSocket=new V()
  const startA=new Q(),startB=new Q(),startEnd=new Q(),parent=new Q()
  const tmp=new Q(),axis=new V(),delta=new V(),rotation=new Q(),goal=new Q(),inv=new Q()
  function capture() {
    initialSocket.copy(upper.position)
    root.worldToLocal(end.getWorldPosition(origin))
    root.worldToLocal(lower.getWorldPosition(elbow))
    root.getWorldQuaternion(inv).invert()
    upper.getWorldQuaternion(startA).premultiply(inv)
    lower.getWorldQuaternion(startB).premultiply(inv)
    end.getWorldQuaternion(startEnd).premultiply(inv)
  }
  function align(link,rest,aim,source,weight) {
    goal.setFromUnitVectors(rest,aim)
    if(weight<1) {
      // Preserve twist from the sampled keyframes until the pull takes over.
      axis.copy(rest).applyQuaternion(source).normalize()
      rotation.setFromUnitVectors(axis,aim).multiply(source).slerp(goal,weight)
    } else rotation.copy(goal)
    link.quaternion.copy(parent).invert().multiply(rotation)
    parent.copy(rotation)
  }
  function solve(target,bend,endRotation,weight,floor,clearance) {
    upper.position.lerpVectors(initialSocket,socket,weight)
    root.worldToLocal(upper.getWorldPosition(from))
    root.getWorldQuaternion(inv).invert()
    upper.parent.getWorldQuaternion(parent).premultiply(inv)
    dir.lerpVectors(origin,target,weight).sub(from)
    const d=clamp(dir.length(),Math.abs(a-b)+.003,a+b-.003)
    dir.normalize()
    const along=(a*a-b*b+d*d)/(2*d)
    const height=sqrt(max(0,a*a-along*along))
    pole.subVectors(elbow,from).normalize().lerp(bend,weight)
    pole.addScaledVector(dir,-pole.dot(dir)).normalize()
    middle.copy(dir).multiplyScalar(along).addScaledVector(pole,height)
    // Rotate the bend on its circle of reachable positions when an elbow
    // or a knee would intersect the street. Segment lengths stay unchanged.
    const ground=floor(from.x+middle.x,from.z+middle.z)+clearance
    if(ground>from.y+middle.y && Math.abs(dir.y)<.997) {
      north.set(0,1,0).addScaledVector(dir,-dir.y).normalize()
      const rise=clamp((ground-from.y-dir.y*along)/(height*north.y),-1,1)
      pole.addScaledVector(north,-pole.dot(north)).normalize()
      pole.multiplyScalar(sqrt(max(0,1-rise*rise))).addScaledVector(north,rise)
      middle.copy(dir).multiplyScalar(along).addScaledVector(pole,height)
    }
    align(upper,first,delta.copy(middle).normalize(),startA,weight)
    dir.multiplyScalar(d).sub(middle).normalize()
    align(lower,second,dir,startB,weight)
    tmp.copy(startEnd).slerp(endRotation,weight)
    end.quaternion.copy(parent).invert().multiply(tmp)
  }
  return {capture,solve,finger,digits}
}

export function crawlDriver(actor,bones,height) {
  const {root,mutant}=actor
  const {Pelvis,Spine,Chest,Neck,Head,Jaw}=bones
  const sides=[1,-1].map(sign=>{
    const id=sign>0?'L':'R'
    return {sign,arm:chain(root,bones,id,true),leg:chain(root,bones,id,false)}
  })
  const joints=Object.values(bones).filter(b=>b.isBone||b.isGroup)
    .map(b=>({b,p:b.position.clone(),q:b.quaternion.clone(),initial:b.quaternion.clone()}))
  const start=new Map(joints.map(j=>[j.b,j.initial]))
  const pelvisStart=new V(),target=new V(),pole=new V(),facing=new Q(),angles=new Euler()
  let time=0,pull=0,trapped=0,sway=0,active=false
  let sn,cs
  function floor(x,z) {
    const p=root.position,s=root.scale
    return clamp((height(p.x+cs*x*s.x+sn*z*s.z,p.z+cs*z*s.z-sn*x*s.x)-p.y)/s.y,-.24,.24)
  }
  function reset() {
    if(!active)return
    for(const {b,p,q} of joints) {
      b.position.copy(p)
      b.quaternion.copy(q)
    }
    active=false
  }
  function begin() {
    time=pull=trapped=sway=0
    active=true
    pelvisStart.copy(Pelvis.position)
    for(const {b,initial} of joints)initial.copy(b.quaternion)
    for(const {arm,leg} of sides) {arm.capture(); leg.capture()}
  }
  function turn(b,x,y,z,weight) {
    if(!b)return
    facing.setFromEuler(angles.set(x,y,z))
    b.quaternion.copy(start.get(b)).slerp(facing,weight)
  }
  function pose(dt) {
    time+=dt
    const {action,elapsed,gait,duration}=actor
    sn=sin(root.rotation.y)
    cs=cos(root.rotation.y)
    const down=smoothstep(time,.02,.61)
    const tip=smoothstep(time,.115,.716)
    const hit=action==='hit' && time>.87 ? sin(PI*min(1,elapsed/duration)) : 0
    const shove=action==='shove' ? sin(PI*min(1,elapsed/.67)) : 0
    const dead=action==='fall' ? smoothstep(elapsed,0,.74) : 0
    const attack=action==='lunge' ? smoothstep(elapsed/duration,0,.46)*(1-smoothstep(elapsed/duration,.48,.87)) : 0
    const held=action==='grab'
    pull=damp(pull,held ? 1 : attack,held ? 21 : 13,dt)
    trapped=damp(trapped,held ? 1 : 0,17,dt)
    sway=damp(sway,action==='walk' ? 1 : 0,9,dt)
    const cycle=gait*2*PI
    const side=actor.strikeSide||1
    const struggle=trapped*(.5+.5*cos((elapsed-.9)*2*PI/1.15))**7
    const breath=sin(time*4.34+actor.id)
    const drag=sin(cycle-.7)*sway
    const twist=.072*drag+.058*shove-.082*struggle*side
    // Buckle onto the knees, then catch the forward weight on the hands.
    // The lumbar spine rocks with each pull as the trailing leg drags.
    const pitch=1.45+.053*breath-.118*pull+.08*shove+.11*dead
    const hipZ=-.168+.047*pull-.088*shove+.01*breath
    const lift=.177+.012*breath+.026*pull+.014*drag**2+.025*hit
    const dip=.031*sin(PI*smoothstep(time,.445,.77))
    Pelvis.position.lerpVectors(pelvisStart,target.set(.033*drag,floor(0,hipZ)+lift-dip,hipZ),down)
    turn(Pelvis,pitch,.118*drag,twist,tip)
    turn(Spine,-.259-.034*breath-.131*pull+.096*shove+.24*dead,-.119*drag,.045*breath,tip)
    turn(Chest,(Spine?-.179:-.413)-.138*pull+.057*struggle+.096*shove+.128*dead,
      .16*drag+.12*struggle*side,.093*drag-.157*hit,tip)
    turn(Neck,-.643+.11*pull+.11*shove+.13*dead,0,-.048*drag,tip)
    const watch=1-smoothstep(actor.distance??10,1.23,4.9)
    turn(Head,-.46-.32*watch-.074*breath+.23*struggle-.18*hit+.46*dead,
      .52*(actor.turnLead||0)+.066*breath+.62*dead,.126*drag-.137*side+.2*hit,tip)
    turn(Jaw,.165+.103*breath+.22*pull-.24*struggle,0,0,tip)
    for(const {sign,leg,arm} of sides) {
      // A severed leg no longer contributes thrust. The remaining leg
      // flexes at the knee and trails on the outer edge of the boot.
      const intact=!(actor.lost&(sign>0 ? 4 : 8))
      const trail=intact ? .053*drag*sign : 0
      const x=sign*(.199+.032*breath+.053*dead)
      const z=hipZ-.731+trail+.066*shove
      target.set(x,floor(x,z)+.123+.011*trail,z)
      pole.set(sign*.92,-.082,.38)
      facing.setFromEuler(angles.set(.053,sign*1.895,-sign*.48))
      leg.solve(target,pole,facing,smoothstep(time,.014,.61),floor,.102)

      // Each stance travels exactly the distance advanced by the root.
      // The recovery lifts the hand, reaches, then plants the palm again.
      const phase=(gait+(sign>0 ? 0 : .5))%1
      const swing=smoothstep(phase,.57,1)
      const phaseZ=phase<=.57 ? .622-.746*phase : .197+.425*swing
      const sw=sin(swing*PI)*sway
      const armLost=actor.lost&(sign>0 ? 1 : 2)
      const lead=sign===side
      const reach=pull*(lead ? 1 : .58)
      const ax=sign*(.309+.075*sw+.093*shove-.173*reach+.13*dead)
      const az=.396+(phaseZ-.396)*sway+(.802-.396)*reach-.19*shove-.23*dead
      const palm=mutant && sign>0 ? .149 : .09
      const ay=floor(ax,az)+palm+.139*sw+.198*reach+.034*struggle+.067*shove
      pole.set(sign*.48,-.31,-1)
      facing.setFromUnitVectors(arm.finger,target.set(-.036*sign,-.074+reach*.47,1).normalize())
      target.set(ax,ay,az)
      if(armLost)target.set(sign*.43,floor(sign*.43,.19)+.166,.19+.087*drag)
      arm.solve(target,pole,facing,smoothstep(time,.066,.618),floor,mutant && sign>0 ? .157 : .085)
      turn(arm.digits,.228+.21*reach+.121*struggle,0,.036*sign,tip)
    }
  }
  return {begin,reset,pose}
}

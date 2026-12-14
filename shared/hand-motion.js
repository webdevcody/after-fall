// Camera-local inertia in centimeters. Integrate an underdamped spring in
// closed form so a dropped frame does not add energy to the hand motion.
const {sin,cos,exp,sqrt,PI,atan2}=Math
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const damp=(a,b,rate,dt)=>b+(a-b)*exp(-rate*dt)

function spring(rate,damping,start=0){
  let x=start,v=0
  const drag=damping*rate
  const omega=rate*sqrt(1-damping*damping)
  return {
    snap(value){x=value;v=0},
    kick(speed){v+=speed},
    move(target,dt){
      const gap=x-target
      const c=cos(omega*dt),s=sin(omega*dt)/omega,k=exp(-drag*dt)
      x=target+k*(gap*c+(v+drag*gap)*s)
      v=k*(v*c-(v*drag+rate*rate*gap)*s)
      return x
    }
  }
}

export function handMotion({camera,state,survivors}){
  const turn=spring(21,.73),tilt=spring(23,.76),step=spring(20,.46)
  const lift=spring(26,.83),lower=spring(11,.95)
  const sensed=typeof survivors?.visibleThreat==='function'
  const out={low:sensed?1:0,roll:0,x:0,y:0,z:0,alert:0,activity:0}
  let yaw=camera.rotation.y,pitch=camera.rotation.x
  let quick=0,hold=0,check=0,alert=0,exertion=0,breath=0
  state.exertion=state.breathPhase=0
  lift.snap(sensed?0:1)
  lower.snap(sensed?0:1)
  function event(name,data={}){
    switch(name){
      case 'shot':
        // React on the input frame without teleporting from offscreen.
        // Only faster while the hand is still coming out of low carry.
        hold=2.3
        quick=.105
        break
      case 'swing':
        hold=2.3
        // Keep the actual relaxed height as the start of the longer arc.
        // Its anticipation brings the hand fully into view before contact.
        if(state.weapon==='sword')break
        lift.snap(1)
        lower.snap(1)
        break
      case 'weapon': hold=Math.max(hold,1.7); break
      case 'reload': hold=Math.max(hold,(data.duration||1.65)+.67); break
      case 'hurt':
      case 'enemyAttack':
      case 'shove':
        hold=Math.max(hold,1.8)
        alert=1
        break
      case 'step':
        step.kick(data.running?-7.8:data.crouching?-2.7:-5.4)
        break
      case 'jump': step.kick(-39);break
      case 'land': step.kick(-28);break
    }
  }
  function update(dt){
    const moving=state.moving&&state.grounded
    const run=moving&&state.running
    const calm=state.reducedMotion?.16:1
    hold=Math.max(0,hold-dt)
    alert=damp(alert,0,.97,dt)
    check-=dt
    // A slight delay before lowering prevents bobbing at doorway edges.
    if(sensed&&check<=0){
      check=.092
      const target=survivors.visibleThreat()
      if(target){
        const p=camera.position
        const near=clamp(1-Math.hypot(p.x-target.x,p.y-target.y,p.z-target.z)/12,0,1)
        hold=Math.max(hold,1.3)
        alert=Math.max(alert,.32+.68*near)
      }
    }
    const raised=!sensed||hold>0||state.aiming||state.reloading||state.grabbed
    let ready
    if(raised){
      ready=lift.move(1,dt+1.06*Math.min(dt,quick))
      quick=Math.max(0,quick-dt)
      lower.snap(ready)
    }else{
      ready=lower.move(0,dt)
      lift.snap(ready)
    }
    const dyaw=camera.rotation.y-yaw
    const viewing=camera.rotation.x-(state.shotLift||0)
    const dpitch=viewing-pitch
    yaw=camera.rotation.y
    pitch=viewing
    const horizontal=turn.move(clamp(1.34*atan2(sin(dyaw),cos(dyaw))/dt,-6.6,6.6),dt)
    const vertical=tilt.move(clamp(-1.36*dpitch/dt,-5.6,5.6),dt)
    const impact=step.move(0,dt)
    // Asymmetric breathing, with a slow exhale after a sprint. Audio shares
    // this clock; it stops with the game and resumes at the same phase.
    const effort=Math.max(run?1:moving?.22:0,alert*.64,state.grabbed?1:0,
      .76*clamp(1-(state.health??100)/60,0,1))
    exertion=damp(exertion,effort,effort>exertion?2.1:.49,dt)
    breath=(breath+dt*(1.55+1.85*exertion))%(2*PI)
    state.exertion=exertion
    state.breathPhase=breath
    const rise=-cos(breath)+.12*sin(2*breath-.46)
    const heave=rise*(.16+.29*exertion)
    const phase=state.stridePhase||0,pace=state.strideWeight||0
    const lateral=.34*pace*sin(phase-.85)
    const carry=pace*cos(2*phase-1.58)
    out.low=clamp(1-ready,0,1)
    out.roll=calm*(.012*horizontal-.4*(state.roll||0)+.013*lateral+.004*rise)
    out.x=calm*(horizontal+.081*sin(breath-.65)+lateral)
    out.y=calm*(vertical+impact+heave+.51*carry)+(state.shoulderRise||0)
    out.z=calm*(.32*impact-.31*heave+.33*Math.abs(horizontal)+.26*carry)
    out.alert=alert
    out.activity=calm
    return out
  }
  return {event,update}
}

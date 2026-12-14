// Shared camera response, usable by both renderers without Three.js.
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x))
const lerp=(a,b,t)=>(1-t)*a+t*b
const damp=(a,b,rate,dt)=>lerp(a,b,1-Math.exp(-rate*dt))

// Critically damped tracks in closed form. The shoulder leads the head
// briefly, then both arrive at the same point. Reversing partway through
// carries their velocities across the change without stacking impulses.
function follow(track,target,rate,dt){
  const gap=track.x-target
  const v=track.v+rate*gap
  const decay=Math.exp(-dt*rate)
  track.x=target+(gap+dt*v)*decay
  track.v=(track.v-rate*dt*v)*decay
  return track.x
}

// Keep player heading and collision independent of lens movement. Pitch impulses
// are removed by controls before applying the next frame's look delta.
export function carriage(){
  let phase=0,pace=0,bank=0,kick=0,bump=0,roll=0
  const lead={x:0,v:0},settle={x:0,v:0}
  let interrupted=false
  function event(name){
    if(name==='land')bump=-.078
    if(name==='grab'||name==='hurt')kick=.061
    if(name==='shove')kick=-.047
  }
  function update(s,dt,turn,strafe){
    const amount=s.reducedMotion?0:s.aiming?.24:1
    const target=s.grounded&&!s.grabbed?Math.min(s.speed/3.4,1.45):0
    phase+=target*dt*(s.running?9.2:11.1)
    pace=damp(pace,target,12,dt)
    bank=damp(bank,clamp(turn,-4,4)*.011-strafe*.026,9,dt)
    roll=damp(roll,bank+.024*Math.sin(phase)*pace+kick*1.8,18,dt)
    const breath=Math.sin(s.breathPhase??0)*(.002+.004*(s.exertion??0))
    const bob=Math.cos(phase*2+.28)*pace
    kick=damp(kick,0,11,dt)
    bump=damp(bump,0,10,dt)
    // Carry the authored shoulder arc into the horizon only. Rotation
    // about the optical axis leaves the center of the view invariant.
    const sway=clamp(s.swingSway??0,-1,1)
    const drive=clamp(s.swingDrive??0,0,1)
    const contact=clamp(s.swingImpact??0,0,1)
    const shoulder=sway*(.025+.012*drive-.008*contact)
    const long=s.weapon==='carbine'||s.weapon==='ak'||s.weapon==='scatter'
    const blocked=!long||s.reducedMotion||s.grabbed||s.pinned||s.reloading||s.running||
      (s.mode&&s.mode!=='playing')
    const focus=s.aiming?1:0
    let rise=0
    if(blocked||interrupted){
      lead.x=settle.x=focus
      lead.v=settle.v=0
    }else{
      const timing=focus?1:.79
      rise=follow(lead,focus,51*timing,dt)-follow(settle,focus,23*timing,dt)
      if(Math.abs(rise)<.0001)rise=0
    }
    interrupted=!!blocked
    // Lift the foreground relative to the eye, without changing camera
    // position, pitch or heading. Only the horizon rolls around the ray.
    s.shoulderRise=rise*(rise>0?5.4:1.56)
    s.roll=(roll+shoulder)*amount-rise*(rise>0?.037:.021)
    return {
      pitch:amount*(breath+kick+.008*bob+.32*bump),
      height:amount*(.026*bob+breath*1.4+bump)
    }
  }
  return {event,update}
}

// Fall under gravity until the shoulder hits the ground, then recoil once.
export function collapse(start,ground,t,reduced){
  if(reduced)return start
  const duration=Math.sqrt(Math.max(.01,start.y-ground-.24)/4.9)
  const u=Math.min(t/duration,1)
  const fall=u*u,after=Math.max(0,t-duration)
  const rebound=Math.exp(-8*after)*Math.sin(18*after)
  return {
    y:lerp(start.y,ground+.24,fall)+.105*rebound,
    pitch:lerp(start.pitch,.54,u*(2-u))-.13*rebound,
    roll:lerp(start.roll,-1.21,fall)+.23*rebound
  }
}

export function cameraEye(eye,state,dt){
  // Pinned players drop toward the pavement. The feet remain the collision anchor.
  const target=state.pinned?.60:state.crouching?.94:1.57
  return damp(eye,target,state.pinned?20:15,dt)
}

// A low grab pulls the view down to the crawler's face. Return to the
// previous pitch on release, letting the player's first look take priority.
export function focusPitch(){
  let restore=null
  return (pitch,dt,low,dy,range,manual=false)=>{
    if(dy!=null){
      restore=low?(restore??Math.max(-.5,pitch)):null
      const height=low?dy+.065:clamp(dy,-.36,.35)
      return damp(pitch,Math.atan2(height,Math.max(.18,range)),low?8:13,dt)
    }
    if(manual||restore===null||Math.abs(restore-pitch)<.001){
      restore=null
      return pitch
    }
    return damp(pitch,restore,6.5,dt)
  }
}

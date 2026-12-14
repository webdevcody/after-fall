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

// The lens settles before the next action can be accepted. This offset
// never feeds the input angle or carries over to the next animation.
const response={pistol:[.0026,.158],deagle:[.0038,.183],carbine:[.0018,.098],
  ak:[.0024,.134],scatter:[.0042,.208]}

// Keep player heading and collision independent of lens movement. Pitch impulses
// are removed by controls before applying the next frame's look delta.
export function carriage(){
  let phase=0,pace=0,bank=0,kick=0,bump=0,roll=0,age=1
  const lead={x:0,v:0},settle={x:0,v:0}
  let interrupted=false
  function event(name){
    if(name==='shot')age=0
    if(name==='grab'||name==='weapon'||name==='death')age=1
    if(name==='land')bump=-.078
    if(name==='grab'||name==='hurt')kick=.061
    if(name==='shove')kick=-.047
  }
  function update(s,dt,turn,strafe){
    const amount=s.reducedMotion?0:s.aiming?.24:1
    // The eye and the gloves follow the same planted stride, offset in
    // phase. Accumulate actual travel, so a wall or a stop halts the gait.
    const travel=s.grounded&&!s.grabbed&&!s.pinned&&s.moving!==false?
      clamp(s.speed||0,0,s.crouching?1.55:s.running?5.1:2.85):0
    phase=(phase+Math.PI*dt*travel/(s.running?1.22:.9))%(2*Math.PI)
    const target=travel/5.1
    pace=damp(pace,target,target>pace?10:18,dt)
    s.stridePhase=phase
    s.strideWeight=pace
    const lean=clamp(turn,-3.6,3.6)*.0078-strafe*.013*pace
    bank=damp(bank,lean,10,dt)
    roll=damp(roll,bank+.0162*Math.sin(phase-.34)*pace+kick*1.8,18,dt)
    const breath=Math.sin(s.breathPhase??0)*(.0015+.0027*(s.exertion??0))
    const landing=phase*2
    const bob=pace*(.84*Math.cos(landing-.42)-.16*Math.cos(2*landing-.84))
    const nod=pace*Math.cos(landing-1.2)
    age+=dt
    const pulse=response[s.weapon]
    let lift=0
    const end=pulse&&Math.min(pulse[1],s.shotWindow??Infinity)
    if(pulse&&age+1e-8<end&&!s.reducedMotion&&!s.grabbed&&!s.pinned){
      const t=age/end,attack=clamp(t*3.6,0,1)
      const decay=end<.09?1-t*t*t:1-t*t
      lift=pulse[0]*attack*(2-attack)*decay**3*(s.aiming?.72:1)
    }
    s.shotLift=lift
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
      pitch:lift+amount*(breath+kick+.0074*nod+.32*bump),
      height:amount*(.029*bob+breath*1.3+bump)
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

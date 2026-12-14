import {MathUtils as M} from 'three'

// Keep player heading and collision independent of lens movement. Pitch impulses
// are removed by controls before applying the next frame's look delta.
export function carriage(){
  let phase=0,pace=0,bank=0,kick=0,bump=0,roll=0
  function event(name){
    if(name==='land')bump=-.078
    if(name==='grab'||name==='hurt')kick=.061
    if(name==='shove')kick=-.047
  }
  function update(s,dt,turn,strafe){
    const amount=s.reducedMotion?0:s.aiming?.24:1
    const target=s.grounded&&!s.grabbed?Math.min(s.speed/3.4,1.45):0
    phase+=target*dt*(s.running?9.2:11.1)
    pace=M.damp(pace,target,12,dt)
    bank=M.damp(bank,M.clamp(turn,-4,4)*.011-strafe*.026,9,dt)
    roll=M.damp(roll,bank+.024*Math.sin(phase)*pace+kick*1.8,18,dt)
    const breath=Math.sin(s.breathPhase)*(.002+.004*s.exertion)
    const bob=Math.cos(phase*2+.28)*pace
    kick=M.damp(kick,0,11,dt)
    bump=M.damp(bump,0,10,dt)
    s.roll=roll*amount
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
    y:M.lerp(start.y,ground+.24,fall)+.105*rebound,
    pitch:M.lerp(start.pitch,.54,u*(2-u))-.13*rebound,
    roll:M.lerp(start.roll,-1.21,fall)+.23*rebound
  }
}

import * as T from 'three'
import {grounding} from './grounding.js'
import {grapplePose} from './grapple.js'

const {min,floor,sin}=Math
const {smoothstep,damp}=T.MathUtils

// These match the total distance between consecutive same-foot heel strikes
// in the authored clips. A stalled or turning actor never runs on a timer.
export function advanceWalk(actor,metres) {
  const last=actor.gait
  actor.gait+=metres/((actor.mutant ? 1.322 : 1.082)*actor.scale*(actor.strideScale??1))
  if(actor.gait<0) actor.gait+=Math.ceil(-actor.gait)
  return floor(2*actor.gait)!==floor(2*last)
}
export const impactPhase=.46

// Sample the authored curves directly. A transition starts from exactly the
// last displayed pose, even if a hit interrupts a half-completed attack blend.
// One-shots and combat share actor.elapsed so damage cannot outrun the hands.
export function motionDriver(actor,bones,animations,height) {
  const clips=new Map(), channels=new Map(), turns={}
  for(const clip of animations) {
    const tracks=[]
    for(const track of clip.tracks) {
      const [name,property]=track.name.split('.')
      const bone=bones[name]
      if(!bone || (property!=='position' && property!=='quaternion')) continue
      let channel=channels.get(track.name)
      if(!channel) {
        const live=bone[property]
        const chain=/^(Thigh|Shin|Foot|Pelvis)/.test(name) ? 1 : /Arm|Hand/.test(name) ? 2 : 0
        channel={live,rest:live.clone(),target:live.clone(),previous:live.clone(),
          chain,rotation:property==='quaternion'}
        channels.set(track.name,channel)
      }
      tracks.push({channel,sample:track.createInterpolant()})
    }
    const variant=clip.name.toLowerCase().split('|').pop()
    const name=variant.replace(/[\d_.]+$/,'')
    if(!clips.has(name)) clips.set(name,[])
    clips.get(name).push({tracks,duration:clip.duration})
  }
  const plant=grounding(actor,bones,height)
  const grasp=grapplePose(actor,bones)
  const retreat=clips.get('walk')[0]
  const backstep=retreat.tracks.filter(t=>t.channel.chain===1)
  const q=new T.Quaternion(),v=new T.Vector3()
  const posture=[
    [bones.Head,'z',.097*sin(actor.id*4.42)],
    [bones.Chest,'x',.05*Math.cos(actor.id*3.4)],
    [bones.UpperArmR,'x',.116*sin(actor.id*5.3)]
  ]
  // Blend the trunk, legs and arms at different rates. When interrupted in
  // mid-swing the heavy arm takes longest to recover its resting position.
  const durationByChain={walk:[.22,.26,.27],idle:[.26,.28,.32],hit:[.111,.2,.17],
    interrupted:[.177,.21,.282],fall:[.16,.221,.221],lunge:[.17,.24,.19]}
  let current,sequence=-1,age=0,blend,lastAction,idleTime=actor.id*1.37
  const amount=[1,1,1]
  let look=0,lean=0,alert=0,generation
  return dt=>{
    const {action,elapsed,duration}=actor
    if(generation!==actor.generation) {
      generation=actor.generation
      sequence=-1
      lastAction=null
      look=lean=alert=0
    }
    const source=action==='grab' ? 'idle' : action==='shove' ? 'hit' : action
    const loop=action==='walk'||action==='idle'
    idleTime+=dt*(.92+.032*(actor.id%7))
    if(sequence!==actor.sequence) {
      const options=clips.get(source)
      const choice=turns[action]??actor.id
      turns[action]=choice+1
      current=options[choice%options.length]
      age=sequence<0 ? 1 : 0
      sequence=actor.sequence
      blend=lastAction==='lunge' && action==='hit' ? durationByChain.interrupted : durationByChain[source]
      lastAction=action
    }
    // Remove a smooth fraction of the remaining pose error each tick. The
    // previous frame is the source even if a joint passes through 180°.
    for(let i=0;i<3;i++) {
      const end=blend[i]
      amount[i]=age+dt>=end ? 1 : 1-(1-smoothstep(age+dt,0,end))/(1-smoothstep(age,0,end))
    }
    age+=dt
    const instant=action==='walk' ? actor.gait%1 :
      source==='idle' ? (idleTime/current.duration)%1 : min(1,elapsed/duration)
    const time=current.duration*instant
    for(const ch of channels.values()) ch.target.copy(ch.rest)
    for(const {channel,sample} of current.tracks) channel.target.fromArray(sample.evaluate(time))
    // On a shove the torso recoils while the legs take backward steps.
    if(action==='shove' && elapsed<.72) {
      const f=smoothstep(elapsed,0,.11)*(1-smoothstep(elapsed,.46,.72))
      const t=retreat.duration*(actor.gait%1)
      for(const {channel,sample} of backstep) {
        if(channel.rotation) channel.target.slerp(q.fromArray(sample.evaluate(t)),f)
        else channel.target.lerp(v.fromArray(sample.evaluate(t)),f)
      }
    }
    for(const ch of channels.values()) {
      const f=amount[ch.chain]
      if(f>=1) ch.previous.copy(ch.target)
      else if(ch.rotation) ch.previous.slerp(ch.target,f)
      else ch.previous.lerp(ch.target,f)
      ch.live.copy(ch.previous)
    }
    // Anticipate changes of direction with the head and chest. Angular inertia
    // carries the shoulders into a corner instead of spinning all joints at once.
    const fade=action==='fall' ? 1-smoothstep(instant,.01,.24) : 1
    alert=damp(alert,loop ? 1 : 0,13,dt)
    look=damp(look,loop ? actor.turnLead : 0,12,dt)
    lean=damp(lean,loop ? actor.turnRate*.026 : 0,8,dt)
    for(const [bone,axis,offset] of posture) bone.rotation[axis]+=offset*alert*fade
    bones.Head.rotation.y+=look*.52*fade
    bones.Chest.rotation.y+=look*.28*fade
    bones.Chest.rotation.z-=lean*fade
    grasp(dt,instant)
    plant(dt,fade)
  }
}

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
  // Blend the trunk, legs and arms at different rates. When interrupted in
  // mid-swing the heavy arm takes longest to recover its resting position.
  const durationByChain={walk:[.22,.26,.27],idle:[.26,.28,.32],hit:[.111,.2,.17],
    interrupted:[.177,.21,.282],fall:[.16,.221,.221],lunge:[.17,.24,.19]}
  let current,sequence=-1,age=0,blend,lastAction,idleTime=actor.id*1.37
  const amount=[1,1,1]
  let look=0,lean=0,alert=0,reach=0,generation
  return dt=>{
    const {action,elapsed,duration}=actor
    if(generation!==actor.generation) {
      generation=actor.generation
      sequence=-1
      lastAction=null
      look=lean=alert=reach=0
    }
    const source=action==='shove' ? 'hit' : clips.has(action) ? action : 'idle'
    const loop=action==='walk'||action==='idle'
    idleTime+=dt*(.92+.032*(actor.id%7))
    if(sequence!==actor.sequence) {
      // A procedural climb or pin may have advanced the live skeleton
      // since the last clip. Blend from the pose the player actually saw.
      if(sequence>=0&&actor.sequence-sequence>1)for(const ch of channels.values())ch.previous.copy(ch.live)
      const options=clips.get(source)
      // The two rigs index the left-leading take in opposite order.
      const choice=action==='lunge' && actor.swipe && actor.styleName!=='maul' ?
        Number((actor.strikeSide>0)!==actor.mutant) : turns[action]??actor.id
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
    // The authored clip meets the player at 46%. Retime both halves so the
    // reach and follow-through always meet the shared gameplay contact beat.
    const contact=actor.profile?.contact
    const phase=action==='lunge' && contact>0 && contact<duration ?
      elapsed<contact ? impactPhase*elapsed/contact :
        impactPhase+(1-impactPhase)*min(1,(elapsed-contact)/(duration-contact)) : instant
    const time=current.duration*phase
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
    // A limp lives in the supporting hip, opposite shoulder and head.
    // Leave a lag between these joints instead of rocking the whole rig.
    const side=actor.lead??1,limp=actor.limp??0,walk=actor.gait*Math.PI*2
    const weight=alert*fade
    const dragging=weight*limp
    const close=1-smoothstep(actor.distance??10,1.2,4.8)
    const intent=close*.72+(actor.rush??0)*.63
    reach=damp(reach,loop ? intent : 0,loop ? 5.7 : 14,dt)
    const hitch=.5+.5*sin(walk*side-.74)
    const hunch=(actor.hunch??0)*.083
    const arm=side>0 ? bones.UpperArmL : bones.UpperArmR
    const hand=side>0 ? bones.HandL : bones.HandR
    const fingers=side>0 ? bones.FingersL : bones.FingersR
    const breathing=sin(idleTime*4.7+actor.id)
    bones.Spine.rotation.z+=side*(dragging*hitch*.117+reach*.04)
    bones.Spine.rotation.x+=weight*hunch+reach*.124
    bones.Chest.rotation.z-=side*dragging*(.037+.037*sin(walk*side-1.4))
    bones.Chest.rotation.y-=reach*side*.108
    arm.rotation.x-=reach*(.474+.12*breathing)+dragging*hitch*.113
    arm.rotation.z+=side*reach*.125
    hand.rotation.y-=side*reach*.16
    fingers.rotation.x+=reach*(.18+.12*breathing)
    bones.Neck.rotation.x-=weight*hunch*.63+reach*.096
    bones.Head.rotation.z+=side*weight*(.071+.055*breathing)-dragging*side*hitch*.075
    bones.Head.rotation.x+=weight*T.MathUtils.clamp((1.5-(actor.eyeHeight??1.5))/Math.max(1,actor.distance??1),-.23,.32)
    bones.Jaw.rotation.x+=reach*(.113+.059*breathing)
    bones.Head.rotation.y+=look*.52*fade
    bones.Chest.rotation.y+=look*.28*fade
    bones.Chest.rotation.z-=lean*fade
    grasp(dt,phase)
    plant(dt,fade)
  }
}

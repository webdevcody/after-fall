import * as T from 'three'
import {infectedPool,livingLimit,slotLimit} from './infected-pool.js'
import {rupture} from '../shared/rupture.js'
import {contactZone,resolveContacts} from './infected-contact.js'
import {limbBits} from '../shared/actors/infected-segments.js'
import {createImpacts} from './impacts.js'
import {pursuit} from '../shared/pursuit.js'
import {attackStyle,attackProfile,strikeLands} from '../shared/combat.js'
import {isMelee} from '../shared/campaign.js'
import {runnerPace,canShock,shock,shockDamage} from '../shared/threats.js'
import {advanceDrop,advanceLeap,beginDrop,beginLeap,leapTiming,roofEntries,roofVisible} from '../shared/leaper.js'
import {createPulse} from './pulse.js'
import {advanceWalk} from '../shared/actors/infected-motion.js'

const {hypot,sin,cos,atan2,min,max}=Math
const {clamp,damp,smoothstep}=T.MathUtils

function transition(a,action,duration=1) {
  a.action=action
  a.sequence++
  a.elapsed=0
  a.duration=duration
}

export function createSurvivors(ctx) {
  const {level,camera,scene,state}=ctx
  const player=camera.position
  const group=new T.Group()
  group.name='Infected'
  scene.add(group)
  const fx=createImpacts(group,level,player,slotLimit)
  const pulse=createPulse(group,level)
  const pool=infectedPool(ctx,group,fx),actors=pool.slots
  const route=pursuit(level)
  const centre=new T.Vector3(),eye=new T.Vector3(),focus=new T.Vector3(),forward=new T.Vector3()
  // Only one wind-up can reach the lens, even when several attackers enter
  // range together. Give a sidestepped attack a short beat to pass.
  let windup=null,rearm=0,rushDelay=0
  let count=0,disposed=false,holder=null,grace=0,ramp=0
  const releasePoint=new T.Vector3()
  let thrown=null,followUp=false
  const activeBoss=()=>actors.some(a=>a.role==='boss' && a.hp>0)
  const clock=a=>state.time??a.alive
  state.grabbed=false
  state.lowGrab=state.pinned=false

  function shade(a,fall=0) {
    const {position:p,scale:s,id}=a, angle=a.root.rotation.y
    if(a.crawling)fall=1
    if(fall) a.body.bones.Pelvis.getWorldPosition(centre)
    else centre.copy(p)
    fx.shade(id,centre.x,centre.z,angle,1.14*s,(.86+1.74*fall)*s)
  }
  function playerFeet() {
    const y=level.height(player.x,player.z)
    return {x:player.x,z:player.z,y:state.grounded===false ? max(y,player.y-1.57) : y}
  }

  function rooftop(replace=false) {
    if(actors.some(a=>a.hp>0 && a.leap))return false
    for(const roof of roofEntries(level,[playerFeet()])) {
      const [x,,z]=roof.base
      if(replace ? recycle(x,z,'leaper',roof) : spawn(x,z,'leaper',roof))return true
    }
    return false
  }

  function arrived(a,roof) {
    a.leap=a.drop=null
    if(roof) {
      a.leap=beginLeap(roof)
      a.position.y=roof.base[1]
      a.root.rotation.y=a.leap.yaw
      transition(a,'climb',leapTiming.climb)
      fx.shade(a.id,0,0,0,0,0)
      cue('leaperClimb',a)
    } else {
      shade(a)
      if(a.role==='boss')cue('bossArrival',a)
    }
  }

  function spawn(x,z,kind,roof=null) {
    if(kind==='boss' && activeBoss())return true
    if(disposed || count>=livingLimit) return false
    if(kind==='leaper' && !roof)return rooftop()
    const a=pool.spawn(x,z,kind)
    if(!a) return false
    count++
    arrived(a,roof)
    return true
  }
  function recycle(x,z,kind,roof=null) {
    if(disposed || state.mode!=='playing' || holder) return false
    if(kind==='boss' && activeBoss())return true
    if(kind==='leaper' && !roof)return rooftop(true)
    camera.getWorldDirection(forward)
    let best=null,far=16
    for(const a of actors) {
      if(a.role==='boss' || a.hp!==a.maxHp || a.alive<3 || a.action!=='walk') continue
      const p=a.position,dx=p.x-player.x,dz=p.z-player.z,d=hypot(dx,dz)
      if(d<=far) continue
      if(dx*forward.x+dz*forward.z>-.11*d) {
        eye.copy(p)
        eye.y+=1.85*a.scale
        if(ctx.visible(player,eye)) continue
        eye.y-=1.49*a.scale
        if(ctx.visible(player,eye)) continue
      }
      best=a
      far=d
    }
    if(!best) return false
    const a=pool.spawn(x,z,kind,best)
    if(!a) return false
    arrived(a,roof)
    return true
  }
  function cue(name,a,extra) {
    const data={id:a.combatId,role:a.role,kind:a.kind,position:a.position}
    if(name==='enemyAttack'||name==='swipe') {
      data.style=a.styleName
      data.contact=a.profile.contact
    }
    ctx.emit(name,extra?{...data,...extra}:data)
  }
  function attack(kind) {
    if(disposed || state.mode!=='playing' || holder) return false
    return resolveContacts(ctx,actors,kind,(a,hit,direction,damage)=>{
      const {point,headshot,bone,limb}=hit
      const at=hit.firstPoint??point
      a.hp-=damage
      const killed=a.hp<=0
      if(a.leap) {
        cue('leaperCancel',a)
        if(windup===a)windup=null
        if(!killed || !a.physics)a.drop=beginDrop(level,a.leap,a.position)
        a.leap=null
      }
      if(killed && a.physics)a.drop=null
      const {region,side,across}=contactZone(a.body.bones,at,hit.firstHead??headshot)
      const impact=rupture({weapon:kind,killed,headshot,limb,region,side,reduced:state.reducedMotion})
      a.body.hurt(at,hit.firstBone??bone)
      const impulse=kind==='sledge'?1.65:kind==='sword'?1.1:isMelee(kind)?.75:
        kind==='scatter'?1.45:headshot?1.25:1
      if(a.role==='runner') {
        a.rushAt=-100
        a.rushReady=clock(a)+1.45
        a.rushTime=a.rush=0
      }
      const dropped=limb && limbBits[limb]>=4 && !a.crawling && !killed
      const winding=a.action==='lunge' && a.styleName==='shock' && !a.struck
      const staggered=dropped || (a.action!=='shove' && (headshot || limb || kind==='sledge' ||
        (a.brace<=0 && !winding)))
      if(winding && (killed || staggered))cue('bossCancel',a)
      if(limb) {
        a.lost|=limbBits[limb]
        a.sever?.sever(limb,direction,impulse,true)
        if(dropped) {
          a.crawling=true
          a.crawl.begin()
          a.rush=a.rushTime=a.velocity=0
          a.cooldown=1.02
        }
      }
      a.physics?.impact(point,direction,impulse,killed,bone)
      if(killed&&(impact.mask&112)){
        a.sever?.breakAt(impact)
        a.body.shedOutfit?.()
      }
      fx.burst(at,direction,killed||!!limb,impact.zone==='head',impact,across)
      ctx.emit('hit',{position:at,impact,enemyPosition:a.position,kind:a.kind,role:a.role,headshot,killed,weapon:kind,
        limb,lost:a.lost,crawling:a.crawling})
      if(killed) {
        count--
        transition(a,'fall',1.14)
        ctx.emit('kill',{id:a.combatId,kind:a.kind,role:a.role,points:a.points,position:a.position,headshot,weapon:kind})
      } else if(staggered) {
        transition(a,'hit',max(a.drop?a.drop.duration+.21:0,dropped ? .87 : a.mutant ? .31 : .37))
        if(a.drop)a.cooldown=max(a.cooldown,a.drop.duration+.9)
        a.brace=a.mutant ? 1.35 : .48
        a.push.copy(direction).multiplyScalar(dropped ? .72 : a.mutant ? .72 : 1.39)
      }
    })
  }

  function fall(a,dt) {
    if(a.drop && advanceDrop(a.drop,dt,a.position))a.drop=null
    if(a.elapsed>8) {
      // Settle into the road over the last second before returning this rig
      // to the pool. A replacement never inherits its old contact patch.
      if(a.elapsed>=9) { pool.retire(a); return }
      a.position.y=level.height(a.position.x,a.position.z)-smoothstep(a.elapsed,8,9)
      const fade=1-smoothstep(a.elapsed,8,8.65)
      a.body.bones.Pelvis.getWorldPosition(centre)
      fx.shade(a.id,centre.x,centre.z,a.root.rotation.y,1.14*fade,2.6*fade)
      return
    }
    if(a.settled) return
    if(a.physics) {
      a.body.pose(dt,true)
      a.settled=a.physics.update(dt)
    } else {
      a.body.pose(dt,a.crawling)
      if(a.crawling)a.crawl.pose(dt)
      a.settled=a.elapsed>=a.duration
    }
    shade(a,smoothstep(a.elapsed,.12,.87))
    if(a.settled) fx.pool(centre.x,centre.z,min(.77,.72*a.scale))
  }

  function grab(a,pin=false) {
    holder=a
    state.grabbed=true
    state.lowGrab=a.crawling
    state.pinned=pin
    transition(a,pin?'pin':'grab')
    a.hurtAt=pin?leapTiming.firstHurt:.9
    a.velocity=0
    cue('grab',a)
  }
  function release(shoved) {
    if(!holder) return false
    const a=holder
    holder=null
    state.grabbed=false
    state.lowGrab=state.pinned=false
    grace=1.65
    releasePoint.copy(player)
    thrown=shoved ? a : null
    followUp=shoved
    if(shoved) {
      transition(a,'shove',.97)
      a.push.subVectors(a.position,player).setY(0).normalize()
      a.cooldown=1.99
      cue('shove',a)
    } else {
      transition(a,'idle')
      a.cooldown=grace
    }
    cue('release',a)
    return true
  }
  function cancelGrab() {
    if(state.mode==='paused' && (state.pinned || windup?.leap))return false
    if(windup?.leap) {
      windup.leap.armed=false
      cue('leaperCancel',windup)
    }
    windup=null
    followUp=false
    thrown=null
    for(const a of actors) if(a.action==='lunge') {
      if(a.styleName==='shock'&&!a.struck)cue('bossCancel',a)
      transition(a,'idle')
    }
    return release(false)
  }
  function shove() {
    return !disposed && state.mode==='playing' && release(true)
  }

  // Slide only through free space and pass a little force to the actor
  // directly behind the one thrown. A wall truncates the shove safely.
  function stagger(a,dt) {
    const p=a.position,oldX=p.x,oldZ=p.z
    const dist=(a.mutant ? 1.75 : 2.23)*
      (smoothstep(a.elapsed,0,.55)-smoothstep(max(0,a.elapsed-dt),0,.55))
    if(!dist) return false
    ctx.move(p,dist*a.push.x,dist*a.push.z,a.radius)
    for(const other of actors) {
      if(other===a || other.hp<=0 || other.leap || other.drop) continue
      const q=other.position,dx=q.x-p.x,dz=q.z-p.z,d=hypot(dx,dz)
      const squeeze=a.radius+other.radius+.09-d
      if(squeeze<=0 || d<.001) continue
      ctx.move(q,dx*squeeze/d,dz*squeeze/d,other.radius)
      q.y=level.height(q.x,q.z)
      shade(other)
      const blocked=squeeze+d-hypot(q.x-p.x,q.z-p.z)
      if(blocked>.001) ctx.move(p,-dx*blocked/d,-dz*blocked/d,a.radius)
    }
    const moved=hypot(p.x-oldX,p.z-oldZ)
    if(!a.crawling && advanceWalk(a,-moved))cue('enemyStep',a)
    return moved>.0001
  }

  function turn(a,dx,dz,dt) {
    const yaw=a.root.rotation.y
    const angle=atan2(dx,dz)-yaw
    let delta=atan2(sin(angle),cos(angle))
    // Continue an established pivot when a crossing target is directly behind.
    if(Math.abs(delta)>2.66 && delta*a.turnRate< -1.1) delta-=Math.sign(delta)*2*Math.PI
    const maxRate=a.crawling ? 2.46 : a.mutant ? 4.12 : 3.23
    a.turnLead=clamp(delta,-.72,.72)
    a.turnRate=damp(a.turnRate,clamp(delta*7,-maxRate,maxRate),14,dt)
    const step=a.turnRate*dt
    a.root.rotation.y+=step
    return Math.abs(delta-step)
  }

  function seek(a,dt,d) {
    const p=a.position
    const dest=route(p,player,a.waypoint)
    const dx=dest.x-p.x, dz=dest.z-p.z
    const divisor=hypot(dx,dz)||1
    const fx=dx/divisor, fz=dz/divisor
    let vx=fx, vz=fz,packed=0
    // Curve around a slower neighbour. Pick a consistent side when one is
    // directly ahead so two queued actors don't keep swapping directions.
    for(const other of actors) {
      if(a===other || other.hp<=0 || other.leap || other.drop) continue
      const x=p.x-other.position.x, z=p.z-other.position.z
      const distance=hypot(x,z)
      if(distance<2.3) packed=max(packed,1-smoothstep(distance,.65,2.3))
      const gap=distance-a.radius-other.radius-.08
      if(gap>.53 || !distance) continue
      const nx=x/distance, nz=z/distance
      const near=1-smoothstep(gap,0,.53)
      const ahead=max(0,-fx*nx-fz*nz)
      const side=fx*nz-fz*nx
      const lane=clamp(side*4+(a.id%2 ? .34 : -.34),-1,1)
      const pass=lane*near*.57*smoothstep(ahead,.56,.98)
      vx+=nx*near*(.41+.57*ahead)-fz*pass
      vz+=nz*near*(.41+.57*ahead)+fx*pass
    }
    // Spread into separate approaches on an open street. A route that
    // needs a waypoint keeps its original corridor through the obstacles.
    const clearRun=dest.x===player.x && dest.z===player.z
    if(clearRun && packed && d>2 && d<8.5) {
      const arc=a.lead*.41*packed*smoothstep(d,2,3.7)*(1-smoothstep(d,6.2,8.5))
      vx-=fz*arc
      vz+=fx*arc
    }
    const effort=hypot(vx,vz)
    // A packed doorway can push the sum of separation vectors backwards.
    // Wait facing the opening rather than pivoting away from the pursuit.
    const clear=smoothstep(fx*vx+fz*vz,-.08,.15)
    const steer=clear*smoothstep(effort,.09,.39)
    const error=turn(a,fx+(vx-fx)*steer,fz+(vz-fz)*steer,dt)
    // The planted leg carries the weight through each stride. Brake before
    // sharp turns, then travel with the hips rather than sliding sideways.
    const cycle=a.gait*2*Math.PI
    const stride=a.crawling ? .92+.41*sin(2*cycle-.77)+.11*sin(cycle) :
      1+.109*cos(cycle*2-.44)+a.asymmetry*sin(cycle)+.058*sin(a.alive*3.1+a.id)
    // Telegraph one short, committed rush with a shoulder lift and a
    // breath. No burst in a packed doorway or on a sharp change of course.
    const runner=a.role==='runner'&&!a.crawling
    if(d>7.6 && a.limp<.7) a.surgeReady=true
    if(!runner && a.role!=='boss' && !a.crawling && a.surgeReady && clearRun && d<a.rushRange && d>2.58 && packed<.52 &&
      !rushDelay && !holder && !grace && !windup && error<.47 && effort>.81) {
      a.surgeReady=false
      a.rushTime=1.18
      rushDelay=1.34-ramp*.67
      cue('growl',a)
      a.call=4.2
    }
    const align=1-smoothstep(error,.22,1.24)
    const braking=.67+.33*smoothstep(d,1.11*a.scale,1.9)
    const prior=a.rushAt
    const sprint=runner && runnerPace(a,clock(a),d,clearRun && error<.52 && packed<.66 && !holder && !windup)
    if(runner && prior!==a.rushAt) {
      cue('runnerRush',a)
      a.call=4.25
    }
    if(runner)a.rush=clamp((sprint-a.baseSpeed)*.58,0,1)
    const pace=a.crawling ?
      ((a.mutant ? .69 : .52)+.1*ramp-.067*((a.lost&1)+((a.lost>>1)&1))) :
      runner?sprint:a.role==='boss'?a.baseSpeed:a.baseSpeed+ramp*(a.mutant ? .42 : .36)+a.rush*(.48+.18*ramp)
    a.strideScale=runner?1.31+.16*a.rush:1+clamp((pace-(a.mutant ? 1.44 : .98))*.24,0,.16)
    const speed=pace*stride*align*braking*clear*min(1,effort)*smoothstep(effort,.061,.15)
    a.velocity=damp(a.velocity,speed,speed<a.velocity ? 14 : 7.2,dt)
    const yaw=a.root.rotation.y
    vx=.43*vx/(effort||1)+.57*sin(yaw)
    vz=.43*vz/(effort||1)+.57*cos(yaw)
    const step=max(0,min(d-.61,a.velocity*dt))
    let mx=vx*step,mz=vz*step
    // Remove just the inward motion when shoulder space runs out. The
    // remaining tangential movement still advances the walk cycle.
    for(const other of actors) {
      if(a===other || other.hp<=0 || other.leap || other.drop) continue
      const x=p.x-other.position.x, z=p.z-other.position.z
      const distance=hypot(x,z)
      const gap=distance-a.radius-other.radius-.061
      if(gap>=step || !distance) continue
      const overlap=-(x*mx+z*mz)/distance-max(0,gap)
      if(overlap>0) { mx+=x*overlap/distance; mz+=z*overlap/distance }
    }
    const oldX=p.x, oldZ=p.z
    ctx.move(p,mx,mz,a.radius)
    const moved=hypot(p.x-oldX,p.z-oldZ)
    if(a.crawling) {
      a.gait+=moved/(.746*a.scale)
    } else if(advanceWalk(a,moved) && d<12) cue('enemyStep',a)
    a.stopped=moved>dt*(a.action==='walk' ? .063 : .107) ? 0 : a.stopped+dt
    if(!a.stopped && a.action!=='walk') transition(a,'walk')
    if((a.stopped>.19 || (a.stopped && a.action!=='walk')) && a.action!=='idle') transition(a,'idle')
    return moved>.0001
  }

  function traverse(a,dt) {
    const l=a.leap
    const ready=!holder && grace<=0 && !rearm && (!windup || windup===a)
    const action=advanceLeap(level,l,dt,a.position,[{id:1,feet:playerFeet(),ready}])
    a.root.rotation.y=l.yaw
    if(windup===a && !l.armed) {
      windup=null
      cue('leaperCancel',a)
    }
    if(a.action!==action) {
      if(action==='watch') {
        transition(a,action,leapTiming.watch)
        cue('leaperWatch',a)
      } else if(action==='pounce') {
        transition(a,action,leapTiming.pounce)
        if(l.armed) {
          windup=a
          cue('leaperPounce',a,{contact:leapTiming.pounce})
        }
      } else {
        if(windup===a)windup=null
        const pinned=action==='pin'
        a.leap=null
        shade(a)
        cue('leaperLand',a,{pinned})
        if(pinned)grab(a,true)
        else {
          transition(a,'land',leapTiming.land)
          a.cooldown=a.duration+.6
        }
      }
    }
    a.body.pose(dt)
    a.physics?.update(dt)
  }

  function animate(a,dt) {
    if(!a.root.visible) return
    a.elapsed+=dt
    if(a.hp<=0) { fall(a,dt); return }
    a.alive+=dt
    a.cooldown-=dt
    a.brace-=dt
    const p=a.position
    if(a.leap)return traverse(a,dt)
    if(a.drop) {
      if(advanceDrop(a.drop,dt,p)) {
        a.drop=null
        shade(a)
      }
      a.body.pose(dt,a.crawling)
      if(a.crawling)a.crawl.pose(dt)
      a.physics?.update(dt)
      return
    }
    const dx=player.x-p.x, dz=player.z-p.z, d=hypot(dx,dz)
    a.eyeHeight=(player.y-p.y)/a.scale
    a.distance=d/a.scale
    if(!a.noticed && d<13) {
      a.noticed=true
      cue('aggro',a)
    }
    if(d<13 && a!==holder && (a.call-=dt)<=0) {
      cue('growl',a)
      a.call=4.3+2.9*Math.random()
    }
    a.rushTime=max(0,a.rushTime-dt)
    a.rush=smoothstep(a.rushTime,0,.41)*(1-smoothstep(a.rushTime,.83,1.18))
    const slam=canShock(a,clock(a),d)
    const reach=(a.crawling ? 1.121 : 1.186+.04*a.hunch)*a.scale
    let moved=false
    eye.copy(p)
    eye.y+=(a.crawling ? .37 : 1.27)*a.scale
    if(a.action==='land' && a.elapsed<a.duration) {
      a.velocity=0
    } else if(a.action==='grab' || a.action==='pin') {
      turn(a,dx,dz,dt)
      if(a.elapsed>=a.hurtAt) {
        a.hurtAt+=1.15
        ctx.damage(a.mutant ? 16 : 10,p)
        if(state.health<=0 || state.mode!=='playing') cancelGrab()
      }
    } else if(a.action==='shove' && a.elapsed<a.duration) {
      moved=stagger(a,dt)
    } else if(a.action==='hit' && a.elapsed<a.duration) {
      ctx.move(p,a.push.x*dt,a.push.z*dt,a.radius)
      a.push.multiplyScalar(Math.exp(-7.1*dt))
      a.turnRate=damp(a.turnRate,0,17,dt)
      moved=true
    } else if(a.action==='lunge' && a.elapsed<a.duration) {
      if(a.styleName!=='shock' && a.swipe && !a.swung && a.elapsed>=a.profile.contact-.10) {
        a.swung=true
        cue('swipe',a)
      }
      if(a.elapsed<a.profile.contact) {
        if(!a.swipe)turn(a,dx,dz,dt)
        // Shift weight into the player's shoulders, leaving room for the
        // hands and face even when the player rushed into the wind-up.
        const step=clamp(d-(a.crawling ? .943 : .983+.021*a.hunch)*a.scale,-dt*1.35,dt*.77)
        if(!a.swipe && d>.01 && ctx.visible(eye,player)) {
          ctx.move(p,dx*step/d,dz*step/d,a.radius)
          moved=true
        }
      } else if(!a.struck) {
        a.struck=true
        windup=null
        rearm=.135
        if(a.styleName==='shock') {
          cue('bossShock',a)
          const floor=level.height(player.x,player.z)
          const feet=state.grounded?floor:Math.max(floor,player.y-1.57)
          const amount=shockDamage(d,feet-p.y)
          if(amount && !holder && grace<=0 && ctx.visible(eye,player))ctx.damage(amount,p)
        } else {
          const sy=sin(a.root.rotation.y),cy=cos(a.root.rotation.y)
          const contact=strikeLands(a.styleName,dx*sy+dz*cy,dx*cy-dz*sy,a.scale,a.crawling)
          if(!holder && contact && ctx.visible(eye,player) && player.y-p.y<(a.crawling ? 1.91 : 2.18)) {
            if(a.swipe) {
              if(!a.counter || hypot(player.x-releasePoint.x,player.z-releasePoint.z)<.75)
                ctx.damage(Math.round(a.profile.damage*a.damageScale),p)
            } else if(grace<=0) grab(a)
          }
        }
      }
    } else if((d<reach || (slam && a.cooldown<=0 && !holder && !windup)) && ctx.visible(eye,player)) {
      const error=turn(a,dx,dz,dt)
      // The shove prevents another grab. Staying inside a crowd can still
      // draw one telegraphed swipe from a different attacker. Sidestep it.
      const counter=followUp && grace<.8 && grace>.48 && thrown!==a && count>1
      if(error<.54 && !holder && !windup && !rearm && (grace<=0 || counter) && a.cooldown<=0) {
        windup=a
        a.counter=counter
        if(counter)followUp=false
        let style=counter ? 'swipeR' : attackStyle(a.combatId,a.attempt++,a.crawling)
        // Never telegraph a hit with an absent arm.
        if((a.lost&3)===3)style=(a.role==='runner'||a.role==='boss'||a.role==='leaper')?'maul':'grab'
        else if(style!=='grab' && (a.lost&3))style=a.lost&1 ? 'swipeR' : 'swipeL'
        if((a.role==='runner'||a.role==='boss'||a.role==='leaper') && style==='grab')style='maul'
        if(slam && !counter) {
          style='shock'
          a.shockReady=clock(a)+shock.cooldown
        }
        a.styleName=style
        a.swipe=style!=='grab'
        a.strikeSide=style==='swipeR' ? -1 : style==='swipeL' ? 1 :
          (a.lost&3)===1 ? -1 : (a.lost&3)===2 ? 1 : -a.strikeSide
        a.profile=style==='shock'?shock:attackProfile(style,a.mutant)
        transition(a,'lunge',a.profile.duration)
        a.swung=a.struck=false
        a.cooldown=a.duration+a.profile.recovery
        cue(style==='shock'?'bossWindup':'enemyAttack',a)
      } else if(a.action!=='idle') transition(a,'idle')
    } else if(d>.6) {
      moved=seek(a,dt,d)
    } else if(a.action!=='idle') transition(a,'idle')
    if(moved) {
      p.y=level.height(p.x,p.z)
      shade(a)
    }
    if(a.action!=='walk') a.velocity=damp(a.velocity,0,16,dt)
    a.body.pose(dt,a.crawling)
    if(a.crawling) {
      a.crawl.pose(dt)
      shade(a)
    }
    a.physics?.update(dt)
  }

  function blockPlayer(pos,radius) {
    for(const a of actors) if(a.hp>0) {
      if(a.leap || a.drop)continue
      if(a.crawling && pos.y-a.position.y>2.07)continue
      const dx=pos.x-a.position.x,dz=pos.z-a.position.z
      const stop=radius+a.radius+.19,d=hypot(dx,dz)
      if(d<stop) ctx.move(pos,d ? dx*(stop/d-1) : stop,d ? dz*(stop/d-1) : 0,radius)
    }
  }
  function grabFocus() {
    if(!holder)return null
    // The root can stay planted while the head strains toward the camera.
    return holder.body.bones.Head.localToWorld(focus.set(0,.057,.046))
  }
  function visibleThreat() {
    camera.getWorldDirection(forward)
    let closest=null,range=12
    for(const a of actors) {
      if(a.hp<=0)continue
      const {position:p}=a
      const height=(a.crawling ? .39 : 1.23)*a.scale
      const dx=p.x-player.x,dy=p.y+height-player.y,dz=p.z-player.z
      const d=hypot(dx,dy,dz)
      if(d>=range || dx*forward.x+dy*forward.y+dz*forward.z<.6*d) continue
      eye.copy(p)
      eye.y+=height
      if(!ctx.visible(player,eye) && !(a.leap&&roofVisible(level,a.leap.roof,player,eye)))continue
      closest=p
      range=d
    }
    return closest
  }
  function nearest() {
    let target=null, distance=Infinity
    for(const a of actors) if(a.hp>0) {
      const d=player.distanceToSquared(a.position)
      if(d<distance) { target=a.position;distance=d }
    }
    return target
  }
  return {
    ...(import.meta.env?.DEV ? {debugActors:()=>actors.filter(a=>a.root.visible).map(a=>{
      const bones={}
      a.root.updateWorldMatrix(true,true)
      for(const [key,node] of Object.entries(a.body.bones)) {
        if(node.isBone || node.isGroup)bones[key]=new T.Vector3().setFromMatrixPosition(node.matrixWorld)
      }
      return {id:a.id,kind:a.kind,role:a.role,hp:a.hp,action:a.action,attackStyle:a.styleName,lost:a.lost,crawling:a.crawling,
        position:a.position.clone(),bones}
    })} : {}),
    ready:pool.ready,spawn,recycle,rooftop,attack,blockPlayer,nearest,remaining:()=>count,
    grabber:()=>holder?.position??null,grabFocus,visibleThreat,shove,cancelGrab,
    event(name) {
      if(name==='pause'||name==='death'||(name==='mode' && state.mode!=='playing')) cancelGrab()
    },
    update(dt) {
      if(disposed) return
      if(state.mode!=='playing' || state.health<=0) { cancelGrab();return }
      if(dt<=0) return
      if(windup && windup.action!=='lunge' && windup.action!=='pounce')windup=null
      rearm=max(0,rearm-dt)
      rushDelay=max(0,rushDelay-dt)
      grace=max(0,grace-dt)
      if(!grace || hypot(player.x-releasePoint.x,player.z-releasePoint.z)>=.75)followUp=false
      ramp=clamp(((state.wave??1)-1+(state.waveProgress??0))/8,0,1)
      pool.updateShadows()
      for(const a of actors) {
        animate(a,dt)
        if(a.lost && a.root.visible)a.sever?.update(dt)
        if(state.mode!=='playing' || state.health<=0) break
      }
      pulse.update(actors)
      fx.update(dt)
    },
    dispose() {
      if(disposed) return
      disposed=true
      release(false)
      cancelGrab()
      count=0
      fx.dispose()
      pulse.dispose()
      pool.dispose()
    }
  }
}

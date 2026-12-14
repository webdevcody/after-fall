import {equipment,isMelee,swapDuration} from '../run.js'
import {bracePose,supportingPose,cradleWrist,cupped,sleeveDirection} from '../../shared/hold-motion.js'
import {exchange,insertBits} from '../../shared/reload-motion.js'
import {meleePose,swordTime} from '../../shared/knife-motion.js'

// Native Spawn attachments have a bottom-center anchor. The baked palm
// transform lets the whole attachment pivot around the original glove.
const {sin,cos,PI,exp}=Math
const deg=180/PI
const unit=x=>Math.max(0,Math.min(1,x))
const mix=(a,b,t)=>a+(b-a)*t
function ease(x,a,b){
  const t=unit((x-a)/(b-a))
  return t*t*(3-2*t)
}

function product([x,y,z,w],[a,b,c,d]){
  return [w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c]
}

function turn(y,p,r){
  const yaw=[0,sin(y/2),0,cos(y/2)]
  const pitch=[sin(p/2),0,0,cos(p/2)]
  return product(product(yaw,pitch),[0,0,sin(r/2),cos(r/2)])
}

function inverse([x,y,z,w]){return [-x,-y,-z,w]}

function angles([x,y,z,w]){
  return {
    yaw:deg*Math.atan2(2*(x*z+y*w),1-2*(x*x+y*y)),
    pitch:deg*Math.asin(Math.max(-1,Math.min(1,2*(x*w-y*z)))),
    roll:deg*Math.atan2(2*(x*y+z*w),1-2*(x*x+z*z))
  }
}

function attach(id,base,anchor,target,rotation){
  const [x,y,z]=anchor
  const vector=[base.x-x,base.y-y,-base.depth-z,0]
  const offset=product(product(rotation,vector),inverse(rotation))
  return {id,focus:-target[2],feetPosition:{attach:'camera',x:target[0]+offset[0],y:target[1]+offset[1],
    depth:-target[2]-offset[2],fov:base.fov},rotation:angles(rotation)}
}

function localPoint(origin,q,x,y,z){
  const rotated=product(product(q,[x,y,z,0]),inverse(q))
  return [origin[0]+rotated[0],origin[1]+rotated[1],origin[2]+rotated[2]]
}

// A sleeve follows its wrist, not the held item's orientation. The actor
// can turn either hand independently while the shoulder stays out of view.
function sleeve(id,poses,focus,wrist,elbow){
  const x=elbow[0]-wrist[0],y=elbow[1]-wrist[1],z=elbow[2]-wrist[2]
  const angle=turn(Math.atan2(x,z),-Math.atan2(y,Math.hypot(x,z)),0)
  const piece=attach(id,poses[id],[0,0,0],wrist,angle)
  piece.focus=focus
  return piece
}

function insert(result,poses,center,rotation,id,point,alternate){
  if(!point.visible)return
  const key=id+'-insert'+(alternate?'-alt':'')
  const target=localPoint(center,rotation,point.x*.01,(point.y-6.89)*.01,point.z*.01)
  const local=product(turn(0,0,point.roll),product(turn(0,point.pitch,0),turn(point.yaw,0,0)))
  const frame=attach(key,poses[key],[0,0,0],target,product(rotation,local))
  frame.focus=result.focus
  result[alternate?'alternate':'insert']=frame
}

function supportHand(result,poses,center,rotation,id,handPose){
  const long=cupped(id)
  const f=supportingPose(id,handPose)
  const offset=[f.x*.01,f.y*.01,f.z*.01]
  const angle=long?product(turn(0,0,f.roll),product(turn(0,f.pitch,0),turn(f.yaw,0,0))):
    product(turn(0,f.pitch,0),turn(f.yaw,0,f.roll))
  const hand=localPoint(center,rotation,offset[0],offset[1]-.0689,offset[2])
  const grip=product(rotation,angle)
  const key=long?'cradle':'support'
  result[key]=attach(key,poses[key],[0,0,0],hand,grip)
  result[key].focus=result.focus
  const wrist=long?localPoint(hand,grip,cradleWrist[0]*.01,cradleWrist[1]*.01,cradleWrist[2]*.01):
    localPoint(hand,grip,-.03,-.0047,.0716)
  result.left=sleeve('left',poses,result.focus,wrist,[long?-.34:-.25,-.31,.04])
  const right=localPoint(center,rotation,.03,-.0736,.0716)
  let elbow=[.24,-.29,.04]
  if(long){
    const v=localPoint([0,0,0],inverse(rotation),elbow[0]-right[0],elbow[1]-right[1],elbow[2]-right[2])
    const d=sleeveDirection(v[0],v[1],v[2])
    elbow=localPoint(right,rotation,d.x*.38,d.y*.38,d.z*.38)
  }
  result.right=sleeve('right',poses,result.focus,right,elbow)
}

// The projection of the long axis lies on the same radial line as the
// center of the overlay. Keep it there during bob, sprint and zoom.
function align(point,roll,convergence){
  const x=point[0]*convergence,y=point[1]*convergence
  const z=1+Math.hypot(x,y,1)
  const length=Math.hypot(x,y,z)
  return product([-y/length,x/length,0,z/length],turn(0,0,roll))
}

export function pose(poses,s,dt,wall=0,lens=.755){
  const t=s.time||0
  const last=s.pose||(s.pose={})
  const motion=(key,value,rate)=>last[key]=mix(last[key]||0,value,1-exp(-rate*dt))
  const swap=unit((t-(s.weaponAt??-100))/swapDuration)
  if(last.weapon!==s.weapon){
    last.previous=last.weapon||s.weapon
    last.weapon=s.weapon
  }
  const id=swap<.44?last.previous:s.weapon
  const shove=t-(s.shoveAt??-100)
  const guard=last.guard=unit((last.guard||0)+dt*(s.grabbed||shove<.268?8.9:-5.42))
  const broad=id==='deagle',short=id==='pistol'||broad,wide=id==='scatter',wood=id==='ak'
  const melee=isMelee(id),heavy=id==='sledge',long=id==='sword'
  const inertia=s.inertia||{x:0,y:0,z:0,roll:0,activity:1,alert:0,low:0}
  const tight=s.aiming&&!s.running&&!s.reloading&&!guard&&!melee
  const aim=motion('aim',tight?1:0,tight?22:16)
  const run=motion('run',s.running&&s.moving?1:0,12)
  const move=motion('move',s.moving&&s.grounded!==false?1:0,10)
  const duck=motion('duck',s.crouching?1:0,11)
  const phase=last.phase=(last.phase||0)+dt*(5.9+3.42*run-1.71*duck)*move
  const sway=1-aim
  const weight=move*(.0047+.0103*run-.0013*duck)*inertia.activity
  const dx=(sin(phase)*weight+inertia.x*.01)*sway
  const dy=(cos(phase*2)*weight*.64+inertia.y*.01)*sway
  const low=inertia.low*sway
  s.fpvRaised=1-low
  s.swingSway=s.swingDrive=s.swingImpact=0
  if(s.pinned&&last.pinAt==null)last.pinAt=t
  if(!s.pinned&&guard===0)last.pinAt=null
  // The host toggles this bit on completion only. The current finish is
  // stable across missed snapshots, pauses and pickup count changes.
  const alternate=!!(s.insertMask&insertBits[id])
  if(long&&(s.grabbed||id!==s.weapon||s.swingAt<s.weaponAt))last.melee=null
  if(guard>.45&&poses.shove){
    const extend=ease(shove,.02,.147)-ease(shove,.19,.345)
    const pull=1-extend
    const shake=sin(t*17)*pull
    const pin=last.pinAt==null?0:bracePose(t-last.pinAt,extend,s.reducedMotion)
    return attach('shove',poses.shove,[0,-.03,-.58],
      [.006*shake,-.03-.072*pull-.72*(1-ease(guard,.45,1))-.027*pin,-.58+.204*pull+.024*pin],
      turn(0,-.12*pull,.013*shake+.147*pin))
  }
  const base=poses[id]
  const anchor=base.pivot
  const drop=Math.max(sin(PI*swap)**2,ease(guard,0,.45))
  if(melee){
    const {cadence,contact}=equipment[id]
    const when=s.swingAt??-100
    if(last.swing!==when){
      last.combo=when>(s.weaponAt??-100)&&when-(last.swing??-100)<cadence+.57&&last.melee===id?((last.combo||0)+1)%3:0
      last.swing=when
      last.melee=id
    }
    const outgoing=long&&id!==s.weapon
    const age=!outgoing&&when<(s.weaponAt??-100)?cadence:t-when
    const hit=s.hitAt>=when+contact-.041&&s.hitAt<=when+contact+.12
    // The simulation delivers a contact on the first tick crossing contact.
    // Show that pose once even on a long frame, then smoothly catch up.
    const elapsed=t-s.hitAt
    const delay=hit?(s.hitAt-when-contact)*(1-ease(elapsed,0,.24)):0
    const phase=long?swordTime(last.sword??={},when,age,dt,hit):age-delay
    const a=meleePose(id,phase,last.combo,hit)
    const r=a.right,l=a.left,settle=1-a.travel
    s.swingSway=a.sway
    s.swingDrive=a.drive
    s.swingImpact=a.impact
    if(long&&(guard||outgoing))s.swingSway=s.swingDrive=s.swingImpact=0
    const target=[r[0]*.01+(dx-.03*run+.03*low)*settle,
      r[1]*.01+(dy-.02*run)*settle-(long?.94:heavy?.81:.73)*drop-(long?.73:heavy?.65:.42)*low,
      r[2]*.01+(.04*run+inertia.z*.01)*settle]
    // The right pose uses ZXY. Its roll happens about the camera axis.
    const roll=r[5]+.4*drop+(.38*run+inertia.roll-.43*low)*settle
    const yaw=r[4]-.021*dx*100*settle
    let pitch=r[3]-(.1*run+(s.grounded===false?.1:0)+(long||heavy?.39*low:0))*settle
    // At a wall, keep the tip inside the foreground layer and the
    // sleeves clear of the near plane. Pivot about the same painted
    // center as the open-space pose, preserving the contact projection.
    const fold=long?wall:0
    if(fold){
      target[2]-=.113*fold
      const limit=Math.asin(unit((.835+target[2]*lens)/.8))
      const raised=mix(pitch,Math.max(-limit,pitch),fold)
      const offset=.435*(cos(raised)-cos(pitch))
      target[0]+=sin(roll)*offset
      target[1]-=cos(roll)*offset
      pitch=raised
    }
    const q=product(turn(0,0,roll),product(turn(0,pitch,0),turn(yaw,0,0)))
    const result=attach(id,base,anchor,target,product(q,inverse(base.orientation)))
    const elbow=[-.26+.03*a.sway-.12*fold,-.3-.03*a.drive-.12*fold,.05-.2*fold]
    if(heavy){
      const support=localPoint(target,q,0,a.grip*.01,0)
      const hand=product(q,product(turn(0,0,.07),product(turn(0,.014,0),turn(a.gripTurn,0,0))))
      result.support=attach('support',poses.support,[0,0,0],support,hand)
      result.support.focus=result.focus
      result.left=sleeve('left',poses,result.focus,localPoint(support,hand,-.03,-.0047,.0716),elbow)
    }else{
      const free=poses.free
      const freeTarget=[l[0]*.01+dx*.49,l[1]*.01+dy*.61-.73*drop-.24*low,
        l[2]*.01+.025*run+inertia.z*.0071-.074*fold]
      const freeQ=turn(l[4],l[3],l[5]-inertia.roll*.36)
      result.free=attach('free',free,free.pivot,freeTarget,product(freeQ,inverse(free.orientation)))
      result.left=sleeve('left',poses,result.free.focus,localPoint(freeTarget,freeQ,-.03,-.0047,.0716),elbow)
    }
    result.right=sleeve('right',poses,result.focus,localPoint(target,q,.03,-.0047,.0716),
      // Aim the unseen elbow slightly farther out in the native lens.
      // This keeps the cuff intact at the very edge of a 2.4:1 view.
      long?[a.elbowX*.01+.045+.055*fold,a.elbowY*.01-.04-.06*fold,a.elbowZ*.01-.10-.10*fold]:
      [.27+.067*a.sway,-.29+.055*a.drive-.03*a.impact,.03-.06*a.drive])
    return result
  }
  const slope=short?.16/17.86:0
  const height=short?(.0209+.0356*slope)/Math.hypot(1,slope):wide?.0349:wood?.0379:.0515
  const hip=(short?.0938:.1434)-inertia.alert*.027
  const target=[(hip+.0863*low+.0162*run)*sway+dx,
    mix(short?-.0948:-.1157,-height,aim)+dy-.0427*run*sway-low*(short?.2918:.2987),
    mix(short?-.5013:-.474,short?-.426:-.458,aim)+(.028*run+inertia.z*.01)*sway+.052*low]
  const restRoll=short?-.074:0
  const orientation=align(target,(restRoll-.18*run-.34*low+inertia.roll)*sway+dx*.9,
    mix(mix(1/1.12,-1/1.18,low),-slope/height,aim))
  const shot=(s.shotAt??-100)<(s.weaponAt??-100)?1:t-(s.shotAt??-100)
  const age=Math.max(0,shot)*(wide?.64:broad?.78:wood?1.66:short?1:2.12)
  const kick=sin(age*22)*exp(-age*14)*(1-ease(age,.11,.23))*(wide?2.74:broad?2.99:wood?1.43:short?2.27:1)
  const u=s.reloading?unit((t-(s.reloadAt??-100))/(s.reloadDuration||1.65)):0
  const swapPose=exchange(id,u,last.exchange??={})
  const a=swapPose.body
  target[0]+=a.x*.01
  target[1]+=a.y*.01-.73*drop
  target[2]+=.042*kick+a.z*.01
  const action=turn(a.yaw,a.pitch+(short?.2:.14)*kick-.36*drop,a.roll)
  const rotation=product(action,orientation)
  const result=attach(id,base,anchor,target,product(rotation,inverse(base.orientation)))
  // Make room for both broad shapes during the middle of the action
  // even when lowered at a wall. The return remains below the near plane.
  result.tuckDepth=wide?.22-.012*(ease(u,.19,.38)-ease(u,.48,.65)):.237
  supportHand(result,poses,target,rotation,id,swapPose.hand)
  insert(result,poses,target,rotation,id,swapPose.old,alternate)
  insert(result,poses,target,rotation,id,swapPose.fresh,!alternate)
  return result
}

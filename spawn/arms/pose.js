import {equipment,isMelee,swapDuration} from '../run.js'
import {bracePose,cradlePose,cradleWrist,cupped} from '../../shared/hold-motion.js'
import {meleePose} from '../../shared/knife-motion.js'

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

function supportHand(result,poses,center,rotation,id,u){
  const press=ease(u,.05,.17)-ease(u,.68,.83)
  const long=cupped(id)
  let offset,angle
  if(id==='pistol'||id==='deagle'){
    const release=ease(u,.11,.36)-ease(u,.48,.619)
    const reach=release*sin(9.4*u-.75)
    offset=[-.0155+press*.0084-reach*.03,-.0113-press*.079-release*.26,-.0119+press*.0137+release*.031]
    const bend=turn(0,.04+press*.19,0)
    angle=product(bend,turn(-.07+reach*.51,0,-.07+press*.11))
  }else{
    const f=cradlePose(id,u)
    offset=[f.x*.01,f.y*.01,f.z*.01]
    angle=product(turn(0,0,f.roll),product(turn(0,f.pitch,0),turn(f.yaw,0,0)))
  }
  const hand=localPoint(center,rotation,offset[0],offset[1]-.0689,offset[2])
  const grip=product(rotation,angle)
  const key=long?'cradle':'support'
  result[key]=attach(key,poses[key],[0,0,0],hand,grip)
  result[key].focus=result.focus
  const wrist=long?localPoint(hand,grip,cradleWrist[0]*.01,cradleWrist[1]*.01,cradleWrist[2]*.01):
    localPoint(hand,grip,-.03,-.0047,.0716)
  result.left=sleeve('left',poses,result.focus,wrist,[long?-.34:-.25,-.31,.04])
  result.right=sleeve('right',poses,result.focus,localPoint(center,rotation,.03,-.0736,.0716),[.24,-.29,.04])
}

// The projection of the long axis lies on the same radial line as the
// center of the overlay. Keep it there during bob, sprint and zoom.
function align(point,roll,convergence){
  const x=point[0]*convergence,y=point[1]*convergence
  const z=1+Math.hypot(x,y,1)
  const length=Math.hypot(x,y,z)
  return product([-y/length,x/length,0,z/length],turn(0,0,roll))
}

export function pose(poses,s,dt){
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
    const age=when<(s.weaponAt??-100)?cadence:t-when
    const hit=s.hitAt>=when+contact-.041&&s.hitAt<=when+contact+.12
    // The simulation delivers a contact on the first tick crossing contact.
    // Show that pose once even on a long frame, then smoothly catch up.
    const elapsed=t-s.hitAt
    const delay=hit?(s.hitAt-when-contact)*(1-ease(elapsed,0,.24)):0
    const a=meleePose(id,age-delay,last.combo,hit)
    const r=a.right,l=a.left,settle=1-a.travel
    s.swingSway=a.sway
    s.swingDrive=a.drive
    s.swingImpact=a.impact
    const target=[r[0]*.01+(dx-.03*run+.03*low)*settle,
      r[1]*.01+(dy-.02*run)*settle-(long?.94:heavy?.81:.73)*drop-(long?.73:heavy?.65:.42)*low,
      r[2]*.01+(.04*run+inertia.z*.01)*settle]
    // The right pose uses ZXY. Its roll happens about the camera axis.
    const roll=r[5]+.4*drop+(.38*run+inertia.roll-.43*low)*settle
    const yaw=r[4]-.021*dx*100*settle
    const pitch=r[3]-(.1*run+(s.grounded===false?.1:0)+(long||heavy?.39*low:0))*settle
    const q=product(turn(0,0,roll),product(turn(0,pitch,0),turn(yaw,0,0)))
    const result=attach(id,base,anchor,target,product(q,inverse(base.orientation)))
    const elbow=[-.26+.03*a.sway,-.3-.03*a.drive,.05]
    if(heavy){
      const support=localPoint(target,q,0,a.grip*.01,0)
      const hand=product(q,product(turn(0,0,.07),product(turn(0,.014,0),turn(a.gripTurn,0,0))))
      result.support=attach('support',poses.support,[0,0,0],support,hand)
      result.support.focus=result.focus
      result.left=sleeve('left',poses,result.focus,localPoint(support,hand,-.03,-.0047,.0716),elbow)
    }else{
      const free=poses.free
      const freeTarget=[l[0]*.01+dx*.49,l[1]*.01+dy*.61-.73*drop-.24*low,
        l[2]*.01+.025*run+inertia.z*.0071]
      const freeQ=turn(l[4],l[3],l[5]-inertia.roll*.36)
      result.free=attach('free',free,free.pivot,freeTarget,product(freeQ,inverse(free.orientation)))
      result.left=sleeve('left',poses,result.free.focus,localPoint(freeTarget,freeQ,-.03,-.0047,.0716),elbow)
    }
    result.right=sleeve('right',poses,result.focus,localPoint(target,q,.03,-.0047,.0716),
      [.27+.067*a.sway,-.29+.055*a.drive-.03*a.impact,.03-.06*a.drive])
    return result
  }
  const slope=short?.16/17.86:0
  const height=short?(.0209+.0356*slope)/Math.hypot(1,slope):wide?.0349:wood?.0379:.0515
  const hip=(short?.0938:.1434)-inertia.alert*.027
  const target=[(hip+.0863*low+.0162*run)*sway+dx,
    mix(short?-.0948:-.1157,-height,aim)+dy-.0427*run*sway-low*(short?.2918:.2987),
    mix(short?-.5013:-.474,short?-.426:-.458,aim)+(.028*run+inertia.z*.01)*sway+.052*low]
  const restRoll=id==='carbine'?0:short?-.074:-.112
  const orientation=align(target,(restRoll-.18*run-.34*low+inertia.roll)*sway+dx*.9,
    mix(mix(1/1.12,-1/1.18,low),-slope/height,aim))
  const rest=product(orientation,inverse(base.orientation))
  const shot=(s.shotAt??-100)<(s.weaponAt??-100)?1:t-(s.shotAt??-100)
  const age=Math.max(0,shot)*(wide?.64:broad?.78:wood?1.66:short?1:2.12)
  const kick=sin(age*22)*exp(-age*14)*(1-ease(age,.11,.23))*(wide?2.74:broad?2.99:wood?1.43:short?2.27:1)
  const u=s.reloading?unit((t-(s.reloadAt??-100))/(s.reloadDuration||1.65)):1
  const tilt=ease(u,0,.235)-ease(u,.79,1)
  const release=sin(PI*ease(u,.13,.63))
  const pulse=exp(-((u-(wood?.589:.632))**2)*1250)
  const returnBeat=sin((u-.76)*29)*sin(PI*ease(u,.76,.97))
  target[0]-=.055*tilt+.014*release
  target[1]+=.055*tilt-.034*release+.007*pulse-.73*drop
  // Keep the centered lower silhouette outside the lens during recovery.
  target[2]+=.042*kick+(id==='carbine'?.042:.061)*tilt
  const action=turn(.28*tilt-.12*release,(short?.2:.14)*kick-.36*drop+.053*pulse-.12*returnBeat,
    (wide?.46:broad?.43:short?.54:-.44)*tilt+.15*release+.09*returnBeat)
  const result=attach(id,base,anchor,target,product(action,rest))
  supportHand(result,poses,target,product(action,orientation),id,u)
  return result
}

import {cases} from '../../shared/case-marks.js'
import {isMelee} from '../run.js'
import {pose} from '../arms/pose.js'
import {poses,layout} from './assets.js'

const radians=Math.PI/180
const stock=new Map()
const pieces={}
let current=null,held=null,lamp=null,rim=null,lastId='',scale=0,tuck=0,lower=0,fold=0
let plain=null,striped=null

function createStock(p){
  const type=p.type
  const {length,height,width,scale}=cases[type]
  const heading=p.heading??(p.x+p.z)*.134
  const box=spawn({
    at:[1,p.x,p.floorY+height/2,p.z],rotation:[0,heading,0],
    size:[length,height,width],handcase:{kind:type},passable:true
  })
  let item
  if(scale){
    const model=poses[type+'-world']
    item=spawn({
      at:[1,p.x,p.floorY+height,p.z],rotation:[0,heading+Math.PI/2,0],
      size:[model.width*scale,model.height*scale,length],
      handwide:type==='scatter',handlong:type==='carbine',handakWorld:type==='ak',handdeagleWorld:type==='deagle',
      handpistolWorld:type==='pistol',handknifeWorld:type==='knife',
      handswordWorld:type==='sword',handsledgeWorld:type==='sledge',passable:true
    })
  }
  return {box,item,type}
}

function discard(p,slot){
  destroy(slot.box)
  if(slot.item)destroy(slot.item)
  stock.delete(p)
}

function clear(){
  for(const [p,slot] of stock)discard(p,slot)
  if(held)destroy(held)
  if(plain)destroy(plain)
  if(striped)destroy(striped)
  plain=striped=null
  for(const id in pieces){
    destroy(pieces[id])
    delete pieces[id]
  }
  if(lamp)destroy(lamp)
  if(rim)destroy(rim)
  held=lamp=rim=null
  lastId=''
  tuck=fold=0
}

function inserts(eye){
  plain=spawn({
    at:[eye,0,-.5,-.1],rotation:[0,0,0],size:[.1,.1,.1],passable:true,
    handinsertak:false,handinsertcarbine:false,handinsertscatter:false,
    handinsertpistol:false,handinsertdeagle:false
  })
  striped=spawn({
    at:[eye,0,-.5,-.1],rotation:[0,0,0],size:[.1,.1,.1],passable:true,
    handinsertakalt:false,handinsertcarbinealt:false,handinsertscatteralt:false,
    handinsertpistolalt:false,handinsertdeaglealt:false
  })
}

// Each variant has a permanent actor, even through the brief overlap.
function showInserts(frame,lens){
  const id=frame.id
  plain.handinsertak=!!frame.insert&&id==='ak'
  plain.handinsertcarbine=!!frame.insert&&id==='carbine'
  plain.handinsertscatter=!!frame.insert&&id==='scatter'
  plain.handinsertpistol=!!frame.insert&&id==='pistol'
  plain.handinsertdeagle=!!frame.insert&&id==='deagle'
  striped.handinsertakalt=!!frame.alternate&&id==='ak'
  striped.handinsertcarbinealt=!!frame.alternate&&id==='carbine'
  striped.handinsertscatteralt=!!frame.alternate&&id==='scatter'
  striped.handinsertpistolalt=!!frame.alternate&&id==='pistol'
  striped.handinsertdeaglealt=!!frame.alternate&&id==='deagle'
  if(frame.insert)place(plain,frame.insert,lens)
  if(frame.alternate)place(striped,frame.alternate,lens)
}

function attach(eye){
  held=spawn({
    at:[eye,0,-.5,-.1],rotation:[0,0,0],size:[.1,.1,.1],passable:true,
    handpistol:false,handknife:false,handscatter:false,handcarbine:false,handpush:false,
    handsword:false,handsledge:false,handak:false,handdeagle:false
  })
  const part=()=>({
    at:[eye,0,-.5,-.1],rotation:[0,0,0],passable:true,size:[.1,.1,.1]
  })
  pieces.free=spawn({...part(),handfree:false})
  pieces.support=spawn({...part(),handsupport:false})
  pieces.cradle=spawn({...part(),handcradle:false})
  pieces.left=spawn({...part(),handleft:false})
  pieces.right=spawn({...part(),handright:false})
  // Short falloff confines reflected light to the camera attachments.
  rim=spawn({
    handrim:true,at:[eye,-.047,.036,-.106],color:[.84,.026,237],passable:true,
    'light/lamp':{intensity:.003,range:.24,castShadow:false}
  })
  lamp=spawn({
    handrim:true,at:[eye,.081,-.046,-.34],color:[.91,.151,56],passable:true,
    'light/lamp':{intensity:0,range:5.6,castShadow:false}
  })
}

function select(id,depth){
  scale=depth
  const size=spec=>[spec.width*scale,spec.height*scale,scale]
  held.handpistol=id==='pistol'
  held.handknife=id==='knife'
  held.handscatter=id==='scatter'
  held.handcarbine=id==='carbine'
  held.handpush=id==='shove'
  held.handsword=id==='sword'
  held.handsledge=id==='sledge'
  held.handak=id==='ak'
  held.handdeagle=id==='deagle'
  held.size=size(poses[id])
  if(poses[id+'-insert']){
    plain.size=size(poses[id+'-insert'])
    striped.size=size(poses[id+'-insert-alt'])
  }
  for(const key in pieces)pieces[key].size=size(poses[key])
  lastId=id
}

// Keep the long foreground mesh on the player's side of nearby geometry.
// Measure clearance along the view, with a small margin for the off-center
// wrist. A wall behind the camera or a low curb never lowers the hands.
function clearance(game,radius=.68){
  const {position:p,rotation:r}=game.camera
  const x=-Math.sin(r.y),z=-Math.cos(r.y)
  const lowest=p.y-.42+Math.min(0,Math.sin(r.x)*.56)
  let gap=radius
  for(const w of layout.walls){
    if(w[4]<lowest||p.x<w[0]-radius||p.z<w[1]-radius||p.x>w[2]+radius||p.z>w[3]+radius)continue
    const a=Math.max(w[0]-p.x,Math.min(0,w[2]-p.x))
    const b=Math.max(w[1]-p.z,Math.min(0,w[3]-p.z))
    const toward=x*a+z*b
    if(toward<=0)continue
    const d=Math.hypot(a,b)
    gap=Math.min(gap,d/Math.min(1,toward/d+.12))
  }
  for(const o of layout.obstacles){
    if(o[3]<lowest||Math.abs(o[0]-p.x)>o[2]+gap||Math.abs(o[1]-p.z)>o[2]+gap)continue
    gap=Math.min(gap,roundGap(o[0]-p.x,o[1]-p.z,o[2],x,z,radius))
  }
  for(const e of game.enemies){
    if(e.hp<=0||e.y+(e.crawling?.7:1.9)*e.scale<lowest||e.y>p.y+.3)continue
    gap=Math.min(gap,roundGap(e.x-p.x,e.z-p.z,.32*e.scale,x,z,radius))
  }
  return gap
}

function roundGap(a,b,r,x,z,radius){
  const along=x*a+z*b
  if(along<=0||along>r+radius)return radius
  const side=Math.max(0,Math.abs(x*b-z*a)-.08)
  if(side>=r)return radius
  return along-Math.sqrt(r*r-side*side)
}

function place(model,frame,lens){
  const p=frame.feetPosition,r=frame.rotation
  // Reproduce the overlay FOV by moving the authored hand pivot along Z.
  model.at.x=(p.x+.074*tuck)*scale
  model.at.y=(p.y-lower)*scale
  model.at.z=-(p.depth+frame.focus*(lens-1))*scale
  // Compensate Spawn's +Z model convention in the local YXZ basis.
  model.rotation.x=-r.pitch*radians
  model.rotation.y=Math.PI+r.yaw*radians
  model.rotation.z=-r.roll*radians
}

export function hands(game,eye,dt){
  if(current!==game){
    clear()
    current=game
  }
  if(!game||game.state.mode!=='playing'){
    if(held)clear()
    return
  }
  const s=game.state
  if(!held)attach(eye)
  if(!plain||!striped){inserts(eye);lastId=''}
  for(const p of game.supplies){
    const slot=stock.get(p)
    if(slot&&(p.readyAt>s.time||slot.type!==p.type))discard(p,slot)
    if(p.readyAt<=s.time&&slot?.type!==p.type)stock.set(p,createStock(p))
  }
  // The sword is also a scene attachment. Ease into a shallower
  // silhouette at arm's length without touching the collision model.
  if(s.weapon==='sword'){
    const close=Math.max(0,Math.min(1,(.57-clearance(game))/.31))
    const target=close*close*(3-2*close)
    // Respond inside one sprint step. Ease back out more slowly.
    fold+=(target-fold)*(1-Math.exp(-dt*(target>fold?110:14)))
    if(Math.abs(target-fold)<.0001)fold=target
  }else if(lastId!=='sword')fold=0
  const cameraSlope=Math.tan((eye.camera||1.2)/2)
  const frame=pose(poses,s,dt,fold,fold?Math.tan(66.5*radians/2)/cameraSlope:0)
  const id=frame.id
  const compact=frame.compactDepth
  // Map every offset and mesh together to keep projected size fixed.
  // Allow extra depth for the ultrawide lens during rapid turns. Only
  // lower the hands once the player is within 1.56 of an obstruction.
  const room=frame.cradle?Math.max(.22,clearance(game,1.74)):0
  if(frame.cradle||compact){
    const free=Math.max(0,(frame.cradle?room:clearance(game))-.22)
    const target=frame.cradle?Math.max(0,1-free/1.34)**2:Math.max(0,1-(free/.46)**2)
    const response=frame.cradle?110:42
    tuck+=(target-tuck)*(1-Math.exp(-dt*(target>tuck?response:12)))
    if(Math.abs(target-tuck)<.0001)tuck=target
  }else tuck=0
  lower=tuck*(frame.tuckDepth||0)
  const depth=compact?compact+(.255-compact)*tuck:
    frame.cradle?Math.min(room,1.73-1.51*tuck):id==='sword'?.39-.14*fold:
    id==='knife'?.38:isMelee(id)||s.reloading?.34:.22
  if(id!==lastId||depth!==scale)select(id,depth)
  const fov=66.5-8.5*s.pose.aim
  // The foreground responds before the buffered scene FOV catches up.
  // Hold the long silhouettes outside the near plane during that interval.
  const minimum=frame.cradle?.71+.125*s.pose.aim:.67
  const lens=Math.max(minimum,Math.min(1.18,Math.tan(fov*radians/2)/cameraSlope))
  place(held,frame,lens)
  showInserts(frame,lens)
  pieces.free.handfree=!!frame.free
  pieces.support.handsupport=!!frame.support
  pieces.cradle.handcradle=!!frame.cradle
  pieces.left.handleft=!!frame.left
  pieces.right.handright=!!frame.right
  for(const id in pieces)if(frame[id])place(pieces[id],frame[id],lens)
  // Follow the scaled assembly with its fill. Double the distance needs four
  // times the intensity to preserve the same surface brightness.
  const fill=frame.cradle||compact?depth/.22:1
  rim.at.x=.074*tuck*scale
  rim.at.y=-.047*fill-lower*scale
  rim.at.z=-.106*fill
  rim['light/lamp'].range=.24*fill
  rim['light/lamp'].intensity=((s.flashlight?.011:.007)+s.pose.aim*.004)*s.fpvRaised*fill*fill
  const age=s.time-s.shotAt
  const flash=Math.max(0,1-age/.09)
  lamp['light/lamp'].intensity=(id==='scatter'?155:id==='carbine'?91:id==='deagle'?138:118)*flash*flash*(me.reduceFlashing?.23:1)
}

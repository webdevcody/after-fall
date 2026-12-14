import {cases} from '../../shared/case-marks.js'
import {isMelee} from '../run.js'
import {pose} from '../arms/pose.js'
import {poses} from './assets.js'

const radians=Math.PI/180
const stock=new Map()
const pieces={}
let current=null,held=null,lamp=null,rim=null,lastId='',scale=0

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
  for(const id in pieces){
    destroy(pieces[id])
    delete pieces[id]
  }
  if(lamp)destroy(lamp)
  if(rim)destroy(rim)
  held=lamp=rim=null
  lastId=''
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
  for(const key in pieces)pieces[key].size=size(poses[key])
  lastId=id
}

function place(model,frame,lens){
  const p=frame.feetPosition,r=frame.rotation
  // Reproduce the overlay FOV by moving the authored hand pivot along Z.
  model.at.x=p.x*scale
  model.at.y=p.y*scale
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
  for(const p of game.supplies){
    const slot=stock.get(p)
    if(slot&&(p.readyAt>s.time||slot.type!==p.type))discard(p,slot)
    if(p.readyAt<=s.time&&slot?.type!==p.type)stock.set(p,createStock(p))
  }
  const frame=pose(poses,s,dt)
  const id=frame.id
  // The long silhouettes continue past the bottom edge. Push the entire
  // assembly out of the near plane, scaling every camera offset equally
  // so framing and wrist contacts hold even during the action tilt.
  const depth=frame.cradle?.50:id==='knife'?.38:isMelee(id)||s.reloading?.34:.22
  if(id!==lastId||depth!==scale)select(id,depth)
  const fov=66.5-8.5*s.pose.aim
  const lens=Math.max(.67,Math.min(1.18,Math.tan(fov*radians/2)/Math.tan((eye.camera||1.2)/2)))
  place(held,frame,lens)
  pieces.free.handfree=!!frame.free
  pieces.support.handsupport=!!frame.support
  pieces.cradle.handcradle=!!frame.cradle
  pieces.left.handleft=!!frame.left
  pieces.right.handright=!!frame.right
  for(const id in pieces)if(frame[id])place(pieces[id],frame[id],lens)
  // Follow the long assembly with its fill. Double the distance needs four
  // times the intensity to preserve the same surface brightness.
  const fill=frame.cradle?depth/.22:1
  rim.at.y=-.047*fill
  rim.at.z=-.106*fill
  rim['light/lamp'].range=.24*fill
  rim['light/lamp'].intensity=((s.flashlight?.011:.007)+s.pose.aim*.004)*s.fpvRaised*fill*fill
  const age=s.time-s.shotAt
  const flash=Math.max(0,1-age/.09)
  lamp['light/lamp'].intensity=(id==='scatter'?155:id==='carbine'?91:id==='deagle'?138:118)*flash*flash*(me.reduceFlashing?.23:1)
}

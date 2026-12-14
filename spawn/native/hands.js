import {pose} from '../arms/pose.js'
import {poses} from './assets.js'

const radians=Math.PI/180
const nearScale=.22
// The camera near plane can pass through a raised cuff. Give the short
// sleeves more depth while keeping their projected position and size.
const sleeveScale=.48
const stock=new Map()
const pieces={}
let current=null,held=null,lamp=null,rim=null,lastId=''

function createStock(p){
  const wide=p.type==='scatter',long=p.type==='carbine'
  const large=wide||long
  const height=large?.253:.267
  const heading=(p.x+p.z)*.134
  const box=spawn({
    at:[1,p.x,p.floorY+height/2,p.z], rotation:[0,heading,0],
    size:[large?.89:.49,height,large?.42:.32],handcase:{kind:p.type},passable:true
  })
  let item
  if(large){
    const model=poses[wide?'scatter-world':'carbine-world']
    item=spawn({
      at:[1,p.x,p.floorY+height,p.z],rotation:[0,heading+Math.PI/2,0],
      size:[model.width*1.32,model.height*1.32,.8],
      handwide:wide,handlong:long,passable:true
    })
  }
  return {box,item}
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
    handpistol:false,handknife:false,handscatter:false,handcarbine:false,handpush:false
  })
  const part=(spec,scale=nearScale)=>({
    at:[eye,0,-.5,-.1],rotation:[0,0,0],passable:true,
    size:[spec.width*scale,spec.height*scale,scale]
  })
  pieces.free=spawn({...part(poses.free),handfree:false})
  pieces.support=spawn({...part(poses.support),handsupport:false})
  pieces.left=spawn({...part(poses.left,sleeveScale),handleft:false})
  pieces.right=spawn({...part(poses.right,sleeveScale),handright:false})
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

function select(id){
  const spec=poses[id]
  held.handpistol=id==='pistol'
  held.handknife=id==='knife'
  held.handscatter=id==='scatter'
  held.handcarbine=id==='carbine'
  held.handpush=id==='shove'
  held.size=[spec.width*nearScale,spec.height*nearScale,nearScale]
  lastId=id
}

function place(model,frame,lens){
  const p=frame.feetPosition,r=frame.rotation
  // Reproduce the overlay FOV by moving the authored hand pivot along Z.
  // Scale each attachment uniformly around the eye to preserve its image.
  const scale=frame.id==='left'||frame.id==='right'?sleeveScale:nearScale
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
    if(p.readyAt<=s.time){
      if(!slot)stock.set(p,createStock(p))
    }else if(slot)discard(p,slot)
  }
  const frame=pose(poses,s,dt)
  const id=frame.id
  if(id!==lastId)select(id)
  const fov=66.5-8.5*s.pose.aim
  const lens=Math.max(.67,Math.min(1.18,Math.tan(fov*radians/2)/Math.tan((eye.camera||1.2)/2)))
  place(held,frame,lens)
  pieces.free.handfree=!!frame.free
  pieces.support.handsupport=!!frame.support
  pieces.left.handleft=!!frame.left
  pieces.right.handright=!!frame.right
  for(const id in pieces)if(frame[id])place(pieces[id],frame[id],lens)
  rim['light/lamp'].intensity=((s.flashlight?.011:.007)+s.pose.aim*.004)*s.fpvRaised
  const age=s.time-s.shotAt
  const flash=Math.max(0,1-age/.09)
  lamp['light/lamp'].intensity=(id==='scatter'?155:id==='carbine'?91:118)*flash*flash*(me.reduceFlashing?.23:1)
}

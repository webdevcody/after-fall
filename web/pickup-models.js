import * as T from 'three'
import {cases,caseMarks} from '../shared/case-marks.js'
import {Part} from '../shared/models/firstperson-models.js'
import {createPickupModel} from '../shared/models/arena-models.js'

// Case dimensions and luminous pictograms match the native supply caches.
// Bake the latches, knuckles and colored markings into two draw calls.
function supplyCase(type){
  const {length:l,height:h,width:w,color}=cases[type]
  const body=new T.MeshStandardMaterial({vertexColors:true,roughness:.61,metalness:.26})
  const marks=new T.MeshBasicMaterial({vertexColors:true})
  const shell=new Part({body,marks})
  const glow=new T.Color(color)
  glow.multiply(glow).multiplyScalar(1.19)
  const paint=new T.Color(color).multiplyScalar(.24)
  const dark=0x16191b,rail=0x2b2f30
  shell.box('body',0x363936,[0,-.054*h,0],[.98*l,.858*h,.946*w],.023)
  shell.box('body',dark,[0,.26*h,0],[.988*l,.082*h,.971*w],.007)
  shell.box('body',paint,[0,.39*h,0],[.982*l,.207*h,.972*w],.012)
  for(const side of [-1,1]){
    const d=side*.318*l
    shell.box('body',rail,[d,0,0],[.047,h,w],.008)
    shell.box('body',dark,[0,-.418*h,side*.447*w],[.925*l,.163*h,.095*w],.006)
    shell.box('marks',glow,[side*.493*l,.37*h,0],[.01,.082*h,.416*w])
    shell.box('marks',glow,[0,.37*h,side*.488*w],[.55*l,.012,.004])
    for(const front of [-1,1]){
      shell.box('body',0x746e5b,[d,.22*h,front*.502*w],[.038,.295*h,.015],.004)
      shell.box('body',0xa79d81,[d,.19*h,front*.523*w],[.043,.094*h,.009])
      shell.box('marks',glow,[d,.382*h,front*.505*w],[.029,.032,.004])
    }
    for(const [x,y,dx,dy] of caseMarks(type)){
      shell.box('marks',glow,[x*l*side,(y-.045)*h,side*.476*w],[dx*l,dy*h,.006])
      if(side===1)shell.box('marks',glow,[x*l,.492*h,-y*h],[dx*l,.005,dy*h])
    }
  }
  const model=shell.build()
  model.name='Supply case '+type
  model.children[0].receiveShadow=true
  return model
}

// Short dark contact under each box with a little bounced color just beyond
// its edges. The floor card is generated once per type, even after swaps.
function footprint({length,width,color}){
  const sx=length+.41,sz=width+.41
  const n=64,rgba=new Uint8Array(n*n*4)
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=Math.abs((i+.5)/n-.5)*sx,z=Math.abs((j+.5)/n-.5)*sz
    const distance=Math.hypot(Math.max(x-length*.5,0),Math.max(z-width*.5,0))
    const bounce=Math.exp(-distance*19)*T.MathUtils.smoothstep(distance,.008,.056)
    const k=4*(i+j*n)
    rgba[k]=rgba[k+1]=rgba[k+2]=Math.round(43*bounce)
    rgba[k+3]=Math.round(212*Math.exp(-distance*14))
  }
  const texture=new T.DataTexture(rgba,n,n)
  texture.minFilter=texture.magFilter=T.LinearFilter
  texture.needsUpdate=true
  const floor=new T.Mesh(new T.PlaneGeometry(sx,sz).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({map:texture,color,transparent:true,depthWrite:false}))
  floor.position.y=.013
  return floor
}

function template(type){
  const spec=cases[type],model=new T.Group()
  const box=supplyCase(type)
  box.position.y=spec.height/2
  model.add(box,footprint(spec))
  if(spec.scale){
    const gear=createPickupModel(type)
    gear.scale.setScalar(spec.scale)
    gear.rotation.y=Math.PI/2
    gear.position.y=spec.height+.003-new T.Box3().setFromObject(gear).min.y
    model.add(gear)
  }
  return model
}

// A swap only changes the visible subtree. Reuse geometry and materials for
// every appearance of a piece of gear, including dropped starting equipment.
export function updatePickupModel(p,type=p.type){
  if(p.displayType===type)return
  if(!p.templates.has(type))p.templates.set(type,template(type))
  p.model?.removeFromParent()
  p.model=p.templates.get(type).clone()
  p.mesh.add(p.model)
  p.special=!!cases[type].scale
  p.displayType=type
}

export function createPickups(scene,level){
  const templates=new Map()
  return level.pickups.map(item=>{
    const mesh=new T.Group()
    mesh.position.set(item.x,item.y??level.height(item.x,item.z),item.z)
    mesh.rotation.y=item.heading??(item.x+item.z)*.134
    scene.add(mesh)
    const p={...item,mesh,templates,readyAt:0}
    updatePickupModel(p)
    return p
  })
}

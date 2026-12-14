import {draw as pistol} from './props/pistol.js'
import {draw as deagle} from './props/deagle.js'
import {draw as ak} from './props/ak.js'
import {draw as scatter} from './props/scatter.js'
import {draw as carbine} from './props/carbine.js'
import * as T from 'three'
import {Part} from './firstperson-models.js'
import {meleePickup} from './rescue-kit.js'
import {insertCenter} from '../reload-motion.js'

const props={pistol,deagle,ak,scatter,carbine}
const {PI}=Math
const black=0x1d201f,coal=0x292b2b,iron=0x494d4e,slate=0x606264
const linen=0xbbad88

// Fictional solid game props. Camera-facing ridges and bevels share the
// pickup silhouette. All scale, alignment and details are artistic choices.
const looks={
  scatter:{markerHeight:10.38,flareZ:-62},
  carbine:{markerHeight:12.04,flareZ:-54.8},
  ak:{markerHeight:10.68,flareZ:-58.4}
}

export function arenaModel(id,m){
  const part=new Part(m)
  const {markerHeight,flareZ}=looks[id]
  props[id](part,true)
  const dark=id==='carbine'
  for(const side of [-1,1])part.disc('trim',linen,[side*(dark?1.46:1.14),markerHeight,dark?3.95:3.29],.149,.13,undefined,10)
  const model=part.build()
  model.name='First-person '+id
  return {model,markerHeight,flareZ}
}

function curvedPanel(part,detail,tone=0x343836){
  // Keep a continuous gestural arc in silhouette, with shallow raised
  // ribs and a scuffed edge. No hidden surfaces or articulated internals.
  const path=[
    [-21.14,2.42],[-21.58,-.24],[-22.46,-3.72],[-24.37,-7.67],[-26.67,-10.89],
    [-21.46,-14.64],[-18.16,-10.16],[-16.21,-6.41],[-14.79,-2.03],[-14.34,2.42]
  ]
  const shape=new T.Shape()
  for(const [i,[z,y]] of path.entries())shape[i?'lineTo':'moveTo'](-z,y)
  const shell=new T.ExtrudeGeometry(shape,{depth:3.29,bevelSegments:detail?2:1,
    bevelEnabled:detail,bevelThickness:.19,bevelSize:.14})
  shell.translate(0,0,-1.645)
  shell.rotateY(PI/2)
  const {uv,position}=shell.attributes
  for(let i=0;i<position.count;i++)uv.setXY(i,position.getY(i)*.086,position.getZ(i)*.086)
  part.add(shell,'frame',tone)
  if(!detail)return
  for(const sign of [-1,1]){
    const x=sign*1.87
    for(let i=0;i<4;i++){
      const z=-20.54+i*1.63
      part.line('frame',i===0?iron:0x4d514c,[[x,.62,z],[x,-2.98,z-.69],
        [x,-6.31,z-1.91],[x,-8.58-i*.52,z-3.19-i*.23],[x,-10.42-i*.72,z-4.55-i*.54]],.14)
    }
  }
  part.box('rubber',black,[0,-12.86,-24.06],[4.04,1.04,6.94],.23,[.623,0,0])
}

// Two solid, decorative inserts per game item. A cool single stripe and a
// second, warm double stripe stay distinct in the dark. The same geometry
// and colors are baked into the low-cost camera attachments for Spawn.
export function insertModel(id,alternate=false){
  const surface=new T.MeshStandardMaterial({name:'Worn enamel',roughness:.57,metalness:.31,vertexColors:true})
  const p=new Part({frame:surface,rubber:surface})
  const body=alternate?0x666864:0x3f494a
  const strip=alternate?0xda8b37:0x82a1a1
  const rim=alternate?0x8e8d7e:0x647378
  const box=(shade,at,size,r=.12,rotation)=>p.box('frame',shade,at,size,r,rotation,.12)
  const label=(y,z,w,d,angle=0)=>{
    box(strip,[0,y,z],[w,alternate?1.04:.84,d],.13,[angle,0,0])
    if(alternate){
      box(0xead7a2,[0,y+.81,z+.81*angle],[w-.02,.23,d-.03],.076,[angle,0,0])
      // A second weathered strip stays visible above the fingertips.
      const [yy,zz,ww,dd,r]=id==='ak'?[-3.74,-19.15,4.13,7.25,.286]:
        id==='carbine'?[-3.62,-15.74,4.19,6.53,.19]:
        id==='scatter'?[-1.27,-11.47,5.06,8.5,0]:[-2.01,.43,3.29,4.86,-.12]
      box(0xc78b46,[0,yy,zz],[ww,.7,dd],.09,[r,0,0])
      for(let i=0;i<5;i++){
        const dx=ww*(.17*i-.33),dy=i%2?.19:-.22
        const dz=dd*.5+.017
        box(i===3?rim:0x855a37,[dx,yy+dy*Math.cos(r)-dz*Math.sin(r),
          zz+dy*Math.sin(r)+dz*Math.cos(r)],[.17+i*.022,.082,.048],0,[r,0,.24*i])
      }
    }
    for(const side of [-1,1])for(let k=0;k<4;k++){
      box(k===1?0x9b8568:coal,[side*w*.5,y-.066,z-.28*k+.19],[.048,.43,.139],0,[angle,0,0])
    }
  }
  if(id==='ak'){
    curvedPanel(p,true,body)
    label(-9.49,-21.64,4.09,7.3,.46)
    box(rim,[0,1.46,-17.74],[3.93,.62,6.97])
    box(coal,[0,1.97,-17.71],[3.81,.52,6.81])
  }else if(id==='carbine'){
    box(body,[0,-3.32,-15.64],[3.84,15.47,6.38],.42,[.19,0,0])
    box(coal,[0,-10.79,-17.07],[4.14,1.12,6.71],.29,[.19,0,0])
    for(const side of [-1,1])for(let i=-1;i<=1;i++){
      box(rim,[side*1.93,-3.97,-15.82+i*1.54],[.16,10.4,.74],.08,[.19,0,0])
    }
    label(-8.53,-16.64,4.16,6.56,.19)
    box(rim,[0,1.97,-14.64],[4.06,.37,6.55],.14,[.19,0,0])
  }else if(id==='scatter'){
    // A squat, ribbed supply pack gives the broad silhouette its own
    // exchange gesture, distinct from both the curved and narrow props.
    box(alternate?0x915236:0x605549,[0,-2.65,-11.47],[4.77,8.79,8.34],.64)
    for(const side of [-1,1])for(let i=-2;i<=2;i++){
      box(rim,[side*2.38,-1.91,-11.47+i*1.37],[.22,5.94,.87],.1)
    }
    box(coal,[0,1.23,-11.47],[4.94,1.13,8.61],.32)
    box(black,[0,-6.81,-11.47],[4.93,1.07,8.51],.38)
    label(-5.01,-11.47,5.08,8.5)
  }else{
    const broad=id==='deagle'
    box(broad?rim:body,[0,-2.46,.43],[3.03,9.74,4.71],.27,[-.12,0,0])
    box(alternate?0x76654d:black,[0,-7.85,1.04],[3.94,1.58,5.64],.28,[-.12,0,0])
    box(broad?0x979789:iron,[0,-6.89,.89],[3.42,.44,5.15],.16)
    for(const side of [-1,1]){
      box(iron,[side*1.51,-2.72,.43],[.1,6.54,3.16],.044,[-.12,0,0])
      for(let j=0;j<4;j++)box(rim,[side*1.56,-.41-j*1.46,.23+j*.17],[.12,.25,2.12],.028,[-.12,0,0])
    }
    label(-5.67,.81,3.24,4.86,-.12)
    box(strip,[0,-8.16,1.05],[3.96,.34,5.72],.16,[-.12,0,0])
  }
  const [x,y,z]=insertCenter[id]
  const model=p.build()
  for(const mesh of model.children)mesh.geometry.translate(-x,-y,-z)
  model.name=id+'-insert'+(alternate?'-alt':'')
  return model
}

function knifePickup(part){
  part.box('frame',coal,[0,-1.21,0],[3.46,14.67,4.37])
  for(let i=0;i<7;i++)part.box('frame',iron,[0,-6.42+i*1.79,0],[3.61,.82,4.62])
  part.box('frame',0xb46b35,[0,6.21,0],[8.96,1.57,4.26])
  part.box('glow',0xaeebe1,[0,6.32,2.16],[7.81,.46,.16])
  const shape=new T.Shape()
  shape.moveTo(-2.3,6);shape.lineTo(2.6,6);shape.lineTo(2.3,18)
  shape.quadraticCurveTo(2.1,21.4,-2.49,25.11)
  part.add(new T.ExtrudeGeometry(shape,{depth:.47,bevelSize:.19,bevelThickness:.22,
    bevelSegments:1,curveSegments:4}),'frame',0xc3d0cb,[0,0,-.21])
  part.box('frame',slate,[-1.24,13.89,.48],[.49,10.28,.08])
}

// Two draws per pickup. Every copy lies flat with the long axis along Z.
export function createPickupModel(kind){
  const blade=['knife','sword','sledge'].includes(kind)
  if(!blade&&!Object.hasOwn(props,kind))throw new RangeError('Unknown pickup '+kind)
  const armor=new T.MeshStandardMaterial({vertexColors:true,roughness:.5,metalness:.22})
  const trim=new T.MeshStandardMaterial({vertexColors:true,roughness:.68,metalness:.12})
  const part=new Part({frame:armor,glow:trim,trim})
  if(props[kind])props[kind](part,false)
  else if(kind==='sword'||kind==='sledge')meleePickup(kind,part)
  else knifePickup(part)
  const model=part.build()
  for(const mesh of model.children){
    if(blade)mesh.geometry.rotateX(-PI*.5)
    else mesh.geometry.rotateZ(PI*.5)
  }
  const center=new T.Box3().setFromObject(model).getCenter(new T.Vector3())
  for(const mesh of model.children){
    mesh.geometry.translate(-center.x,-center.y,-center.z)
    mesh.geometry.scale(.01,.01,.01)
    mesh.castShadow=mesh.receiveShadow=true
  }
  model.name='Pickup '+kind
  return model
}

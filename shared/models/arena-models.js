import * as T from 'three'
import {Part,seededRandom,stencil} from './firstperson-models.js'
import {meleePickup} from './rescue-kit.js'

const {PI}=Math
const black=0x1d201f,coal=0x292b2b,iron=0x494d4e,slate=0x606264,ash=0x77796e
const walnut=0x70422c,sienna=0x9f5430,linen=0xbbad88

// Fictional solid game props. Camera-facing ridges and bevels share the
// pickup silhouette. All scale, alignment and details are artistic choices.
const looks={
  scatter:{paint:0x343534,edge:0x515553,warm:walnut,halfWidth:2.67,markerHeight:10.38,flareZ:-62},
  carbine:{paint:0x393c3b,edge:0x525856,warm:0x45463e,halfWidth:2.76,markerHeight:12.04,flareZ:-54.8},
  ak:{paint:0x414646,edge:0x6c685e,warm:sienna,halfWidth:2.57,markerHeight:10.68,flareZ:-58.4}
}

function silhouette(id,p,detail){
  const broad=id==='scatter',dark=id==='carbine',weather=id==='ak'
  const {paint,edge,warm,halfWidth:w,markerHeight:height,flareZ:front}=looks[id]
  const box=(color,at,size,r=.33,turn,material='frame')=>p.box(
    detail?material:'frame',color,at,size,detail?r:0,turn,detail?.15:0)
  const ring=(color,at,r,d,material='frame')=>p.disc(detail?material:'frame',color,at,r,d,undefined,detail?24:8)
  const coat=(at,size,r,turn)=>box(warm,at,size,r,turn,dark?'rubber':'timber')
  const y=6.89
  box(broad?walnut:black,[0,-.39,0],[3.55,12.2,5.31],.64,[-.19,0,0],broad?'timber':'rubber')
  box(black,[0,2.38,-6.88],[4.19,2.18,17.87],.49)
  box(paint,[0,4.74,-7.26],[4.79,3.55,24.29],.54)
  box(paint,[0,y,-6.85],[2*w,broad?5.46:4.14,23.82],broad?1.06:.69)
  // Blank faceted ends keep the silhouette simple in close-up.
  const start=front+1.84
  ring(iron,[0,y,(start-20)*.5],broad?1.43:1.01,-20-start)
  ring(coal,[0,y,start],broad?1.66:1.23,2.86)
  if(broad){
    ring(black,[0,4.05,-34.83],1.29,31.77)
    coat([0,4.17,-29.76],[5.18,5.64,16.62],1.87)
    box(iron,[0,8.43,-37.3],[1.18,.57,42.37],.16)
    coat([0,4.71,5.87],[4.73,6.18,4.45],.97,[.092,0,0])
    box(black,[0,7.88,6.03],[3.98,.93,3.55],.42,[.19,0,0])
  }else{
    box(iron,[0,4.21,-17.46],[4.46,4.06,10.17],.48)
    box(coal,[0,6.37,4.86],[4.21,4.67,4.53],.53)
    if(weather){
      ring(iron,[0,7.71,-7.11],2.06,23.56)
      coat([0,5.12,-28.42],[4.98,4.67,14.3],1.44)
      coat([0,8.18,-30.27],[3.79,2.71,10.33],1.14)
      box(iron,[0,7.38,-36.45],[4.28,5.61,1.43],.41)
      box(black,[0,3.37,-17.02],[3.82,4.82,6.07],.35,[.23,0,0])
      for(let i=0;i<4;i++){
        const a=.19+i*.13
        box(coal,[0,.06-i*2.73,-17.64-i*.86-i*i*.21],[3.61,3.88,6.42],.38,[a,0,0])
      }
    }else{
      box(black,[0,6.89,-29.89],[4.86,5.53,23.76],.92)
      box(warm,[0,7.33,-29.89],[5.15,4.87,22.28],.74)
      box(coal,[0,9.61,-17.23],[3.97,1.55,43.31],.18)
      box(iron,[0,-3.32,-15.64],[3.84,15.47,6.38],.48,[.19,0,0])
      box(black,[0,-10.79,-17.07],[4.14,1.12,6.71],.29,[.19,0,0])
    }
  }
  if(!detail){
    // The map copy lays flat, with an extra band of worn paint on top.
    for(const s of [-1,1]){
      const x=s*(broad?2.72:dark?2.83:2.61)
      for(let i=0;i<5;i++)p.box('trim',i===0?ash:black,[x,6.13,-8.21+i*.81],[.13,2.99,.31],0,[-.31,0,0])
      p.box('trim',edge,[x,6.67,-14.45],[.1,1.84,6.08])
      if(dark)p.box('frame',coal,[s*1.47,11.37,1.87],[.75,2.83,2.56])
    }
    return
  }
  // Distress is strongest on corners that catch a passing streetlight.
  const random=seededRandom(dark?441:broad?92:16)
  for(const side of [-1,1]){
    const x=side*w
    const cx=side*(w-.36)
    box(black,[x,6.18,-7.32],[.16,2.36,14.72],.073)
    box(paint,[x*1.029,6.19,-7.57],[.13,2.03,13.85],.062)
    for(let i=0;i<4;i++){
      const z=1.9-i*5.38
      p.disc('frame',black,[x,5.27,z],.32,.31,[0,0,PI/2],10)
      p.disc('steel',i===2?ash:iron,[x*1.06,5.27,z],.19,.19,[0,0,PI/2],8)
    }
    for(let i=0;i<34;i++){
      const z=3.73-random()*18.23
      box(i%4?edge:ash,[cx+side*.18,7.86+random()*.63,z],[.46,.054,.08+random()*.83],0,
        [random()*.37,.46*side,-.48*side],'steel')
    }
    if(broad){
      for(let i=0;i<19;i++){
        box(i%3?0x432a20:0x56392a,[side*2.52,4.38,-35.93+i*.69],[.18,3.12,.28],.08,[0,0,side*.052],'timber')
      }
      box(iron,[side*1.67,9.58,-5.65],[.39,.23,15.9],.1)
    }else if(weather){
      for(let i=0;i<4;i++)box(black,[side*2.32,6.71,-32.12+i*2.4],[.37,1.08,1.54],.17)
      for(let i=0;i<3;i++){
        const z=-19.42+i*1.86
        p.line('frame',iron,[[side*1.83,1,z],[side*1.83,-2,z-.61],
          [side*1.83,-5.6,z-1.8],[side*1.83,-8.33,z-3.7]],.16)
      }
      box(sienna,[side*1.43,-.16,.12],[.88,7.64,5.47],.32,[-.18,0,0],'timber')
    }else{
      for(let i=0;i<10;i++){
        box(black,[side*2.5,7.97,-38.31+i*1.86],[.39,.93,1.46],.18)
        box(iron,[side*2.51,5.8,-38.23+i*1.84],[.43,1.19,1.26],.17)
      }
      for(let i=-1;i<=1;i++)box(coal,[side*1.93,-3.97,-15.82+i*1.54],[.16,10.4,.74],.08,[.19,0,0])
    }
    for(const z of [front+3.38,front+4,front+4.64])box(edge,[side*(broad?1.43:1.01),6.84,z],[.15,.88,.19],.04)
  }
  if(dark){
    for(let i=0;i<26;i++)box(i%9?coal:iron,[0,10.13,2.8-i*1.57],[4.31,.77,.89],.19)
    for(const side of [-1,1]){
      box(black,[side*1.41,11.22,1.9],[1.04,3.43,3.89],.27,[0,0,-side*.15])
      box(slate,[side*1.62,12.58,1.88],[.79,1.31,3.71],.29,[0,0,-side*.16])
    }
    p.add(new T.TorusGeometry(1.23,.37,7,19),'frame',coal,[0,height,2.22])
    p.add(new T.TorusGeometry(1.12,.059,5,18),'steel',slate,[0,height,2.54])
  }else{
    const top=broad?9.34:9.47
    box(coal,[0,top,-3.4],[2.81,.62,11.81],.21)
    for(let j=0;j<12;j++)box(iron,[0,top+.31,.36-j*.64],[2.15,.13,.29],.048)
    for(const side of [-1,1])box(black,[side*1.17,height-.44,2.23],[1.17,1.76,2.09],.32)
  }
  for(const side of [-1,1]){
    p.disc('trim',linen,[side*(dark?1.46:1.14),height,dark?3.95:3.29],.149,.13,undefined,10)
  }
  const z=front+5.8
  box(coal,[0,(height+y)/2,z],[.71,height-y+.19,1.3],.18)
  box(ash,[0,height,z+.64],[.24,.34,.18],.064,undefined,"steel")
  ring(iron,[0,y,7.47],broad?1.76:1.86,.43)
  ring(black,[0,y,7.73],1.56,.23)
  for(let i=-2;i<=2;i++)box(i===2?edge:iron,[0,y+i*.41,7.86],[2.52-Math.abs(i)*.24,.19,.16],.05)
  for(const z of [front+5.28,-18.46])ring(black,[0,y,z],broad?1.72:1.43,.72)
}

export function arenaModel(id,m){
  const part=new Part(m)
  silhouette(id,part,true)
  const model=part.build()
  model.name='First-person '+id
  const {halfWidth,markerHeight,flareZ}=looks[id]
  stencil(model,id==='carbine'?'5 1 8 2':id==='ak'?'K 376':'F 087',5.64,[-halfWidth-.18,6.28,-6.9],[0,-PI/2,0],'#aba993')
  return {model,markerHeight,flareZ}
}

function compact(part,id){
  if(id==='knife'){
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
    return
  }
  const broad=id==='deagle'
  const color=broad?0x777f83:iron
  part.box('frame',coal,[0,0,0],[3.91,12.79,6.17],0,[-.18,0,0])
  part.box('frame',broad?0x535454:coal,[0,4.51,-6.71],[4.81,3.67,21.31])
  part.box('frame',color,[0,7.31,broad?-10:-7],[broad?5.07:4.45,broad?4.06:3.49,broad?29.7:24.68])
  part.box('frame',color,[0,6.41,broad?-22.63:-17.93],[4.77,4.71,3.54])
  part.box('frame',black,[0,9.12,3.44],[3.47,1.12,1.91])
  if(broad){
    part.box('frame',coal,[0,9.33,-11.03],[3.45,.44,24.21])
    part.box('frame',slate,[0,9.59,-15.97],[1.69,.21,13.92])
    part.box('frame',black,[0,9.92,-23.14],[1.08,1.17,1.24])
    part.box('frame',black,[0,6.63,-24.96],[4.38,3.92,.44])
    for(const side of [-1,1]){
      part.box('trim',coal,[side*2.52,5.45,-10.27],[.21,.27,28.56])
      part.box('trim',iron,[side*2.53,8.94,-10.06],[.21,.32,28.76])
      part.box('trim',black,[side*2.45,4.38,2.68],[.43,2.44,3.87],0,[-.11,0,0])
    }
  }
  for(const d of [-1,1]){
    part.box('trim',black,[d*2.02,-1.65,.43],[.32,7.57,4.78],0,[-.19,0,0])
    for(let i=0;i<4;i++)part.box('trim',iron,[d*2.21,-3.74+i*1.24,.37],[.17,.57,4.41])
    part.box('trim',black,[d*2.39,4.79,-8.91],[.16,.51,13.14])
    if(broad)part.box('trim',coal,[d*2.55,7.41,-13.82],[.16,.39,14.11])
    for(let i=0;i<6;i++)part.box('trim',black,[d*(broad?2.55:2.27),7.6,-2.89+.84*i],[.14,2.68,.41],0,[.31,0,0])
  }
}

// Two draws per pickup. Every copy lies flat with the long axis along Z.
export function createPickupModel(kind){
  const blade=['knife','sword','sledge'].includes(kind)
  if(!blade&&kind!=='pistol'&&kind!=='deagle'&&!looks[kind])throw new RangeError('Unknown pickup '+kind)
  const armor=new T.MeshStandardMaterial({vertexColors:true,roughness:.5,metalness:.22})
  const trim=new T.MeshStandardMaterial({vertexColors:true,roughness:.68,metalness:.12})
  const part=new Part({frame:armor,glow:trim,trim})
  if(looks[kind])silhouette(kind,part,false)
  else if(kind==='sword'||kind==='sledge')meleePickup(kind,part)
  else compact(part,kind)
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

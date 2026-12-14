import * as T from 'three'
import {Part,loft,seededRandom,stencil} from './firstperson-models.js'
import {meleePickup} from './rescue-kit.js'
import {insertCenter} from '../reload-motion.js'

const {PI}=Math
const black=0x1d201f,coal=0x292b2b,iron=0x494d4e,slate=0x606264,ash=0x77796e
const walnut=0x74462e,sienna=0x945334,linen=0xbbad88

// Fictional solid game props. Camera-facing ridges and bevels share the
// pickup silhouette. All scale, alignment and details are artistic choices.
const looks={
  scatter:{paint:0x343534,edge:0x515553,warm:walnut,halfWidth:2.67,markerHeight:10.38,flareZ:-62},
  carbine:{paint:0x393c3b,edge:0x525856,warm:0x45463e,halfWidth:2.76,markerHeight:12.04,flareZ:-54.8},
  ak:{paint:0x414646,edge:0x6c685e,warm:sienna,halfWidth:2.57,markerHeight:10.68,flareZ:-58.4}
}

// Tapered, closed forms give each game silhouette a different sweep back
// toward the camera. The pickup and foreground versions share one contour.
function sweep(part,id,detail){
  const walnutSkin=id==='scatter',charcoal=id==='carbine'
  const add=(shape,color,material='frame')=>part.add(shape,detail?material:'frame',color)
  const body=(rows,color,finish)=>add(loft(rows,detail?24:8),color,finish)
  const grain=walnutSkin?0x754630:0x955739
  const finish=charcoal?'rubber':'timber'
  const color=charcoal?0x464943:grain
  // Keep every foreground cross section, seam and wrap on the same
  // center plane as the distant silhouette, even in a tight close-up.
  if(charcoal){
    body([
      [4.31,0,6.76,1.92,1.96],[5.71,0,6.71,2.27,2.29],
      [6.97,0,6.69,2.19,2.12],[7.46,0,6.62,1.79,1.82],
      [12.42,0,5.99,1.66,1.74],[15.87,0,5.51,1.79,1.87],
      [16.18,0,5.49,.05,.08]
    ],0x505456,'steel')
    body([
      [11.97,0,6.07,.31,.36],[12.24,0,5.92,1.78,1.87,.54],
      [12.83,0,5.71,2.26,2.4,.58],[15.97,0,5.16,2.31,2.83,.51],
      [18.19,0,4.36,2.39,3.39,.47],[20.79,0,3.24,2.41,4.18,.43],
      [21.17,0,3.21,2.31,4.11,.45],[21.21,0,3.21,.04,.04]
    ],color,finish)
  }else{
    const drop=walnutSkin?.68:0
    body([
      [3.72,0,6.39,.13,.14],[4.28,0,6.47,2.13,2.32,.65],
      [5.67,0,6.49,2.42,2.45,.61],[6.18,0,6.49,2.41,2.43,.57],
      [7.37,0,6.38,2.07,2.19,.72],[8.19,0,6.24,1.97,2.23,.73],
      [9.42,0,5.99,1.98,2.27,.72],[11.27,0,5.5,2.13,2.35,.83],
      [12.42,0,5.19,2.26,2.6,.81],[13.53,0,4.93-drop*.39,2.38,2.91,.73],
      [14.49,0,4.64-drop*.65,2.41,3.31,.72],
      [18.29,0,3.31-drop,2.47,4.52,.68],[20.63,0,2.91-drop,2.59,4.97,.61],
      [21.24,0,2.89-drop,2.53,4.92,.64],[21.28,0,2.89-drop,.04,.04]
    ],color,finish)
  }
  // Wrapped end with planar UVs so the grain does not converge into a
  // starburst at the camera-facing cap. Keep the center of frame clear.
  const tailY=charcoal?3.26:walnutSkin?2.23:2.87
  const H=charcoal?4.22:5.03
  if(!detail){
    const end=loft([
      [20.44,0,tailY+.1,2.58,H-.17,.58],
      [20.83,0,tailY,2.74,H+.03,.56],
      [21.29,0,tailY-.2,2.79,H+.03,.58],
      [22.44,0,tailY-1.18,2.72,H-.12,.62],
      [23.36,0,tailY-2.08,2.6,H-.21,.63],
      [23.76,0,tailY-2.36,2.47,H-.44,.64],
      [23.88,0,tailY-2.4,2.16,H-.79,.76],
      [23.91,0,tailY-2.4,.01,.01]
    ],8)
    const {position,uv}=end.attributes
    for(let i=0;i<position.count;i++)uv.setXY(i,position.getX(i)*.126,position.getY(i)*.126)
    add(end,0x262827,'rubber')
    return
  }
  // Continue the close silhouette out to the lower camera edge.
  // This foreground extension is omitted from the small world copy.
  const skirt=loft([
    [20.06,0,tailY+.16,2.49,H-.23,.58],
    [20.39,0,tailY+.18,2.72,H+.16,.58],
    [21.26,0,tailY-.06,2.78,H+.27,.55],
    [22.56,0,tailY-.78,2.74,H+.15,.54],
    [24.43,0,tailY-3.08,2.58,H+.08,.55],
    [26.72,0,tailY-5.76,2.32,H-.32,.56],
    [28.97,0,tailY-7.56,2.18,H-.5,.54],
    [29.86,0,tailY-8.23,2.09,H-.86,.5],
    [29.91,0,tailY-8.27,.02,.04,.57]
  ],24)
  const pos=skirt.attributes.position,map=skirt.attributes.uv
  for(let i=0;i<pos.count;i++)map.setXY(i,pos.getX(i)*.08,(pos.getY(i)-pos.getZ(i))*.08)
  add(skirt,0x303334,'rubber')
  for(let i=0;i<3;i++){
    const z=21.29+i*.88,r=i*.54
    const yy=tailY-.079-r
    body([[z-.13,0,yy+.15,2.8,H+.29,.58],[z-.04,0,yy+.11,2.87,H+.33,.58],
      [z+.14,0,yy,2.86,H+.29,.58],[z+.19,0,yy-.11,2.72,H,.59]],
    i===0?0x555349:0x222426,'rubber')
  }
  // Polished black lacquer, a seam in the casting and a few worn spots.
  const dark=charcoal?0x282d2c:0x282827
  for(const z of charcoal?[6.86,7.45,8.02,8.43]:[5.48,5.94]){
    const y=charcoal?6.58:6.49
    const radius=charcoal?(z<7?2.29:1.94):2.51
    body([[z-.21,0,y,radius-.21,radius-.21,.72],[z-.15,0,y,radius,radius,.67],
      [z+.07,0,y,radius,radius,.67],[z+.12,0,y,radius-.2,radius-.17,.7]],
      z===5.94||z===8.02?0x7f7664:dark,'steel')
  }
  if(charcoal){
    for(let j=0;j<4;j++){
      const z=14.14+j*1.29
      part.box('rubber',black,[0,7.96-.063*(z-14),z],[3.41,.31,.68],.14,[.054,0,0])
    }
    for(const s of [-1,1])part.line('steel',iron,[[s*1.44,7.41,13.17],[s*1.77,7.43,15.83],
      [s*1.83,7.11,20.38]],.077)
  }else{
    const random=seededRandom(walnutSkin?2917:9401)
    for(let i=0;i<18;i++){
      const z=8.41+random()*3.07
      const x=(random()-.5)*1.47
      const y=8.4-.2*(z-8.41)
      part.box('timber',i%4?0xae7853:0x684533,[x,y,z],
        [.036+random()*.04,.076,.21+random()*.5],0,[.22,.19+.55*random(),0])
    }
    if(!walnutSkin){
      for(const [z,tint] of [[14.19,0x45463c],[15.74,0x595746],[17.19,0x414439]]){
        const r=(z-14)*.32
        const y=4.7-r*1.04
        body([[z-.81,0,y+.27,2.54,3.32+r-.13,.74],[z-.67,0,y+.21,2.58,3.43+r-.11,.74],
          [z+.52,0,y-.18,2.55,3.51+r+.14,.74],[z+.71,0,y-.21,2.52,3.47+r+.19,.74]],tint,'fabric')
      }
      part.line('fabric',0x746953,[[-.86,8.12,14.2],[0,8.29,15.47],[.86,8.11,17.66]],.071)
      for(let k=0;k<8;k++){
        const t=k/7
        part.box('fabric',k%3?0x907c56:0x665b44,[-.77+1.54*t,8.166+.06*Math.sin(t*PI),14.32+2.8*t],
          [.19,.06,.083],0,[-.04,.89,.18])
      }
    }
  }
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

function silhouette(id,p,detail){
  const broad=id==='scatter',dark=id==='carbine',weather=id==='ak'
  const {paint,edge,warm,halfWidth:w,markerHeight:height,flareZ:front}=looks[id]
  const box=(color,at,size,r=.33,turn,material='frame')=>p.box(
    detail?material:'frame',color,at,size,detail?r:0,turn,detail?.15:0)
  const ring=(color,at,r,d,material='frame')=>p.disc(detail?material:'frame',color,at,r,d,undefined,detail?24:8)
  const coat=(at,size,r,turn)=>box(warm,at,size,r,turn,dark?'rubber':'timber')
  const y=6.89
  sweep(p,id,detail)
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
    if(!detail)box(iron,[0,-2.72,-11.47],[4.86,8.94,8.76],.37)
    coat([0,4.17,-29.76],[5.18,5.64,16.62],1.87)
    box(iron,[0,8.43,-37.3],[1.18,.57,42.37],.16)
    box(black,[0,6.54,4.18],[4.97,5.22,1.56],.63)
  }else{
    box(iron,[0,4.21,-17.46],[4.46,4.06,10.17],.48)
    box(coal,[0,6.54,4.23],[4.41,4.43,1.67],.58)
    if(weather){
      ring(iron,[0,7.71,-7.11],2.06,23.56)
      if(detail){
        p.add(loft([[-36,0,5.32,.08,.07],[-35.69,0,5.22,2.16,2.12,.83],
          [-34.46,0,5.12,2.41,2.26,.72],[-31.34,0,5.12,2.49,2.33,.76],
          [-28.78,0,5.12,2.54,2.38,.8],[-25.15,0,5.08,2.55,2.44,.76],
          [-23.52,0,5.04,2.57,2.46,.66],[-22.75,0,5.03,2.68,2.54,.58],
          [-21.69,0,5.04,2.67,2.55,.61],[-21.31,0,5.04,2.56,2.45,.75],
          [-21.24,0,5.03,.02,.02]]),'timber',warm)
        p.add(loft([[-35.38,0,8.17,.18,.16],[-35.14,0,8.17,1.79,1.21,.76],
          [-33.23,0,8.17,1.89,1.37,.79],[-27.18,0,8.17,1.96,1.38,.73],
          [-25.58,0,8.17,2.03,1.47,.76],[-25.06,0,8.17,1.93,1.4,.82],
          [-24.91,0,8.17,.13,.15]]),'timber',0xab6644)
        for(const z of [-35.37,-24.83]){
          box(iron,[0,8.09,z],[4.21,3.18,.67],.31)
          box(black,[0,8.09,z+.11],[4.28,3.22,.21],.074)
        }
      }else{
        coat([0,5.12,-28.42],[4.98,4.67,14.3],1.44)
        coat([0,8.18,-30.27],[3.79,2.71,10.33],1.14)
      }
      box(iron,[0,7.38,-36.45],[4.28,5.61,1.43],.41)
      box(black,[0,3.37,-17.02],[3.82,4.82,6.07],.35,[.23,0,0])
      if(!detail)curvedPanel(p,false)
    }else{
      box(black,[0,6.89,-29.89],[4.86,5.53,23.76],.92)
      box(warm,[0,7.33,-29.89],[5.15,4.87,22.28],.74)
      box(coal,[0,9.61,-17.23],[3.97,1.55,43.31],.18)
      if(!detail)box(iron,[0,-3.32,-15.64],[3.84,15.47,6.38],.48,[.19,0,0])
      if(!detail)box(black,[0,-10.79,-17.07],[4.14,1.12,6.71],.29,[.19,0,0])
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
      box(sienna,[side*1.43,-.16,.12],[.88,7.64,5.47],.32,[-.18,0,0],'timber')
    }else{
      for(let i=0;i<10;i++){
        box(black,[side*2.5,7.97,-38.31+i*1.86],[.39,.93,1.46],.18)
        box(iron,[side*2.51,5.8,-38.23+i*1.84],[.43,1.19,1.26],.17)
      }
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

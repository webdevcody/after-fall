// Original, fictional civil-defence props. The pickup and first-person
// versions share the same outer silhouettes, palette and reflective insets.
import * as T from 'three'
import {Part,seededRandom,stainFilm,stencil} from './firstperson-models.js'

const {PI}=Math
const coal=0x171d21,black=0x111719,slate=0x495056,copper=0xa5693d,brass=0xdbab62
const blue=0x22545d,ice=0xa0f1e0,ochre=0xd18926,bare=0xaab5af

function grip(p,heavy,detail){
  const length=heavy?63:20
  const center=heavy?14.15:-.63
  p.box('frame',heavy?0x76452b:coal,[0,center,0],[3.44,length,4.06],detail?.9:0)
  for(const [y,w] of heavy?[[-14,7],[.2,12.2],[19,17],[34,5]]:[[-.3,16.8]]){
    p.box('frame',coal,[0,y,0],[3.79,w,4.43],detail?.67:0)
    if(detail)for(let i=0;i<w-1;i++){
      p.box('rubber',i%5?0x353932:0x635b48,[0,y-w/2+i+1,0],[3.99,.82,4.63],.28,[.048,0,-.087])
      p.box('fabric',0x877057,[.93,y-w/2+i+.84,2.31],[.38,.18,.08],.036,[0,0,-.52])
    }
  }
  const y=heavy?-17.7:-9.88
  p.box('frame',heavy?ochre:copper,[0,y,0],[4.41,2.17,5.21],detail?.53:0)
  p.box('glow',heavy?0xffb537:ice,[0,y+.72,0],[4.46,.34,5.25])
  if(detail){
    for(let i=0;i<4;i++)p.box('steel',bare,[0,y-.58+i*.23,2.62],[2.61,.071,.064])
    p.add(new T.TorusGeometry(1.41,.25,5,20),'frame',0x655947,[0,y-1.43,0])
  }
}

function sword(p,detail){
  grip(p,false,detail)
  const film=[]
  // A shallow curve, broad planes, broken silver edges and a dark ridge.
  const rows=[
    [8.4,0,3.28,.56],[13.6,0,3.28,.56],[15.4,.24,2.99,.54],[32,.21,2.9,.48],
    [52,-.08,2.77,.424],[67,-.53,2.58,.34],[72,-1.04,2.19,.31],
    [77,-1.85,1.47,.19],[80,-3.38,.019,.012]
  ]
  const profile=[[-1,.018],[-.91,.42],[-.57,.89],[-.39,.61],[-.18,.61],
    [.02,.99],[.73,.89],[.97,.48],[1,.018]]
  for(let col=0;col<profile.length-1;col++){
    const points=[],uv=[]
    for(const side of [1,-1]){
      function add(i,j){
        const [h,center,w,depth]=rows[i], [offset,thickness]=profile[j]
        const v=[center+w*offset,h,depth*thickness*side]
        points.push(...v)
        if(side===1)film.push(...v)
        uv.push(offset*1.2,h*.074)
      }
      for(let i=0;i<rows.length-1;i++){
        const a=side>0?col:col+1,b=side>0?col+1:col
        add(i,a);add(i,b);add(i+1,a)
        add(i+1,a);add(i,b);add(i+1,b)
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(points,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.computeVertexNormals()
    const tints=[0xe9efe9,0xbfc7bf,0x878f8f,0x354149,0x718283,0x9da8a8,0x717a7a,0xe9f4f4]
    p.add(g,detail&&col<3?'steel':'frame',tints[col])
  }
  if(!detail){
    for(const [x,y,h,turn] of [[-.84,25.6,22.6,.01],[-1.09,48,18.6,.027],[-1.61,61,5.3,.04]]){
      p.box('glow',0xffe6af,[x,y,.56-.0021*(y-9)],[.51,h,.089],0,[0,0,turn])
    }
  }
  p.box('frame',blue,[0,9.22,0],[6.83,4.58,1.86],detail?.33:0)
  p.box('frame',copper,[0,8.01,0],[17.5,2.19,3.66],detail?.41:0,[0,0,-.062])
  for(const side of [-1,1]){
    p.box('frame',blue,[side*6.24,8.17-side*.29,0],[6.68,1.47,3.89],detail?.42:0,[0,0,.21*side])
    p.box('glow',ice,[side*6.8,8.18-side*.29,1.944],[2.9,.26,.07],0,[0,0,side*.21])
    if(!detail)continue
    p.box('steel',brass,[side*8.86,8.77-side*.29,0],[1.24,1.75,4.08],.31,[0,0,side*.21])
    p.disc('steel',bare,[side*4.46,7.9-side*.25,1.98],.36,.18,undefined,7)
  }
  if(detail){
    p.disc('frame',brass,[0,8.56,1.95],1.65,.33,undefined,8)
    p.disc('frame',coal,[0,8.56,2.17],1.21,.18,undefined,8)
    p.box('glow',ice,[0,8.56,2.3],[1.07,1.07,.09],0,[0,0,PI/4])
    const random=seededRandom(928)
    for(let i=0;i<64;i++){
      const h=13+random()*44
      const x=.24+random()*1.69
      p.box('steel',i%3?0xaab2aa:0x555e58,[x,h,.526-.00298*(h-13)],
        [.015+random()*.02,.22+random()*.94,.047],0,[0,0,random()*.84+.39])
    }
    p.line('steel',brass,[[-1.16,13,.46],[-.65,16,.36],[-.73,31,.3],[-1.04,49,.27]],.051)
    for(let i=0;i<6;i++)p.box('frame',i===0?brass:blue,[1.55,15.89+i*.89,.515],
      [1.67,.33,.097],0,[0,0,-.21])
  }
  return film
}

function sledge(p,detail){
  grip(p,true,detail)
  const y=46.7
  const box=(t,at,size,r=.47,angles)=>p.box('frame',t,at,size,detail?r:0,angles,detail?.31:0)
  box(coal,[0,y,0],[21.44,10.3,9.96],1.57)
  box(ochre,[0,y,0],[16.6,11.6,10.12],1.23)
  box(black,[0,y-.18,0],[8.84,12.23,10.42],.73)
  box(ochre,[0,y+.14,0],[7.63,12.61,10.62],.61)
  box(black,[0,38.16,0],[5.14,5.62,5.72],.76)
  p.box('glow',0xffae38,[0,36.44,0],[5.22,.44,5.79])
  for(const side of [-1,1]){
    box(slate,[side*10.91,y,0],[4.53,10.84,10.54],1.62)
    box(bare,[side*13,y,0],[1.43,10.66,10.36],.64)
    box(0x353736,[side*7.23,y,0],[1.27,11.89,10.42],.12)
    if(!detail)continue
    for(let j=-2;j<=2;j++){
      box(black,[side*5.44,y+j*1.9,5.07],[2.16,.83,.21],.06,[0,0,-.56*side])
      box(0x666d66,[side*13.76,y+j*1.78,0],[.11,.32,8.88],.063)
    }
    for(const edge of [-1,1]){
      p.disc('steel',bare,[side*2.44,y+edge*4.25,5.34],.41,.23,undefined,8)
      p.disc('rubber',coal,[side*2.44,y+edge*4.25,5.47],.19,.076,undefined,6)
      box(coal,[side*8.93,y+edge*4.07,4.95],[1.89,1.35,.56],.3)
    }
    p.line('steel',bare,[[side*8.6,y-2.81,5.02],[side*9.26,y-1.2,5.39],
      [side*9.86,y+1,5.39],[side*9.17,y+3.24,5.33]],.092)
  }
  if(detail){
    box(black,[0,y,5.36],[6.87,5.13,.5],.21)
    box(slate,[0,y,5.61],[5.84,4.24,.16],.07)
    for(let i=-1;i<=1;i++)p.box('glow',0xffad46,[i*1.17,y-1.13,5.73],[.74,.23,.08])
    const random=seededRandom(807)
    for(let i=0;i<46;i++){
      const x=(random()-.5)*6
      const z=5.332
      p.box('steel',i%3?0x585a50:bare,[x,y+(i%2?-1:1)*(3+random()*2.9),z],
        [random()*.18+.05,random()*.51+.033,.06],0,[0,0,random()*2])
    }
    for(let i=0;i<8;i++){
      p.box('fabric',i===3?0xd6b05c:0x75654b,[0,27.88+i*.84,0],[3.93,.95,4.46],
        .34,[0,0,i%3?.083:-.19])
    }
  }
  if(!detail){
    for(const x of [-7.35,7.35])p.box('glow',0xffb231,[x,y,5.24],[1.11,9.19,.13])
    p.box('glow',0xffc238,[0,y,5.39],[4.41,1.49,.16])
  }
  const a=41.68,b=51.74,z=5.38
  return [-12,a,z,12,a,z,-12,b,z,-12,b,z,12,a,z,12,b,z]
}

export function heavyModel(kind,materials){
  const p=new Part(materials)
  const long=kind==='sword'
  const film=long?sword(p,true):sledge(p,true)
  const model=p.build()
  model.name='First-person '+kind
  const smear=long?stainFilm(film,-3.5,6.8,8.4,71.6):stainFilm(film,-12,24,41.68,10.06)
  model.add(smear)
  if(long)stencil(model,'W-19',4.68,[0,10.72,.97],[0,0,0],'#fbdf94')
  else stencil(model,'HC // 4',5.38,[0,47.01,5.71],[0,0,0],'#ffe190')
  return {model,smear}
}

export function meleePickup(kind,p){
  if(kind==='sword')sword(p,false)
  else sledge(p,false)
}

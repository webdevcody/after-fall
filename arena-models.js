import * as T from 'three'
import {Part,loft,stencil} from './firstperson-models.js'

const {PI,sin,cos}=Math
const carbon=0x1b2021, black=0x101416, slate=0x454846, nickel=0x959589, bronze=0xb46b35
const finish={
  scatter:{paint:0xb74724,edge:0xffb342,light:0xff8a32,hot:0xffedab,main:0x514e44},
  carbine:{paint:0xa6ada0,edge:0x2c898c,light:0x42ebec,hot:0x9dffff,main:0x384451}
}

// Shared outer hulls keep each pickup recognizable from across the street.
// Local origin is the gloved palm, with the display facing local +Z.
function shell(kind,part,detailed) {
  const wide=kind==='scatter'
  const {paint,edge,light,main}=finish[kind]
  const box=(color,p,size,r=.32,rot)=>part.box('frame',color,p,size,detailed?r:0,rot,detailed?.32:0)
  const y=6.89
  box(carbon,[0,-.68,0],[3.42,12.7,5.57],.5,[-.12,0,0])
  box(black,[0,-6.39,.52],[4.21,1.61,6.09])
  box(main,[0,2.94,-8],[5.21,3.11,26.65],.59)
  box(carbon,[0,y,wide?-10:-13],[wide?7:5.68,5.54,wide?34:40],.98)
  box(main,[0,y,-6],[wide?7.91:6.17,6.16,24.09],.77)
  box(carbon,[0,y,6.66],[wide?7.12:5.41,5.76,2],.58)
  box(main,[0,.44,-19],[3.31,6.22,5.53],.45,[.24,0,0])
  if(wide){
    box(black,[0,y,-23.96],[7.25,6.6,11.91],.86)
    for(const side of [-1,1]) {
      const x=side*2.34
      part.disc('frame',carbon,[x,y,-31],2.96,21,undefined,10)
      part.disc('frame',paint,[x,y,-30],3.13,12,undefined,10)
      part.disc('glow',light,[x,y,-37.55],2.93,1.39,undefined,10)
      part.disc('frame',main,[x,y,-40.11],3.12,3.82,undefined,10)
      box(paint,[side*3.98,y,-8.19],[1.22,5.5,12.92],.54)
      box(edge,[side*4.01,y,-.33],[.78,4.32,1.84],.24,[-.24,0,0])
      box(slate,[side*2.86,10.39,2.12],[1.26,3.91,4.17],.38,[0,0,-.21*side])
    }
    box(paint,[0,1.7,-18.3],[5.42,1.37,10.18],.46)
    box(carbon,[0,9.73,-11.43],[5.86,1.69,16.29],.45)
    box(edge,[0,9.86,-3.52],[5.1,1.58,1.63],.25)
  }else{
    box(slate,[0,y,-32.22],[4.39,4.22,31.51],.58)
    box(carbon,[0,y,-47],[3.86,5.41,8.63],.37)
    box(main,[0,9.72,-6],[4.26,2,16.1],.46)
    box(paint,[0,10.25,-21.84],[4.14,1.16,13.08],.33)
    for(const side of [-1,1]){
      box(paint,[side*2.94,y,-7.32],[1.44,5.77,16.1],.37)
      box(black,[side*2.48,y,-32.31],[1.16,4.81,20.41],.45)
      box(edge,[side*2.48,y,-38.1],[1.34,5,6.46],.31)
      box(light,[side*2.68,9.37,-31.74],[.61,.42,15.24],.15)
      part.box('glow',light,[side*3.13,y,-30.58],[.32,.64,13.79])
      box(carbon,[side*2.09,10.76,2.18],[.77,2.14,3.51],.29,[0,0,-side*.4])
    }
    part.add(new T.TorusGeometry(2.97,.51,6,detailed?28:12),'frame',main,[0,13.31,2.47])
    box(edge,[0,3.14,-6.26],[5.46,1.55,6.43],.46)
  }
}

// A map copy costs two draws. No per-pixel texture generation, text,
// player animation rig or additional scene lights on these smaller copies.
export function createPickupModel(kind) {
  if(!finish[kind])throw new RangeError('Unknown pickup '+kind)
  const armor=new T.MeshStandardMaterial({vertexColors:true,roughness:.5,metalness:.22})
  const glow=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})
  const part=new Part({frame:armor,glow})
  shell(kind,part,false)
  const wide=kind==='scatter'
  const {paint,light,edge}=finish[kind]
  for(const side of [-1,1]){
    const x=side*(wide?4.64:3.69)
    part.box('glow',light,[x,7,-7.1],[.15,.68,7.26])
    part.box('frame',carbon,[x,5,-7.1],[.16,1.05,8.71])
    for(let i=0;i<3;i++)part.box('frame',edge,[x,8.5,-5.4+i*.97],[.26,1.57,.68],0,[-.35,0,0])
  }
  part.box('frame',paint,[0,-5.41,.48],[4.23,.94,5.78])
  part.box('glow',light,[0,6.91,7.68],[3.16,.51,.14])
  const model=part.build()
  const center=new T.Box3().setFromObject(model).getCenter(new T.Vector3())
  for(const mesh of model.children){
    mesh.geometry.translate(-center.x,-center.y,-center.z)
    mesh.geometry.scale(.01,.01,.01)
    mesh.castShadow=mesh.receiveShadow=true
  }
  model.name='Pickup '+kind
  return model
}

// A tiny weathered electroluminescent panel. Update its texture only on
// changes, including the sweep of the charge indicator during recovery.
function counter(model,wide) {
  const panel=document.createElement('canvas')
  panel.width=256
  panel.height=wide?256:144
  const c=panel.getContext('2d')
  const map=new T.CanvasTexture(panel)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  const size=wide?4.08:3.97
  const screen=new T.Mesh(wide?new T.CircleGeometry(size/2,40):new T.PlaneGeometry(size,2.24),
    new T.MeshBasicMaterial({map,toneMapped:false}))
  screen.name='Charge display'
  screen.position.set(0,6.89,wide?8.33:8.07)
  model.add(screen)
  let previous=-1
  function display(value){
    if(previous===value)return
    previous=value
    const empty=value<=0
    const tint=empty?'#ff5041':wide?'#ffba6a':'#85e8df'
    const cy=panel.height/2
    c.save()
    c.translate(128,cy)
    c.fillStyle=empty?'#301614':wide?'#281e17':'#0a1b1c'
    c.fillRect(-128,-cy,256,cy*2)
    if(wide){
      for(let j=0;j<6;j++){
        c.save()
        c.rotate((j-2.5)*.82)
        for(let k=-3;k<=3;k++) {
          c.fillStyle=empty||j<value?tint:'#544335'
          c.save()
          c.rotate(k*.092)
          c.fillRect(-3,-117,6,23)
          c.restore()
        }
        c.restore()
      }
    }else{
      for(let i=0;i<24;i++){
        c.fillStyle=i<value?tint:'#214244'
        c.fillRect(-115+i*9.63,43,7,17)
      }
      c.fillStyle='#428785'
      for(const x of [-115,96])for(const y of [-53,22])c.fillRect(x,y,19,5)
    }
    c.fillStyle=tint
    c.font='bold '+(wide?128:99)+'px monospace'
    c.textAlign='center'
    c.fillText(String(value).padStart(wide?1:2,'0'),0,wide?39:23)
    c.fillStyle='#090e1555'
    for(let i=0;i<cy*2;i+=5)c.fillRect(-128,i-cy,256,1)
    c.restore()
    map.needsUpdate=true
  }
  return {screen,display}
}

function scatterDetail(part,power) {
  const {paint,edge,light,hot}=finish.scatter
  const y=6.89
  const trim=(p,s,r=.14,rot)=>part.box('frame',slate,p,s,r,rot,.26)
  // Fluted ceramic fronts and concentric copper seams catch the amber light.
  for(const side of [-1,1]){
    const x=side*2.34
    for(const z of [-23.65,-24.53,-35.47,-38.57,-41.54]){
      part.disc('steel',z===-24.53?bronze:slate,[x,y,z],3.26,.48,undefined,14)
    }
    for(let j=0;j<6;j++){
      const a=(j-2.5)*.52
      const p=[x+sin(a)*3.13,y+cos(a)*3.13,-28.96]
      part.box('rubber',carbon,p,[.6,.28,7.36],.12,[0,0,-a])
      part.box('frame',edge,[p[0],p[1],-33.83],[.64,.36,.46],.14,[0,0,-a])
    }
    // Paired cast housings open around a luminous seam during the charge beat.
    const sx=side*3.74
    power.box('frame',paint,[sx,y,-19.53],[2.74,6.63,7.09],.7,undefined,.39)
    power.box('rubber',carbon,[side*5.12,y,-19.76],[.38,4.82,5.31],.17)
    for(let j=0;j<5;j++){
      power.box('frame',slate,[side*4.12,9.19,-21.64+j*1.01],[2.49,2.47,.54],.18,[0,0,side*.53],.18)
      power.box('glow',light,[side*3.69,10.39,-21.23+j*1.01],[1.47,.39,.28],.12,[0,0,side*.53])
    }
    part.line('rubber',carbon,[[side*4.72,5,-22],[side*5.01,3.95,-17.27],
      [side*4.39,3.39,-12],[side*4.12,4.46,-8.36]],.46)
    part.line('steel',bronze,[[side*4.74,5,-22],[side*5.04,3.73,-17.31],
      [side*4.43,3.21,-12],[side*4.15,4.42,-8.36]],.29)
    // Split, raised protective ears leave the center of the viewport clear.
    trim([side*3.11,11.93,3.07],[1.56,1.35,2.64],.34,[0,0,-side*.19])
    part.box('rubber',black,[side*3.14,12.11,4.41],[1.15,.76,.14],.07)
    part.box('glow',hot,[side*3.14,12.24,4.52],[.64,.3,.135],.06)
    part.box('frame',paint,[side*3.29,6.8,6.88],[1.13,4.1,1.79],.42,undefined,.42)
    for(const z of [-13.47,-2.89]){
      part.disc('rubber',carbon,[side*4.62,5.71,z],.41,.12,[0,0,PI/2])
      part.disc('steel',nickel,[side*4.68,5.71,z],.21,.1,[0,0,PI/2],6)
    }
  }
  trim([0,10.64,-10.69],[3.68,.63,11.77],.25)
  for(let i=0;i<6;i++){
    part.box('rubber',black,[0,10.95,-13.1+1.32*i],[2.51,.15,.84],.067)
    part.box('frame',bronze,[0,11.07,-13.1+1.32*i],[2.23,.22,.36],.069)
  }
  // Recessed round counter with a serrated bronze bezel.
  part.disc('rubber',black,[0,y,7.65],2.84,.64,undefined,40)
  part.disc('steel',bronze,[0,y,8.05],2.47,.36,undefined,40)
  part.disc('frame',carbon,[0,y,8.21],2.22,.22,undefined,40)
  for(let j=0;j<24;j++){
    const a=PI*j/12
    part.box('frame',j%3?slate:edge,[2.59*sin(a),y+2.59*cos(a),8],[.31,.42,.41],0,[0,0,-a])
  }
}

function carbineDetail(part,power) {
  const {paint,edge,light,hot,main}=finish.carbine
  const y=6.89
  part.add(loft([[-51.62,0,y,.1,.1],[-51.55,0,y,2.08,2.85,.53],
    [-49.7,0,y,2.21,3,.47],[-47,0,y,2.21,3,.47],[-46.68,0,y,1.99,2.86,.58]]),
    'frame',carbon)
  for(const side of [-1,1]){
    const x=side*2.34
    part.box('steel',nickel,[x,y,-46.14],[.4,4.67,1.14],.16)
    part.box('glow',light,[x,y,-44.72],[.34,3.89,.51],.1)
    part.box('frame',paint,[x,9.42,-37.9],[1.43,.78,6.67],.26,undefined,.24)
    // Slender split fins with alternating enamel and bright inlays.
    for(let i=0;i<6;i++){
      part.box('frame',main,[x,9.24,-33.57+1.4*i],[1.77,1.49,.73],.21,[.33,0,0],.18)
    }
    for(let i=0;i<4;i++){
      part.box('frame',edge,[side*3.64,6.28,-3.33+.97*i],[.17,3.78,.44],.06,[-.32,0,0])
    }
    part.box('frame',main,[side*2.82,7.01,3.46],[1.11,5.02,4.78],.49,undefined,.31)
    part.box('frame',paint,[side*2.79,7.15,5.33],[1.12,4.46,1.58],.37,undefined,.32)
    part.box('glow',light,[side*2.86,7.64,6.15],[.27,1.62,.12])
    // A floating blue induction tile rides the side of the shell.
    power.box('frame',main,[side*2.78,6.38,-19.54],[1.95,5.28,8.64],.59,undefined,.36)
    power.box('frame',paint,[side*2.46,8.61,-19.54],[2.69,2.1,8.71],.42,undefined,.31)
    power.box('glow',light,[side*3.75,6.84,-19.18],[.29,.78,7.1],.11)
    for(let j=0;j<5;j++)power.box('steel',slate,[side*3.73,7.83,-21.83+j*1.36],[.42,3.46,.43],.16,[-.27,0,0])
  }
  part.box('frame',carbon,[0,10.57,-5.16],[3.6,.58,9.7],.28,undefined,.23)
  part.box('glow',light,[0,10.88,-4],[.38,.12,6.91])
  // A fine broken halo provides a clear view through the model at full zoom.
  for(let i=0;i<4;i++){
    const a=i*PI*.5
    part.add(new T.TorusGeometry(2.83,.078,6,16,1.22),'glow',light,[0,13.31,2.96],[0,0,a+.17])
    part.box('glow',hot,[2.39*sin(a),13.31+2.39*cos(a),2.95],[.09,.44,.09],0,[0,0,-a])
    part.box('frame',paint,[3.06*sin(a),13.31+3.06*cos(a),2.46],[1.21,1.19,1.23],.27,[0,0,-a],.25)
  }
  part.box('frame',slate,[0,y,7.53],[4.89,3.17,.64],.31,undefined,.21)
  part.box('rubber',black,[0,y,7.81],[4.31,2.61,.49],.22)
  for(const s of [-1,1]){
    part.box('frame',paint,[0,y+2.01*s,7.72],[4.52,.84,.67],.21,undefined,.19)
    for(let i=0;i<5;i++)part.box('rubber',black,[i*.71-1.42,y+2*s,8.06],[.41,.53,.11],.043)
  }
}

export function arenaModel(kind,m) {
  const wide=kind==='scatter'
  const part=new Part(m), cell=new Part(m)
  shell(kind,part,true)
  if(wide)scatterDetail(part,cell)
  else carbineDetail(part,cell)
  const {paint,edge}=finish[kind]
  for(const side of [-1,1]){
    const x=(wide?4.62:3.69)*side
    part.box('rubber',carbon,[x,6.78,-8.37],[.27,2.43,8.52],.124)
    part.box('frame',slate,[x*1.025,6.78,-8.37],[.22,1.93,8.04],.094,undefined,.16)
    for(let i=0;i<5;i++){
      part.box('frame',i===4?edge:carbon,[x,8.84,-11.42+.87*i],[.22,.74,.42],0,[-.35,0,0])
    }
    part.line('frame',carbon,[[side*1.23,2.21,-3.15],[side*1.34,-.42,-6.63],
      [side*1.83,.43,-10.31],[side*1.72,2.19,-12.73]],.53)
    for(let i=0;i<3;i++){
      part.box('rubber',carbon,[side*2.09,1.84,-6.69+1.14*i],[.56,1.79,.57],.23,[-.28,0,0])
    }
    for(const sy of [-1,1]){
      part.disc('rubber',black,[side*(wide?3.05:2.29),6.88+sy*2,7.69],.34,.16)
      part.disc('steel',nickel,[side*(wide?3.05:2.29),6.88+sy*2,7.81],.18,.12,undefined,6)
    }
  }
  part.box('frame',paint,[0,-5.4,.47],[4.09,.69,5.47],.2)
  const model=part.build()
  const power=cell.build()
  model.add(power)
  model.name='First-person '+kind
  const inset=wide?4.86:3.9
  stencil(model,wide?'HF // 06':'HF // 24',7.13,[-inset,6.88,-8.38],[0,-PI/2,0],wide?'#f5ca77':'#afdad6')
  return {
    model,power,...counter(model,wide),
    // All three painted centerlines share a local height of 6.89.
    markerHeight:wide?12.24:13.31,
    flareZ:wide?-42.75:-52.15
  }
}

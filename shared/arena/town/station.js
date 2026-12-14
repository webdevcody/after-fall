import * as T from 'three'
import {halfTurn,rightAngle,steel,coal,cream,vermilion,ochre,teal} from './kit.js'

export function lettering(g,text,y,size,ink,width=450,x=256){
  g.fillStyle=ink
  g.font='900 '+size+'px "Arial Black", Arial, sans-serif'
  g.textAlign='center'
  g.fillText(text,x,y,width)
}

function artwork({sign}){
  sign('gas',g=>{
    g.fillStyle='#b02b14';g.fillRect(0,0,512,256)
    g.fillStyle='#ffe499';g.fillRect(0,12,512,5);g.fillRect(0,239,512,5)
    g.fillStyle='#fca328'
    g.beginPath()
    g.moveTo(28,135);g.lineTo(94,35);g.lineTo(158,135)
    g.lineTo(131,135);g.lineTo(152,170);g.lineTo(36,170);g.lineTo(57,135);g.fill()
    g.fillStyle='#ffeac2';g.fillRect(88,151,12,39)
    lettering(g,'HOLLOW',113,97,'#ffeac2',305,325)
    lettering(g,'G A S',209,110,'#ffeac2',305,325)
  })
  sign('price',g=>{
    g.fillStyle='#282d29';g.fillRect(0,0,512,256)
    for(const [i,grade,cost] of [[0,'REGULAR','187'],[1,'PREMIUM','199'],[2,'DIESEL','176']]){
      g.fillStyle=i===2?'#3a6c4d':'#bd4d27';g.fillRect(0,i*85,234,82)
      lettering(g,grade,i*85+58,42,'#fcf3d6',206,116)
      lettering(g,cost,i*85+70,75,'#f7eabe',202,349)
      lettering(g,'⁹⁄₁₀',i*85+43,29,'#f7eabe',58,471)
      g.fillStyle='#a79875';g.fillRect(0,i*85+82,512,3)
    }
  })
  sign('market',g=>{
    g.fillStyle='#263835';g.fillRect(0,0,512,256)
    lettering(g,'F O O D   &   I C E',192,175,'#ede0b0',471)
  })
  sign('meter',g=>{
    g.fillStyle='#2a2925';g.fillRect(0,0,512,256)
    for(const [i,desc,digits] of [[0,'SALE','$ 24.58'],[1,'GALLONS',' 13.14']]){
      g.fillStyle='#c9c49e';g.fillRect(212,18+i*99,278,84)
      lettering(g,desc,76+i*99,39,'#ded6bb',160,113)
      lettering(g,digits,84+i*99,66,'#232627',236,347)
    }
    lettering(g,'HOLLOW   •   CERTIFIED  PUMP',242,25,'#d9b873')
  })
  sign('ice',g=>{
    g.fillStyle='#e0d9bc';g.fillRect(0,0,512,256)
    lettering(g,'I C E',202,198,'#274451')
  })
  sign('market-back',g=>{
    g.fillStyle='#243836';g.fillRect(0,0,512,256)
    lettering(g,'M A R K E T',165,133,'#f1cf90')
    g.fillStyle='#c64d30';g.fillRect(0,202,512,20)
  })
}

function pylon({mat:m,group,box,rod,label,obstacle,light,shadow}){
  group(-4.9,0,16.08,.31,()=>{
    box(m.concrete,0xffffff,0,.19,0,1.12,.38,.74)
    shadow(0,0,2.5,1.55)
    rod(m.paint,teal,[0,.28,0],[0,5.25,0],.218,.146,18)
    for(const h of [.44,1,2.93])rod(m.metal,steel,[0,h,0],[0,h+.06,0],.236)
    box(m.paint,0x641a13,0,4.98,0,2.94,1.62,.38)
    box(m.metal,steel,0,3.55,0,2.16,1.25,.22)
    for(const yaw of [0,halfTurn])group(0,0,0,yaw,()=>{
      label('gas',0,4.98,.195,2.85,1.53,true)
      label('price',0,3.55,.114,2.06,1.15,true)
      for(let i=-5;i<=5;i++){
        rod(m.glow,new T.Color(.88,.26,.096),[i*.248,5.75,.19],[i*.248,5.75,.22],.029)
      }
    })
    light(0,5.03,.51,0xff4632,2.22,4.7,2.92,'fault')
    obstacle(0,0,.47)
  },0,-.042)
}

function pump(kit,x,index){
  const {mat:m,group,box,light,shadow,wall,label,rod,cable,obstacle}=kit
  group(x,0,4.45,0,()=>{
    box(m.concrete,0xd5cdb5,0,.086,0,1.26,.173,2.47)
    box(m.paint,ochre,0,.094,0,1.29,.075,2.49)
    shadow(0,0,2.28,4.19)
    wall(0,0,1.25,2.46,.17)
    obstacle(0,-.72,.242,4.26)
    wall(0,.255,.81,.663,1.957)
    box(m.paint,vermilion,0,2.15,-.72,.387,4.27,.381)
    box(m.paint,cream,0,2.82,-.72,.412,2.96,.411)
    for(const h of [.33,1.22,3.95])box(m.metal,steel,0,h,-.72,.453,.067,.45)
    for(const z of [-1.62,1.63]){
      rod(m.paint,ochre,[0,0,z],[0,.89,z],.081)
      rod(m.paint,coal,[0,.62,z],[0,.76,z],.083)
      shadow(0,z,.53,.53)
      obstacle(0,z,.095,.89)
    }
    box(m.metal,0x383739,0,.23,.27,.76,.121,.64)
    box(m.paint,vermilion,0,.692,.27,.72,.844,.58)
    box(m.paint,cream,0,1.49,.27,.827,.78,.638)
    box(m.paint,vermilion,0,1.918,.27,.89,.104,.67)
    for(const yaw of [0,halfTurn])group(0,0,.27,yaw,()=>{
      label('meter',0,1.534,.322,.716,.438,index===0)
      box(m.metal,steel,0,1.271,.337,.689,.067,.051)
      label('gas',0,.749,.292,.61,.34)
      for(let i=-1;i<=1;i++)box(m.paint,[teal,ochre,vermilion][i+1],i*.177,1.195,.324,.152,.065,.022)
    })
    const dir=index===0?-1:1
    group(0,0,.27,dir*rightAngle,()=>{
      box(m.metal,coal,0,1.32,.433,.222,.34,.053)
      cable(m.flat,0x151516,[[.18,1.77,.406],[.21,1.48,.659],[.18,.386,.788],
        [-.176,.317,.688],[-.164,.86,.593],[0,1.174,.534]],.027,8)
      rod(m.metal,steel,[0,1.4,.51],[0,1.62,.365],.033)
      box(m.paint,coal,0,1.31,.516,.084,.299,.11,0,-.18)
    })
    const on=index===0
    for(const dz of [-1.53,.79]){
      box(m.metal,coal,0,4.13,dz,1.59,.124,.39)
      for(const offset of [-.083,.083]){
        box(m.glow,on?new T.Color(3.74,4.67,5.26):new T.Color(.058,.073,.095),0,4.05,dz+offset,1.36,.042,.071)
      }
    }
    if(on)light(.05,3.94,.79,0xd5e8ff,54,9.1,3.15,'steady',.74)
  })
}

function shop(kit){
  const {mat:m,group,box,label,light,wall,shadow,volume,rand}=kit
  // The front and loading doors line up. Both side aisles also open
  // onto the street, so a crowd can't pin the player inside the store.
  box(m.floor,0xfff6ee,0,.035,-2.4,10,.07,5.2)
  box(m.concrete,0xc7bdab,0,3.125,-4.76,10,1.35,.24)
  group(0,0,-4.9,halfTurn,()=>{
    label('market-back',0,3.143,.02,2.57,.772)
    box(m.paint,teal,0,2.53,.32,2.33,.148,.85)
    box(m.glow,new T.Color(.58,1.15,1.41),0,2.442,.476,1.79,.041,.105)
    light(0,2.329,.51,0xbacbfd,4.36,4.186,1.35)
  })
  for(const d of [-1,1]){
    box(m.concrete,0xc7bdab,3*d,1.22,-4.76,4,2.46,.24)
    wall(3*d,-4.76,4,.24,3.8)
    box(m.paint,teal,d*.982,1.235,-4.76,.099,2.47,.304)
    box(m.brick,0xbba586,4.95*d,3.14,-2.35,.219,1.32,4.94)
    for(const [z,length] of [[-1.016,2.268],[-4.219,1.222]]){
      box(m.brick,0xbba586,4.95*d,1.24,z,.219,2.48,length)
      wall(4.95*d,z,.219,length,3.8)
    }
    for(const z of [-2.15,-3.61])box(m.paint,teal,4.95*d,1.26,z,.277,2.52,.108)
    box(m.glow,new T.Color(.072,.086,.127),d*4.95,2.46,-2.87,.263,.048,1.433)
    box(m.brick,0xcbb693,d*2.96,.438,0,4.06,.877,.2)
    wall(d*2.96,0,4.06,.199,.88)
    // Broken shopfront. Boards, a few glass panels and bars on the sill.
    for(let j=0;j<=4;j++)box(m.paint,teal,d*(.98+j*.973),1.75,0,.08,1.86,.22)
    box(m.metal,steel,d*2.96,.89,0,4.05,.1,.28)
    box(m.paint,teal,d*2.96,2.49,0,4.06,.06,.23)
    for(let j=0;j<3;j++)box(m.wood,0xe3c394,d*3.72,1.23+j*.36,.158+.031*j,2.23,.205,.048,d*[-.18,.088,.41][j])
    box(m.paint,cream,d*.941,1.33,.01,.13,2.69,.231)
  }
  box(m.concrete,0xe4dec1,0,3.14,0,10,.94,.231)
  box(m.paint,teal,0,3.22,.183,10.31,.91,.17)
  label('market',0,3.25,.275,4.11,.678,true)
  box(m.paint,coal,0,3.79,-2.31,10.48,.24,5.44)
  volume(0,3.81,-2.36,10.48,.24,5.37)
  box(m.metal,0x3b3836,0,3.55,-2.83,2.26,.11,.36)
  box(m.glow,new T.Color(2.1,2.38,2.81),0,3.482,-2.83,2.08,.05,.215)
  light(0,3.35,-2.83,0xd0deff,18,6.13,1.8,'fault')
  // Wall coolers, checkout island, and the remains of stock.
  for(const i of [-3,-2,-1,1,2,3]){
    const x=i*1.219+.432*Math.sign(i)
    box(m.paint,i===3?vermilion:teal,x,1.186,-4.14,1.185,2.306,.79)
    box(m.glass,0x203535,x,1.209,-3.734,1.05,1.675,.055)
    box(m.metal,steel,x+.434,1.277,-3.675,.033,.61,.074)
    for(let k=0;k<4;k++)box(m.paint,0x837971,x,.541+k*.41,-3.695,1.06,.046,.013)
  }
  for(const d of [-1,1])wall(d*2.87,-4.1,3.613,.868,2.27)
  box(m.paint,teal,-2.71,.552,-1.83,2.21,1,.79)
  box(m.wood,0xe9ca9e,-2.71,1.057,-1.83,2.27,.099,.88)
  box(m.paint,0xa89e88,-2.328,1.193,-1.84,.56,.167,.457)
  box(m.paint,coal,-2.328,1.398,-1.88,.478,.263,.235,0,.12)
  wall(-2.71,-1.83,2.24,.81,1.04)
  group(2.73,0,-1.83,rightAngle,()=>{
    wall(0,0,.769,2,1.41)
    box(m.paint,steel,0,.764,0,.084,1.37,2)
    for(let i=0;i<=3;i++){
      const y=.208+i*.391
      box(m.metal,steel,0,y,0,.77,.053,2)
      for(let j=0;j<14;j++){
        if(rand()>.57)continue
        const h=rand(.113,.26)
        box(m.flat,[ochre,teal,vermilion,cream,coal][Math.floor(rand(0,5))],rand(.116,.28)*(i%2?-1:1),y+h/2+.025,-.902+j*.136,.091,h,.093)
      }
    }
  })
  group(4.039,0,.591,0,()=>{
    box(m.paint,cream,0,.62,0,1.56,1.231,.73)
    box(m.paint,steel,0,1.27,0,1.645,.11,.782)
    label('ice',0,.67,.371,1.279,.752)
    shadow(0,0,2.37,1.431)
    wall(0,0,1.59,.744,1.26)
  })
}

export function station(kit){
  const {mat:m,group,box,label,volume}=kit
  artwork(kit)
  pylon(kit)
  group(-12.5,0,10,rightAngle,()=>{
    shop(kit)
    for(const [i,x] of [-2.54,2.54].entries())pump(kit,x,i)
    box(m.concrete,0xc2c7b6,0,4.26,4.46,10.95,.197,6.966)
    box(m.paint,vermilion,0,4.642,4.46,11.16,.652,7.122)
    for(const [y,h,color] of [[4.385,.071,cream],[4.502,.101,ochre],[4.957,.09,coal]]){
      box(m.paint,color,0,y,4.46,11.186,h,7.147)
    }
    for(const d of [-1,1])group(5.61*d,4.637,4.46,d*rightAngle,()=>{
      box(m.paint,coal,0,0,0,2.18,.97,.083)
      label('gas',0,0,.046,2.112,.926,true)
    })
    label('gas',0,4.636,8.039,2.154,.998)
    for(let j=-9;j<=9;j++)box(m.metal,0x9a9385,j*.56,4.136,4.46,.039,.066,6.9,j===8?.37:0,j===4?.068:0)
    // Tearing at the canopy exposes its wiring and a sagging light rail.
    for(const direction of [-1,1]){
      kit.cable(m.flat,coal,[[3.76,4.16,5.83],[3.9,3.19+direction*.137,6.24],[4.67,3.47,6.46],[4.93,4.17,6.69]],.018)
      box(m.metal,steel,direction*4.24,4.013,6.676,1.43,.078,.195,.217)
    }
    kit.cable(m.flat,coal,[[-5.11,4.21,2.52],[-5.29,3.44,2.11],[-5.37,3.047,2.14],[-5.31,2.84,2.04]],.026)
    volume(0,4.56,4.46,11.2,.779,7.2)
  })
}

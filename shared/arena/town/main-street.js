import * as T from 'three'
import {rightAngle,coal,cream,steel,vermilion,teal} from './kit.js'
import {lettering} from './station.js'

const soot=0x352f2b, frame=0xb9b7a0
const officeLight=new T.Color(.066,.034,.012)

function sash(kit,x,y,w,h,lit=false,boarded=false){
  const {mat:m,group,box,rand}=kit
  group(x,y,0,0,()=>{
    box(m.wood,0x292725,0,0,.032,w+.2,h+.22,.083)
    box(lit?m.glow:m.glass,lit?officeLight:0x172527,0,0,.081,w,h,.057)
    for(const d of [-1,1]){
      box(m.paint,frame,d*w/2,0,.114,.072,h+.13,.09)
      box(m.paint,frame,0,d*h/2,.118,w+.128,.067,.091)
    }
    box(m.metal,steel,0,0,.119,.052,h,.087)
    box(m.metal,steel,0,.07,.115,w,.051,.061)
    box(m.concrete,0xccc2af,0,-h/2-.087,.11,w+.32,.105,.313)
    if(lit)for(let i=0;i<10;i++)box(m.flat,soot,0,h*.459-i*h*.069,.112,w,.033,.016)
    if(boarded){
      for(let j=0;j<3;j++)
        box(m.wood,[0xc89c79,0x907257,0xb8ac96][j],0,(j-1)*.248,.211+.058*j,w*1.11+.26,rand(.14,.228),.057,rand(-.42,.42))
    }
  })
}

function door(kit,x,color,boarded){
  const {mat:m,group,box,rod}=kit
  group(x,0,0,0,()=>{
    box(m.wood,soot,0,1.205,.072,1.294,2.41,.16)
    box(m.paint,color,0,1.173,.145,1.11,2.301,.093)
    box(m.glass,0x1f2624,0,1.715,.197,.881,.915,.044)
    for(const x of [-.228,.228])box(m.wood,0x7b6952,x,.659,.2,.357,.918,.055)
    rod(m.metal,0xdbbf8e,[.432,1.028,.172],[.432,1.028,.297],.051)
    if(boarded)for(const d of [-1,1])box(m.wood,0xb39166,0,1.305,.313+d*.027,1.821,.177,.047,d*.627)
  })
}

function storefront(kit,{side,z,x,width:w,floors,sign,accent,whitewash=0xe1d5c9,awning=false,lit=false}){
  const {mat:m,group,box,label,wall,rand,light,rod}=kit
  group(side*x,0,z,-side*rightAngle,()=>{
    const h=4.37+floors*2.947
    box(m.brick,whitewash,0,h/2,-3.11,w,h,6.22)
    wall(0,-3.035,w,6.37,h)
    group(0,0,-6.22,Math.PI,()=>{
      door(kit,-1.11,accent,true)
      sash(kit,1.36,1.873,1.395,1.183,false,true)
      box(m.concrete,0x968f84,0,.199,.08,w,.385,.221)
      box(m.paint,accent,-1.12,2.683,.308,2.22,.134,.722,0,.185)
      box(m.glow,new T.Color(.46,.528,.612),-1.123,2.556,.496,1.239,.058,.116)
      light(-1.123,2.416,.612,0xc2c8de,2.831,4,1.24)
      for(let i=0;i<floors;i++){
        for(const d of [-1,1])sash(kit,w*d*.235,5.447+2.88*i,1.175,1.526,d===side&&i===0)
      }
      rod(m.paint,0x63594d,[w*.458,0,.133],[w*.458,h,.133],.086)
      for(let y=.44;y<h;y+=1.333)box(m.metal,steel,w*.458,y,.116,.291,.079,.267)
    })
    for(const y of [.22,3.256,h-.184])box(m.concrete,0xbcafa0,0,y,.08,w+.059,.22,.249)
    for(const d of [-1,1]){
      box(m.brick,0xc3b49e,d*(w/2-.193),h/2,.071,.395,h,.258)
      for(const y of [.377,2.942,3.773,h-.57])box(m.concrete,0xbaa692,(w/2-.193)*d,y,.16,.501,.114,.276)
      sash(kit,d*w*.287,1.717,w*.326,1.871,false,lit||d===side)
    }
    for(let i=0;i<floors;i++){
      const y=5.462+2.88*i
      for(const d of [-1,0,1]){
        sash(kit,w*d*.304,y,1.13,1.63,lit&&i===0&&d===side,false)
        box(m.brick,0x856143,d*w*.304,y+.975,.083,1.567,.2,.189)
      }
      box(m.paint,accent,0,y+1.19,.07,w+.13,.127,.258)
    }
    door(kit,0,accent,side<0)
    box(m.paint,accent,0,3.629,.235,w-.379,1.029,.187)
    label(sign,0,3.631,.337,w-1.08,.853,lit)
    box(m.paint,soot,0,h,-3.021,w+.359,.313,6.634)
    box(m.wood,0x877763,0,h-.18,.237,w+.121,.166,.51)
    for(let j=-4;j<=4;j++)box(m.wood,0x9b916e,j*w*.104,h-.296,.256,.113,.318,.313)
    for(let j=0;j<3;j++){
      const xx=rand(-w*.41,w*.41)
      const hh=rand(.52,1.44)
      rod(m.paint,steel,[xx,h-.26,-1-j*1.9],[xx,h+hh,-1-j*1.9],.166)
      rod(m.paint,coal,[xx,h+hh,-1-j*1.9],[xx,h+hh+.133,-1-j*1.9],.235,.141)
    }
    if(awning)for(let i=0;i<18;i++){
      const x=(i-8.5)*(w-.477)/18
      const color=i%2?accent:0xd9bf99
      if(i===4||i===16)continue
      box(m.paint,color,x,2.921,.669,(w-.474)/18,.059,1.409,0,.28)
      box(m.paint,color,x,2.588,1.337,(w-.474)/18,.259,.055)
    }
    if(lit){
      for(const d of [-1,1]){
        box(m.metal,coal,d*2.08,4.205,.448,.11,.086,.966)
        box(m.glow,new T.Color(.405,.169,.062),d*2.08,4.136,.892,.39,.081,.19)
      }
      light(2.039,3.966,1.1,0xff651b,1.6,4.8,1.109)
    }
  })
}

// Horizontal clapboards terminate at the pitch of the gable. The roof sheets
// overhang both sides and carry narrow raised seams in the rain.
function gable(kit,x,z,width,depth,height,pitch,paint,roof){
  const {mat:m,box}=kit
  const a=Math.atan(pitch),rise=width*pitch*.5
  for(let y=.073;y<rise;y+=.132){
    const span=Math.max(.1,width-2*y/pitch)
    box(m.wood,paint,x,height+y,z,span,.152,depth)
  }
  const w=width+.883
  for(const d of [-1,1]){
    const y=height+rise-w*pitch*.25
    box(m.paint,roof,x+d*w*.25,y,z,w*.5/Math.cos(a)+.116,.182,depth+.8,-a*d)
    for(let j=0;j<=9;j++){
      const t=(j/9-.5)*(depth+.76)
      box(m.metal,steel,x+d*w*.25,y+.094,z+t,w*.5/Math.cos(a),.058,.036,-a*d)
    }
    box(m.wood,frame,x+d*w*.25,y-.035,z+depth/2+.427,w*.5/Math.cos(a)+.115,.22,.103,-a*d)
  }
}

// Fire took the roof, exposing the crooked rafters and stone foundations.
// A sealed, debris-filled footprint keeps the silhouette and collision aligned.
function ruin(kit,x,z,side,w=8.08,d=6.512){
  const {mat:m,box,group,wall,rod,rand}=kit
  group(x,0,z,-side*rightAngle,()=>{
    const y=1.017
    wall(0,0,w,d,y)
    box(m.concrete,0xa19382,0,.455,0,w-.09,.91,d-.065)
    box(m.rubble,0x988780,0,.925,0,w-.13,.137,d-.133)
    for(let i=0;i<18;i++)group(rand(-w*.343,w*.32),.955,rand(-d*.337,d*.346),rand(-.637,.615),()=>{
      box(m.rubble,0x938879,0,.218,0,rand(.779,1.892),rand(.217,.56),rand(.57,1.214),rand(-.284,.512),rand(-.25,.473))
    })
    function brokenWall(length){
      const count=Math.ceil(length/.449),span=length/count
      let h=rand(1.51,3.53)
      const fracture=rand(.29,.69)*count
      let segmentHigh=0,first=0
      for(let i=0;i<count;i++){
        const x=(i+.5)*span-length*.5
        h=Math.max(1.13,Math.min(3.68,h+rand(-.76,.68)))
        const high=Math.abs(i-fracture)<1.35?rand(.945,1.243):h+rand(-.15,.17)
        const exposed=rand(-.028,.023)
        const tint=rand()<.42?0xad9681:0xbdad9a
        box(m.brick,tint,x,high*.5,exposed,span+.002,high,.434+rand(-.02,.033))
        box(m.rubble,0xb6ada1,x,high-.026,0,span+.009,.223,.458,rand(-.33,.37))
        // Collapse visible pieces into larger sections for navigation.
        segmentHigh=Math.max(segmentHigh,high)
        if(i-first===4||i===count-1){
          wall((first+i+1)*span*.5-length*.5,0,(i-first+1)*span,.45,segmentHigh)
          segmentHigh=0;first=i+1
        }
        if(i%2===1){
          box(m.brick,tint,x-.062,high+.087,0,.237,.156,.368,rand(-.39,.264))
          rod(m.metal,0x3c2c25,[x+.04,high-.045,.085],[x+.14,high+.364,-.021],.011)
        }
        if(i%3===1)rod(m.metal,0x57473f,[x,h-.218,.073],[x+rand(-.224,.138),h+rand(.238,.82),.094],.021)
      }
    }
    for(const s of [-1,1]){
      group(0,0,s*(d*.5-.207),0,()=>brokenWall(w))
      group(s*(w*.5-.207),0,0,rightAngle,()=>brokenWall(d-.794))
      for(let i=-1;i<=1;i++){
        box(m.wood,0x4a4039,s*w*.229,2.627-i*.176,i*d*.338,w*.621,.209,.201,-s*rand(.17,.52))
      }
    }
    // A torn lintel, charred jambs and a fallen pipe break the facade.
    for(const side of [-1,1])group(0,0,side*(d*.5+.103),side===1?0:Math.PI,()=>{
      const skew=rand(-.157,.093)
      for(const d of [-1,1]){
        box(m.wood,0x594235,d*1.019,1.169,0,.144,2.311,.147,d*.051)
        box(m.wood,0x6d5743,d*.974,.952,.065,.127,1.929,.127,d*.041)
      }
      box(m.wood,0x776153,-.053,2.212,.054,2.571,.225,.252,skew)
      box(m.wood,0x57483c,-.273,1.432,.143,2.133,.213,.094,.346)
      box(m.wood,0x7c6951,.246,1.146,.199,2.207,.147,.13,-.291)
      rod(m.metal,0x675044,[1.684,.014,.226],[1.51,2.9,-.042],.073)
      box(m.concrete,0x817864,-.293,.194,.042,2.56,.233,.228)
      for(let j=0;j<13;j++){
        const x=rand(-w*.428,w*.43)
        box(m.rubble,0x887d72,x,.196,rand(.017,.382),rand(.143,.457),rand(.115,.347),.343,rand(-.67,.56))
      }
    })
    box(m.brick,0x88786f,-w*.269,2.618,-.593,.954,5.236,.86)
    for(let j=-1;j<=1;j++)box(m.brick,0x76665c,-w*.269+j*.317,5.247,-.593,.316,rand(.177,.623),.783)
    for(let i=0;i<4;i++){
      box(m.wood,0x463c37,w*.375-i*.173,2.173,d*.087,.126,.181,d*.577,-.027,-.536)
    }
    box(m.wood,0x655a4e,w*.301,2.514,d*.037,.114,.143,w*.981,0,.318)
  })
}
function chapel(kit){
  const {mat:m,group,wall,box,rod,light,label}=kit
  group(9.22,0,-12.99,-rightAngle,()=>{
    box(m.wood,0xf7f0dd,0,2.043,-3.17,8.4,4.086,6.34)
    // The tilted siding reaches 116 mm beyond the shell. Keep the rear
    // wall fixed and fit the deeper trim separately so the recesses stay open.
    wall(0,-3.112,8.4,6.456,4.1)
    for(let j=0;j<24;j++)box(m.wood,0xd7d3c1,0,.229+j*.163,.047,8.39,.185,.113,0,-.14)
    gable(kit,0,-3.08,8.4,6.42,4.072,.888,0xe5e2c9,0x485151)
    group(0,0,-6.34,Math.PI,()=>{
      for(const x of [-2.71,0,2.71])sash(kit,x,2.041,1.208,2.429,x===0,x!==0)
    })
    box(m.brick,0xcac0b2,0,4.227,.79,2.887,8.47,1.823)
    wall(0,.79,2.887,1.823,8.47)
    box(m.concrete,0xeedbc1,0,8.433,.79,3.277,.327,2.314)
    box(m.concrete,0xeedbc1,0,10.584,.79,3.35,.318,2.284)
    for(const d of [-1,1]){
      for(const z of [-.051,1.571])box(m.wood,frame,d*1.245,9.477,z,.21,2.07,.205)
      sash(kit,2.682*d,2.005,.881,2.579,d<0,d>0)
      const reach=d>0?.3555:.2665 // outer board or concrete sill
      wall(d*2.682,reach/2,d>0?1.259:1.201,reach,3.36)
      box(m.wood,frame,d*4.107,2.065,.106,.179,4.128,.214)
      wall(d*4.107,.106,.179,.214,4.128)
    }
    rod(m.paint,0x304853,[0,10.657,.79],[0,14.726,.79],2.051,.045,4)
    rod(m.metal,0xba9051,[0,9.114,.79],[0,9.962,.79],.574,.316,20)
    rod(m.metal,steel,[0,9.634,.79],[0,10.564,.79],.085)
    box(m.wood,0xb3a487,0,15.115,.79,.068,1.446,.068)
    box(m.wood,0xb3a487,0,15.416,.79,.73,.07,.074)
    group(0,0,1.741,0,()=>{
      door(kit,0,0x4b3934,true)
      wall(0,.161,1.579,.406,2.41) // crossed boards on the tower door
      wall(-.197,.392,.406,.06,1.72) // evacuation notice fixed to the boards
      box(m.concrete,cream,0,2.882,.135,2.336,.27,.692)
      label('shelter',0,3.51,.047,1.297,.837)
      box(m.wood,0x9e8666,0,5.548,.084,.209,2.506,.264)
      box(m.wood,0x9e8666,0,5.931,.084,1.487,.215,.264)
      light(0,2.673,.374,0xf68d3c,1.983,4.66,1.16)
    })
  })
}

export function street(kit){
  const {sign}=kit
  for(const [key,text,ground,ink] of [
    ['diner','C R E E K   D I N E R','#782015','#ffdba4'],

    ['pharmacy','+   PHARMACY','#27463b','#d7eee0'],

    ['shelter','EVACUATED','#ecd697','#331e12']
  ])sign(key,g=>{
    g.fillStyle=ground;g.fillRect(0,0,512,256)
    g.fillStyle=ink;g.fillRect(8,18,496,5);g.fillRect(8,233,496,5)
    lettering(g,text,184,169,ink,472)
  })
  storefront(kit,{side:-1,z:.18,x:6.56,width:5.184,floors:0,sign:'diner',accent:vermilion,lit:true})
  ruin(kit,-9.354,-9.945,-1,5.91,6.218)
  storefront(kit,{side:1,z:6.223,x:6.828,width:6.484,floors:1,sign:'pharmacy',whitewash:0xb8ae9e,accent:teal,lit:true,awning:true})
  ruin(kit,9.447,.18,1,5.42,6.218)
  ruin(kit,11.023,15.972,1,8.08,7.88)
  chapel(kit)
}

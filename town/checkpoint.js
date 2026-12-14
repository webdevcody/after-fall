import * as T from 'three'
import {trefoil} from '../exclusion.js'
import {coal,steel,ochre,teal} from './kit.js'
import {lettering} from './station.js'

function signs({sign}){
  sign('lockdown',g=>{
    g.fillStyle='#18403d';g.fillRect(0,0,512,256)
    g.fillStyle='#e7c247';g.fillRect(0,0,151,256)
    g.save();g.scale(1,1.43);trefoil(g,77,85,65);g.restore()
    lettering(g,'SEALED',158,155,'#fff1bb',305,327)
    lettering(g,'Q U A R A N T I N E',226,48,'#fff1bb',307,331)
  })
  sign('warning',g=>{
    g.fillStyle='#d8cab0';g.fillRect(0,0,512,256)
    g.fillStyle='#962018';g.fillRect(10,10,492,98)
    lettering(g,'RESTRICTED',85,73,'#ece3cb')
    lettering(g,'MILITARY',174,69,'#26221d')
    lettering(g,'ACCESS ONLY',233,62,'#26221d')
  })
  sign('detour',g=>{
    g.fillStyle='#b2400d';g.fillRect(0,0,512,256)
    g.strokeStyle='#211915';g.lineWidth=10;g.strokeRect(12,12,488,232)
    lettering(g,'ROAD CLOSED',118,112,'#211915')
    lettering(g,'A H E A D',214,91,'#211915')
  })
  sign('arrows',g=>{
    g.fillStyle='#ded6b9';g.fillRect(0,0,512,256)
    g.transform(1,0,-.223,1,0,0)
    g.fillStyle='#a2451c'
    for(let j=0;j<13;j++)g.fillRect(j*48,0,24,256)
  })
}

function headhouse(kit){
  const {mat:m,group,box,rod,wall,volume,light,label}=kit
  group(0,0,-27.32,0,()=>{
    box(m.concrete,0xb4ac97,0,2.208,-1.56,14.39,4.416,3.12)
    box(m.concrete,0xb6ae9e,0,4.597,-.42,14.724,.372,6)
    box(m.concrete,0xb4b0a3,0,3.829,1.497,4.972,1.178,2.569)
    wall(0,-1.56,14.39,3.121,4.416)
    volume(0,4.416,-.56,14.72,.513,6.04)
    for(const d of [-1,1]){
      box(m.concrete,0xdbc9a4,d*4.618,2.211,1.187,5.09,4.422,2.386)
      wall(d*4.618,1.19,5.09,2.384,4.428)
      box(m.paint,teal,d*4.618,1.461,1.192,5.12,.974,2.398)
      box(m.paint,ochre,d*4.618,2.053,1.192,5.12,.085,2.402)
      for(const y of [.148,4.234])box(m.concrete,0x80776d,d*4.612,y,2.452,5.007,.288,.401)
      for(let j=0;j<3;j++){
        const x=d*(3.82+j*1.04)
        box(m.paint,0x2d312e,x,3.129,2.421,.944,1.082,.184)
        for(let i=0;i<7;i++)box(m.metal,steel,x,2.718+i*.135,2.547,.92,.043,.141,0,.435)
      }
      label('warning',4.931*d,1.476,2.404,1.21,.825)
      box(m.paint,0x6c6e5f,d*2.157,1.644,2.63,.256,3.29,.61)
      for(let j=0;j<8;j++)box(m.paint,ochre,d*2.16,.2+j*.392,2.949,.27,.188,.046,d*.49)
      box(m.metal,0x453f39,d*1.617,3.392,2.926,.28,.251,.228)
      rod(m.glow,new T.Color(3.12,.273,.049),[d*1.617,3.514,2.926],[d*1.617,3.766,2.926],.097,.103,16)
      light(d*1.617,3.615,3.042,0xff4613,7.83,5.3,2.418,'beacon')
      for(let k=0;k<4;k++)rod(m.paint,0x784532,[d*5.77,4.52,-.1],[d*5.77,5.34+k*.27,-.1-k*.67],.119)
    }
    // The shutter and two diagonal braces keep the northern boundary
    // legible as a sealed perimeter rather than a passage out of the arena.
    box(m.paint,0x515854,0,1.62,2.444,4.068,3.226,.186)
    wall(0,2.402,4.073,.288,3.27)
    for(let j=0;j<=14;j++)box(m.metal,0x414747,0,.092+j*.214,2.561,4.032,.056,.076)
    for(const d of [-1,1])box(m.paint,0x89331e,0,1.523,2.684+.058*d,4.772,.168,.099,d*.614)
    label('warning',0,1.547,2.809,1.384,.841)
    box(m.paint,coal,0,3.884,2.843,3.572,1.148,.097)
    label('lockdown',0,3.884,2.901,3.464,1.086,true)
  })
}

function sandbagWall(kit,x,z,yaw,rows){
  const {mat:m,group,wall,emit,rand,shadow}=kit
  const shape=new T.SphereGeometry(1,9,6)
  const p=shape.attributes.position
  for(let i=0;i<p.count;i++){
    const a=new T.Vector3().fromBufferAttribute(p,i)
    for(const dim of ['x','y','z'])a[dim]=Math.sign(a[dim])*Math.pow(Math.abs(a[dim]),.62)
    p.setXYZ(i,a.x,a.y+.1*a.x*a.z,a.z)
  }
  shape.computeVertexNormals()
  group(x,0,z,yaw,()=>{
    for(let j=0;j<rows;j++){
      for(let i=0;i<5-(j%2);i++){
        const a=new T.Matrix4().makeRotationY(rand(-.18,.18)).scale(new T.Vector3(.344,rand(.113,.15),.221))
        a.setPosition((i-2+.5*(j%2))*.61,.099+j*.202,rand(-.036,.035))
        emit(shape,m.floor,rand()<.61?0xb5af8a:0x918962,a)
      }
    }
    shadow(0,0,4.61,1.24)
    wall(0,0,3.078,.441,rows*.214)
  })
}

function crossing(kit,x,z,yaw,closed=false){
  const {mat:m,group,box,label,wall,shadow,rod}=kit
  group(x,0,z,yaw,()=>{
    for(const d of [-1,1]){
      for(const s of [-1,1])box(m.metal,steel,.902*d,.519,-.162*s,.069,1.108,.072,0,.33*s)
      box(m.metal,steel,.902*d,.234,0,.057,.044,.63)
      rod(m.paint,ochre,[d*.904,1.036,0],[d*.904,1.207,0],.073)
      shadow(.902*d,0,.524,1.41)
    }
    for(const y of [.474,.913]){
      box(m.wood,0x917b5f,0,y,.096,2.613,.267,.079)
      label('arrows',0,y,.138,2.59,.243)
    }
    if(closed){
      box(m.wood,coal,0,1.278,.162,1.491,.682,.079)
      label('detour',0,1.278,.21,1.476,.665)
    }
    wall(0,0,2.556,.34,1.14)
  })
}

export function checkpoint(kit){
  signs(kit)
  headhouse(kit)
  for(const d of [-1,1]){
    sandbagWall(kit,6.15*d,-21.251,d*.143,5)
    crossing(kit,2.481*d,-19.272,d*.18,d===1)
  }
  crossing(kit,1.297,26.147,Math.PI-.136,true)
  crossing(kit,-1.544,25.983,Math.PI+.192)
}

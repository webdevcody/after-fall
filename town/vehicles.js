import * as T from 'three'
import {halfTurn,rightAngle,steel,coal} from './kit.js'
import {lettering} from './station.js'

// Transverse sections of the bodywork, listed from the rear to the nose.
// Beveled shoulders carry the highlights from the lamps across the panels.
function shell(kit,material,color,sections){
  const vertices=[],indices=[]
  for(const [i,[z,width,roof,sill,top,edge=.07]] of sections.entries()){
    const base=i*8
    for(const [x,y] of [[-width+edge,sill],[width-edge,sill],[width,sill+edge],
      [roof,top-edge],[roof-edge,top],[-roof+edge,top],[-roof,top-edge],[-width,sill+edge]]){
      vertices.push(x,y,z)
    }
    if(i>0)for(let j=0;j<8;j++){
      const a=base+j,b=base+(j+1)%8
      indices.push(a-8,b-8,b,a-8,b,a)
    }
  }
  const last=(sections.length-1)*8
  for(let i=1;i<7;i++)indices.push(0,i+1,i,last,last+i,last+i+1)
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(vertices.length/3*2),2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  kit.emit(geometry,material,color,new T.Matrix4())
}

function wheel(kit,x,z,size){
  const {mat:m,group,box,rod,shadow}=kit
  group(x,size-.017,z,x>0?rightAngle:-rightAngle,()=>{
    const disk=(mat,color,a,b,r1,r2=r1)=>rod(mat,color,[0,0,a],[0,0,b],r1,r2,16)
    disk(m.flat,0x161619,-.116,.078,size)
    disk(m.flat,0x242225,.078,.131,size,size*.896)
    disk(m.flat,0x1e1e1c,.131,.136,size*.896)
    disk(m.metal,steel,.136,.149,size*.61)
    disk(m.metal,coal,.149,.157,size*.476)
    disk(m.paint,steel,.157,.181,size*.282,size*.22)
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3
      box(m.metal,steel,.128*Math.sin(a),.128*Math.cos(a),.156,.043,.102,.034,-a)
    }
    shadow(0,0,.944,.769,.028-size)
  })
}

function vehicle(kit,x,z,yaw,color,pickup,lights,plate){
  const {mat:m,box,group,rod,cable,shadow,light,obstacle,label,volume}=kit
  group(x,0,z,yaw,()=>{
    const top=pickup?1.111:.94,roof=pickup?1.884:1.559
    const rear=pickup?-.287:-1.596
    const rearRoof=pickup?-.216:-.929
    const nose=pickup?.689:.546
    const length=pickup?2.46:2.27
    const tires=pickup?.386:.33
    shadow(0,0,3.38,6.617)
    for(let i=-2;i<=2;i++)obstacle(0,.686*i,.929,Math.abs(i)===2?top:roof)
    volume(0,.594,0,1.861,1.17,length*2)
    box(m.flat,coal,0,.392,0,1.605,.235,length*1.951)
    // Shape the nose and trunk separately to leave the edge at the beltline.
    shell(kit,m.paint,color,[
      [-length,.803,.814,.422,top-.026],[-length+.088,.901,.876,.306,top],
      [-1.31,.925,.889,.242,top+.015],[.098,.933,.899,.241,top],
      [1.191,.916,.888,.269,top],[length-.14,.895,.829,.322,top-.094],
      [length,.836,.778,.447,top-.154]
    ])
    shell(kit,m.glass,0x16292c,[
      [rear,.831,.824,top-.032,top+.049,.025],
      [rearRoof,.846,.703,top-.028,roof-.023,.027],
      [nose,.846,.702,top-.029,roof-.023,.028],
      [1.131,.824,.812,top-.028,top+.038,.025]
    ])
    if(pickup){
      const strike=lights==='front'?-.318:.152
      function onGlass(dx,dy){
        const high=roof-.023,low=top+.038
        const y=low+.323+dy
        return [strike+dx,y,1.144+(nose-1.131)*(y-low)/(high-low)]
      }
      for(let i=0;i<9;i++){
        const angle=i*2.399,length=i%3===0?.281:.197
        const dx=length*Math.cos(angle),dy=length*Math.sin(angle)
        const mid=onGlass(dx*.49+.016,dy*.51-.009)
        rod(m.flat,0x8a918b,onGlass(0,0),mid,.0041,.0026,4)
        rod(m.flat,0x807e73,mid,onGlass(dx,dy),.0026,.0013,4)
        if(i%2)rod(m.flat,0x7e8176,mid,onGlass(dx*.67+.044,dy*.83),.0028,.0012,4)
      }
      if(lights==='none'){
        box(m.paint,color,0,top+.092,1.872,1.682,.102,1.261,.07,.225)
        box(m.flat,coal,0,top-.044,1.737,1.583,.216,1.109)
      }
    }
    box(m.paint,color,0,roof-.013,(nose+rearRoof)*.5,1.438,.078,nose-rearRoof+.093)
    box(m.metal,steel,0,top+.041,1.121,1.667,.044,.057)
    for(const s of [-1,1]){
      for(const a of [-1,1])wheel(kit,s*.883,a*length*.627,tires)
      const side=s*.832,t=s*.708
      rod(m.paint,color,[side,top-.006,rear],[t,roof-.012,rearRoof],pickup?.076:.086)
      rod(m.paint,color,[side,top,1.116],[t,roof-.014,nose],.049)
      rod(m.paint,color,[t,roof-.016,rearRoof],[t,roof-.016,nose],.041)
      if(!pickup)rod(m.metal,coal,[side,top,-.103],[t,roof-.056,-.096],.067)
      box(m.metal,steel,.861*s,top+.016,.549+rear*.5,.051,.051,1.135-rear)
      box(m.paint,0x302c2b,.923*s,top-.311,0,.058,.064,length*1.876)
      box(m.paint,coal,.954*s,.304,0,.071,.076,2.262)
      const edges=pickup?[-.187,.927]:[-1.074,-.08,.917]
      for(const [j,where] of edges.entries()){
        rod(m.flat,0x2a2723,[s*.939,.374,where],[s*.9,top,where],.012,.012,5)
        if(j<edges.length-1)box(m.metal,steel,s*.918,top-.111,where+.15,.049,.051,.178)
      }
      rod(m.metal,steel,[s*.811,top,.902],[s*1.062,top+.069,.835],.029)
      box(m.paint,color,s*1.072,top+.096,.839,.19,.144,.107)
      box(m.glass,0x606e6f,s*1.072,top+.096,.778,.158,.115,.029)
      if(pickup){
        box(m.paint,color,s*.855,top+.146,-1.364,.126,.31,2.208)
        box(m.metal,0xbab2a3,s*.855,top+.307,-1.364,.136,.054,2.221)
        box(m.metal,coal,s*.581,top+.3,-.45,.047,.541,.061)
      }
    }
    if(pickup){
      box(m.wood,0x615041,0,top+.043,-1.39,1.57,.036,2.104)
      box(m.paint,color,0,top+.138,-2.39,1.718,.29,.128)
      for(let j=0;j<3;j++)box(m.wood,0xa39771,.261*j-.371,top+.115+j*.095,-1.382,.313,.12,1.739,j*.065)
    }
    for(const d of [-1,1]){
      box(m.metal,0xb7afa2,0,.397,d*length,1.815,.152,.137)
      box(m.paint,coal,0,.383,d*(length+.071),1.616,.072,.049)
      group(0,0,d*length,d===1?0:halfTurn,()=>{
        box(m.metal,coal,0,.341,.097,.474,.208,.055)
        label(plate,0,.341,.128,.437,.183)
      })
    }
    box(m.paint,coal,0,.633,length+.009,.883,.263,.051)
    for(let j=0;j<4;j++)box(m.metal,steel,0,.544+.061*j,length+.047,.826,.016,.028)
    for(const s of [-1,1]){
      box(m.paint,coal,.627*s,.652,length+.006,.406,.233,.063)
      const on=lights==='front'&&s===1
      box(on?m.glow:m.glass,on?new T.Color(3.47,2.251,.906):0xb2a78a,s*.616,.668,length+.048,.319,.144,.033)
      box(m.glass,0xa4531a,s*.812,.653,length+.036,.063,.149,.041)
      box(lights==='rear'?m.glow:m.glass,lights==='rear'?new T.Color(1.711,.043,.028):0x873023,s*.621,top-.15,-length-.017,.377,.136,.063)
      if(on)light(s*.618,.683,length+.428,0xffc273,2.088,4.14,1.46,'fault')
      if(lights==='rear'&&s===1)light(s*.622,top-.151,-length-.212,0xff301b,3.692,4.212,1.248,'beacon')
      rod(m.metal,coal,[s*.156,top+.114,1.084],[s*.688,top+.206,pickup?1.045:.961],.014,.014,5)
    }
    cable(m.metal,steel,[[.755,top,.275],[.766,roof+.154,.208],[.725,roof+.376,.099]],.009,4)
  })
}

export function vehicles(kit){
  for(const plate of ['709-FH','7X-216','404-EC','UW-312','128-KS','Z7-413'])kit.sign(plate,g=>{
    g.fillStyle='#e4d2a1';g.fillRect(0,0,512,256)
    lettering(g,'H O L L O W',61,54,'#673c23')
    lettering(g,plate,219,174,'#26291e')
  })
  vehicle(kit,2.315,10.255,-.177,0x8c3929,true,'front','709-FH')
  vehicle(kit,-2.323,-5.067,2.904,0x91a59c,false,'rear','7X-216')
  vehicle(kit,2.235,-14.597,-.32,0x414c53,false,'none','404-EC')
  vehicle(kit,-9.761,20.653,.917,0xaa9b73,true,'none','UW-312')
  vehicle(kit,13.521,-20.47,1.401,0x746f52,true,"front",'128-KS')
  vehicle(kit,10.66,22.44,-1.561,0x5a6267,false,"rear",'Z7-413')
}

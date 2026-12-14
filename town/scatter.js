import * as T from 'three'
import {rightAngle,coal,steel,cream,vermilion,ochre} from './kit.js'
import {height} from './road.js'
import {lettering} from './station.js'

function notices(kit){
  const {sign,label,rand,group}=kit
  sign('evacuation',g=>{
    g.fillStyle='#c7bda4';g.fillRect(0,0,512,256)
    g.fillStyle='#863525';g.fillRect(18,9,476,42)
    lettering(g,'EVACUATION ORDER',43,44,'#e8d7b2')
    lettering(g,'HOLLOW CREEK',83,34,'#312e25')
    for(let i=0;i<15;i++){
      g.fillStyle=i%3?'#474333':'#665c4e'
      for(let j=0;j<6;j++)g.fillRect(24+j*77,98+7*i,rand(27,72),4)
    }
    lettering(g,'DO  NOT  RETURN',242,29,'#542217')
  })
  sign('paper',g=>{
    g.fillStyle='#c3bea7';g.fillRect(0,0,512,256)
    lettering(g,'H O L L O W   D A I L Y',38,38,'#393429')
    g.fillStyle='#3e3b31';g.fillRect(21,46,470,3)
    lettering(g,'CURFEW',98,64,'#302d22')
    for(let i=0;i<22;i++)for(let j=0;j<4;j++)g.fillRect(25+j*117,110+i*6,rand(74,111),3)
    g.fillRect(24,112,109,85)
  })
  sign('tea',g=>{
    g.fillStyle='#aa3b2b';g.fillRect(0,0,512,256)
    lettering(g,'Cola',178,136,'#ebdfae')
  })
  // Notices in the store, then on the diner, pharmacy and church.
  for(const [x,z,yaw,y] of [[-12.333,10.927,rightAngle,1.622],[-6.213,-.087,rightAngle,1.668],
    [6.48,6.032,-rightAngle,1.523],[7.057,-13.187,-rightAngle,1.467]]){
    group(x,y,z,yaw,()=>label('evacuation',0,0,0,.365,.462,false,rand(-.087,.07)))
  }
  for(const [x,z] of [[-8,12.4],[-11.11,10.67],[3.152,17.247],[-3.547,3.109],[4.281,5.933],
    [1.215,-17.98],[-4.417,-15.723],[2.662,-3.484],[-2.555,20.766],[-3.112,-.482]]){
    for(let j=0;j<6;j++){
      const u=x+rand(-1.196,1.185),v=z+rand(-1.52,1.37)
      const w=rand(.195,.308)
      group(u,height(u,v)+.011+j*.0023,v,rand(0,6.28),()=>{
        label(j%3?'evacuation':'paper',0,0,0,w,w*1.31,false,0,-rightAngle)
      })
    }
  }
}

function streetFurniture(kit){
  const {mat:m,box,rod,shadow,label,group,obstacle,wall,rand,emit}=kit
  for(const [x,z] of [[-4.488,-1.737],[4.544,8.944],[4.746,-17.152],[-4.321,18.158]]){
    group(x,height(x,z),z,rand(-.25,.25),()=>{
      obstacle(0,0,.16,.79)
      shadow(0,0,.855,.813)
      rod(m.paint,vermilion,[0,0,0],[0,.657,0],.129,.138)
      rod(m.paint,vermilion,[-.212,.421,0],[.212,.421,0],.079)
      for(const d of [-1,1])rod(m.paint,ochre,[d*.199,.421,0],[d*.246,.421,0],.092)
      rod(m.paint,vermilion,[0,.612,0],[0,.769,0],.169,.059)
      rod(m.metal,steel,[0,.756,0],[0,.835,0],.04,.04,6)
    })
  }
  for(const [x,z] of [[6.051,3.503],[-6.021,2.423],[-11.795,13.802],[-6.091,-12.981]]){
    group(x,height(x,z),z,0,()=>{
      obstacle(0,0,.259,.831)
      shadow(0,0,1.19,1.103)
      rod(m.paint,0x545f5d,[0,0,0],[0,.802,0],.206,.243,16)
      for(const h of [.132,.587,.791])rod(m.metal,steel,[0,h,0],[0,h+.038,0],.251,.256,16)
      rod(m.flat,0x131414,[0,.821,0],[0,.833,0],.232,.236,16)
      const bag=new T.IcosahedronGeometry(1,1)
      for(let j=0;j<3;j++){
        const z=.395+j*.246,x=rand(-.152,.141),h=rand(.221,.321)
        emit(bag,m.metal,0x222427,new T.Matrix4().makeScale(.229,h,.207).setPosition(x,h-.023,z))
        rod(m.flat,coal,[x,1.81*h,z],[x,2.088*h,z],.048,.029)
        shadow(x,z,.92,.771)
      }
    })
  }
  group(-12.223,0,15.751,rightAngle,()=>{
    box(m.paint,vermilion,0,.986,0,1.019,1.969,.829)
    label('tea',-.094,1.228,.423,.729,1.178)
    for(let j=0;j<6;j++)box(m.paint,cream,.387,.884+j*.093,.439,.139,.061,.067)
    box(m.paint,coal,-.082,.311,.441,.636,.183,.046)
    wall(0,0,1.032,.862,2.044)
  })
  for(const [x,z] of [[-12.576,16.86],[6.924,-7.914],[-5.647,-11.763],[-15.67,19.55]]){
    group(x,height(x,z),z,rand(-.23,.25),()=>{
      const count=x< -10?3:2
      for(let i=0;i<count;i++){
        const y=i*.437
        box(m.wood,0x988165,0,y+.218,0,.859,.431,.719)
        for(const d of [-1,1]){
          box(m.paint,0x675645,d*.282,y+.222,0,.063,.443,.733)
          box(m.wood,0xb19b77,0,y+.227,d*.39,.844,.085,.046,d*.387)
        }
      }
      shadow(0,0,1.62,1.47)
      wall(0,0,.879,.751,count*.434)
    })
  }
}

function vergeLitter({mat:m,emit,rand,box,group}){
  const gravel=new T.DodecahedronGeometry(.5)
  const blade=new T.PlaneGeometry(1,1)
  const chip=new T.PlaneGeometry(1,1)
  const matrix=new T.Matrix4(),scale=new T.Vector3()
  for(let j=0;j<117;j++){
    const side=j%2?1:-1
    let x=side*rand(3.435,4.175),z=rand(-22.16,24.481)
    if(j%3===0)x=side*rand(.65,3.41)
    if(j%6===0)x=rand(-12.2,-4.2),z=rand(4.2,19.5)
    const y=height(x,z)
    for(let k=0;k<7;k++){
      const w=rand(.029,.13),a=x+rand(-.45,.41),b=z+rand(-.931,.936)
      const ground=height(a,b)
      matrix.makeRotationFromEuler(new T.Euler(-rightAngle+rand(-.163,.162),rand(0,6.28),0,'YXZ'))
      matrix.scale(scale.set(w,w*.44,1)).setPosition(a,ground+.017,b)
      emit(chip,m.flat,rand()<.43?0x806442:0x593927,matrix)
      if(!k){
        matrix.makeScale(w*1.12,w*.571,w*.651).setPosition(x,y+.014,z)
        emit(gravel,m.floor,0x998978,matrix)
      }
    }
    if(Math.abs(x)<3.411)continue
    for(let i=0;i<26;i++){
      const h=rand(.068,.315)
      matrix.makeRotationFromEuler(new T.Euler(rand(-.54,.55),rand(0,6.28),rand(-.766,.791),'YXZ'))
      matrix.scale(scale.set(rand(.009,.018),h,1)).setPosition(x+rand(-.114,.115),y+.339*h,z+rand(-.149,.15))
      emit(blade,m.flat,rand()<.4?0x716340:0x656141,matrix)
    }
  }
  for(const [x,z] of [[-3.688,5.012],[2.249,-4.029],[-2.031,-19.598],[2.388,16.128]]){
    for(let i=0;i<6;i++)group(x+rand(-.581,.565),0,z+rand(-.628,.598),rand(0,6.28),()=>{
      box(m.wood,0xa48760,0,.034+i*.004,0,rand(.148,.786),.036,.082)
    })
  }
}

export function scatter(kit){
  notices(kit)
  streetFurniture(kit)
  vergeLitter(kit)
}

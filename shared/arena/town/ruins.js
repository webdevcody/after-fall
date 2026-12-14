import * as T from 'three'
import {rightAngle,coal,steel} from './kit.js'
import {lettering} from './station.js'
import {height} from './road.js'

// A service vault behind the chapel carries the east route under shelter.
// The ribs meet at the crown, leaving the entire center free for pursuit.
export function passage(kit){
  const {mat:m,group,box,rod,wall,volume,light,cable,rand,shadow}=kit
  kit.sign('service',g=>{
    g.fillStyle='#303633';g.fillRect(0,0,512,256)
    g.strokeStyle='#b0aa95';g.lineWidth=7;g.strokeRect(10,11,492,234)
    lettering(g,'S E R V I C E',116,98,'#e7dec6')
    lettering(g,'CONDUIT   •   04',210,73,'#c2ab73')
  })
  group(18.26,0,-13.34,0,()=>{
    const run=7.72,r=2.38,spring=1.606
    function arch(z,depth,thickness,radius,material,tint){
      const count=19,step=Math.PI/count
      for(let i=0;i<count;i++){
        const a=(i+.5)*step
        const x=radius*Math.cos(a),y=spring+radius*Math.sin(a)
        box(material,tint,x,y,z,2*Math.tan(step*.5)*(radius+thickness*.49),thickness,depth,a-rightAngle)
      }
    }
    arch(0,run,.28,r,m.brick,0x86766d)
    volume(0,3.29,0,5.34,.951,run)
    for(const side of [-1,1]){
      box(m.brick,0xad9983,2.368*side,.819,0,.445,1.68,run)
      wall(2.323*side,0,.569,run,3.56)
      box(m.concrete,0x81796d,2.128*side,.191,0,.161,.359,run)
      for(let j=0;j<7;j++)box(m.wood,0x96826d,2.138*side,.476+.184*j,0,.073,.171,run-.24)
      for(const y of [.921,1.414])rod(m.metal,steel,[1.987*side,y,-3.72],[1.987*side,y,3.72],.046)
      for(const z of [-3.698,-1.854,0,1.854,3.698]){
        box(m.wood,0xac906e,side*2.074,1.123,z,.178,2.221,.228)
        box(m.wood,0x83745b,side*1.77,2.349,z,.166,1.463,.186,.645*side)
        if(side>0)box(m.wood,0x9e866d,0,2.927,z,3.595,.196,.202)
        for(const y of [.212,1.746,2.078])box(m.metal,steel,side*2.072,y,z,.204,.067,.252)
      }
      for(const z of [-3.777,3.777]){
        box(m.brick,0xb6a890,side*2.266,1.377,z,.567,2.754,.361)
        box(m.concrete,0xb8ab9d,side*2.27,1.584,z,.64,.207,.439)
        for(let j=0;j<10;j++)box(m.brick,0xc2a68f,side*2.309,2.785+.095*j,z,.537,.1,.553)
      }
    }
    for(const z of [-3.811,3.811]){
      arch(z,.419,.486,2.246,m.brick,0xe0cbb4)
      group(0,3.499,z,z>0?0:Math.PI,()=>{
        box(m.metal,steel,0,0,.209,1.636,.563,.128)
        kit.label('service',0,0,.275,1.576,.519)
        for(const d of [-1,1])box(m.wood,0x5a4139,d*.617,.192,.143,.083,.558,.097)
      })
      for(let j=-6;j<=6;j++){
        const a=j*.36,y=spring+Math.sqrt(2.42**2-a*a)
        box(m.rubble,0x998876,a,y+.113,z,.411,rand(.173,.556),.453,rand(-.19,.19))
      }
    }
    cable(m.flat,coal,[[-.639,3.134,3.756],[-.453,2.653,2.524],[-.832,2.947,0],[-.677,2.705,-2.24],[-.376,3.091,-3.7]],.022)
    for(const z of [2.46,-2.313]){
      const lampX=z>0?-.465:-.657
      rod(m.paint,coal,[lampX,2.743,z],[lampX,2.51,z],.053)
      rod(m.glow,new T.Color(2.744,1.823,.726),[lampX,2.535,z],[lampX,2.376,z],.04,.071)
      light(lampX,2.411,z,0xffc381,z>0?4.86:2.292,4.6,1.14,z>0?'steady':'fault')
      shadow(1.727,z,1.392,1.816)
    }
    for(let i=0;i<25;i++){
      const side=i%2?1:-1
      group(side*rand(1.56,1.849),.038,rand(-3.67,3.67),rand(-.37,.38),()=>{
        box(m.wood,0x75674e,0,0,0,.151,.079,rand(.223,1.197),rand(-.17,.31))
      })
    }
  })
}

function fragment(seed){
  const g=new T.IcosahedronGeometry(.5,0)
  const p=g.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const swell=.843+.33*Math.sin(x*6.26+y*12.43+z*3.55+seed)
    p.setXYZ(i,x*swell,y*swell+z*.18,z*swell)
  }
  g.computeVertexNormals()
  return g
}

export function rubble({mat:m,group,box,rod,emit,rand,shadow}){
  const stones=[fragment(4),fragment(1),fragment(3)]
  const transform=new T.Matrix4(),v=new T.Vector3()
  const piles=[
    [16.33,-9.465,1.07],[20.16,-9.74,.94],[16.45,-14.63,.93],
    [20.15,-12.391,.812],[19.99,-16.51,1.01],[19.33,-5.16,1.43],
    [19.958,-2.16,1.336],[16.939,-4.043,.891],[-20.053,-3.61,1.217],
    [9.072,19.967,1.422],[6.945,17.586,1.198],[5.961,.74,1.11],
    [-5.78,19.69,1.16],[5.61,18.823,1.31],[6.927,14.18,1.73],
    [6.54,9.087,1.75],[6.33,2.468,1.22],[6.71,-2.386,1.828],
    [-6.834,-2.671,1.191],[-7.411,-7.407,2.021],[-11.64,-12.849,1.56],
    [13.57,-7.49,1.382],[15.369,-8.139,1.32],[19.79,-18.16,1.284],
    [17.08,4.142,1.582],[11.929,20.461,1.867],[-17.831,15.68,1.291],
    [-13.442,4.686,1.863],[-14.48,-17.826,1.655],[-5.64,-16.61,1.75],
    [-2.467,-24.141,1.629],[-4.473,4.789,1.487],[.98,-5.04,.943],
    [-5.923,13.971,.814],[3.745,17.873,.955],[-3.284,21.965,.787]
  ]
  for(const [x,z,r] of piles){
    const y=height(x,z)
    shadow(x,z,2.98*r,2.535*r,y+.013)
    for(let j=0;j<25;j++){
      const d=rand(0,r),a=rand(0,6.283),w=(1-d/r)*rand(.093,.455)+.038
      const u=x+d*Math.sin(a),b=z+d*Math.cos(a),h=height(u,b)
      if(j%4===1){
        group(u,h+w*.16,b,a,()=>box(m.brick,0x967d6b,0,0,0,w*.853,w*.476,w*1.26,rand(-.39,.39),rand(-.313,.21)))
      }else{
        transform.makeRotationY(a).scale(v.set(w*1.16,w*rand(.42,.813),w*rand(.84,1.116))).setPosition(u,h+w*.123,b)
        emit(stones[j%3],m.rubble,j%2?0xbcbab0:0x88817d,transform)
      }
    }
    // The two broken edges may straddle a curb. Seat the lower end on
    // its actual surface and let the uphill end rest against the debris.
    for(let j=0;j<4;j++){
      const yaw=rand(0,6.28),split=rand(.16,.693)
      const w=rand(.052,.136),length=r*rand(.528,1.326),tilt=rand(-.064,.071)
      const center=r*.59,front=center+length*.5,back=center-length*.5
      const ground=d=>height(x+Math.sin(yaw)*d,z+Math.cos(yaw)*d)
      const pitch=tilt+Math.atan2(ground(back)-ground(front),length)
      const dy=length*.5*Math.sin(pitch)
      const seat=Math.max(ground(back)-dy,ground(front)+dy)+.024
      group(x,seat,z,yaw,()=>{
        const tint=j%2?0x8a7562:0x63574d
        box(m.wood,tint,-.19*w,0,center,w*.62,.061,length,0,pitch)
        const chip=length*.101*split
        box(m.wood,tint,.31*w,.002+chip*Math.sin(pitch),center-chip,w*.38,.056,length-2*chip,0,pitch)
      })
    }
    if(r>1.5)for(let i=-1;i<=1;i++)rod(m.metal,0x523426,[x+i*.157,y+.121,z],[x+i*.157+.316,y+.26,z+.937],.016)
  }
}

import * as T from 'three'
import {height} from './road.js'
import {rightAngle} from './kit.js'

function embankment(x,z){
  // The old road drops behind a berm at the north end. Keep the entire
  // playable route on the original concrete and asphalt plane.
  const distance=Math.max(Math.abs(x)-21.48,Math.abs(z)-25.46)
  return Math.max(-.32,Math.min(2.93,distance*.56)*(
    .96+.21*Math.sin(x*.567+z*.132)+.17*Math.cos(z*.58)+.049*Math.sin(x*3.36+z*4.6))-.127)
}

function verge(kit){
  const {mat:m,group,box,rod,rand,wall}=kit
  function fence(x,z,yaw,length){
    group(x,0,z,yaw,()=>{
      for(const y of [.46,1.291])box(m.wood,0x70665b,0,y,0,length,.167,.125)
      const posts=Math.ceil(length/2.4)
      for(let j=0;j<=posts;j++)box(m.wood,0xaf9480,(j/posts-.5)*length,.747,.087,.156,1.66,.166,rand(-.038,.031))
      const planks=Math.ceil(length/.213)
      for(let j=0;j<planks;j++){
        if(rand()<.247)continue
        const h=rand(1.39,1.978)*(.73+.27*Math.max(-.68,Math.sin(j*.376)+.11*Math.sin(j*.739)))
        box(m.wood,rand()<.26?0x77645a:0xb8a18a,((j+.5)/planks-.5)*length,h*.5,.139,.196,h,.086,rand(-.137,.147))
      }
      wall(0,0,length,.183,1.92)
    })
  }
  for(const side of [-1,1]){
    fence(side*21.147,0,-side*rightAngle,50.4)
    fence(side*14.11,-25.074,0,14.05)
  }
  for(const side of [-1,1]){
    group(side*4.147,0,25.106,side*.017,()=>{
      const end=16.994
      box(m.metal,0x80756a,end*side*.5,.612,0,end,.313,.144)
      for(const y of [.526,.698])box(m.metal,0xa6988a,end*side*.5,y,-.087,end,.061,.074)
      for(let j=0;j<end;j+=1.75)rod(m.paint,0x796958,[side*j,0,.119],[side*j,.913,.118],.088)
      wall(end*side*.5,0,end,.213,.764)
    })
  }
}

// Irregular rings follow a bent centerline. Unlike camera-facing cards,
// snapped boughs retain their depth and silhouettes under the moving torch.
function deadwood(kit){
  const {rand,mat:m,emit}=kit
  const points=[],uv=[],indices=[]
  const v=new T.Vector3(),axis=new T.Vector3(),u=new T.Vector3(),w=new T.Vector3()
  const vertical=new T.Vector3(0,1,0),horizontal=new T.Vector3(1,0,0)
  function limb(path,radii,steps,split=false){
    const start=rand(0,1),angle=rand(0,6.283)
    axis.subVectors(path.at(-1),path[0]).normalize()
    u.crossVectors(axis,Math.abs(axis.y)>.84?horizontal:vertical).normalize()
    w.crossVectors(axis,u)
    let height=0
    for(let j=0;j<path.length;j++){
      if(j)height+=path[j].distanceTo(path[j-1])
      for(let k=0;k<=steps;k++){
        const a=(k%steps)*2*Math.PI/steps+angle
        const r=radii[j]*(1+.078*Math.sin(a*7)+.056*Math.sin(a*3+j))
        v.copy(path[j]).addScaledVector(u,r*Math.cos(a)).addScaledVector(w,r*Math.sin(a))
        if(split&&j===path.length-1)v.y+=r*(Math.sin(a*5)+Math.cos(a)*1.37)
        points.push(v.x,v.y,v.z)
        uv.push(k/steps*Math.max(.28,radii[0]*3.74),start+height*.513)
        if(j&&k){
          const i=points.length/3-1
          indices.push(i-steps-2,i-steps-1,i,i-steps-2,i,i-1)
        }
      }
    }
    if(split){
      const cap=points.length/3-steps-1
      for(let j=1;j<steps-1;j++)indices.push(cap,cap+j,cap+j+1)
    }
  }
  function tree(x,y,z,h,r,detailed){
    const driftX=rand(-.126,.093)*h,driftZ=rand(-.102,.116)*h
    const split=rand()<.57
    const origin=new T.Vector3(x,y-.153,z)
    const at=t=>origin.clone().add(new T.Vector3(driftX*t**1.61,h*t,driftZ*t**1.61))
    const crown=split?.315:.074
    limb([origin,at(.061),at(.375),at(.727),at(1)],[1.61*r,r,.79*r,r*.54,r*crown],detailed?10:6,split)
    const count=Math.floor(rand(4,detailed?17:10))
    for(let j=0;j<count;j++){
      const t=rand(.199,.974),angle=j*2.4+driftX
      const length=rand(.375,1.18)*(1.12-t*.41)*Math.min(1,h*.173)*(j%3?.76:2.36)
      const base=at(t)
      const radius=r*rand(.088,.264)
      const dx=Math.cos(angle)*length,dz=Math.sin(angle)*length
      const elbow=base.clone().add(new T.Vector3(dx*.43,length*rand(-.07,.39),dz*.45))
      const end=base.clone().add(new T.Vector3(dx,length*rand(-.33,.83),dz))
      limb([base,elbow,end],[radius,.62*radius,.028*radius],detailed?5:3)
      if(length>.91){
        const fork=elbow.clone().add(new T.Vector3(dx*.369-dz*.27,rand(.19,.458)*length,dz*.338+dx*.25))
        limb([elbow,fork],[radius*.561,.0024],3)
      }
    }
    if(detailed)for(let i=0;i<6;i++){
      const angle=i*1.047+rand(-.31,.34)
      const dx=Math.cos(angle)*r,dz=Math.sin(angle)*r
      limb([at(.526/h),new T.Vector3(x+dx*1.57,y+.044,z+dz*1.57),
        new T.Vector3(x+dx*3.82,y-.043,z+dz*3.82)],[r*.673,r*.47,.009],5)
    }
  }
  function flush(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(points,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(indices)
    g.computeVertexNormals()
    emit(g,m.bark,0xaea9a6,new T.Matrix4())
  }
  return {tree,flush}
}

export function treeline(kit){
  const {rand,obstacle,shadow,mat:m,emit}=kit
  const g=new T.PlaneGeometry(82,90,89,97).rotateX(-rightAngle)
  const pos=g.attributes.position
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i)
    pos.setY(i,embankment(x,z)+rand(-.13,.067))
  }
  g.computeVertexNormals()
  emit(g,m.rubble,0x746c65,new T.Matrix4())
  const trunks=deadwood(kit)
  const proxies=[]
  for(let j=0;j<162;j++){
    const horiz=j%4<2,side=j%2?1:-1
    const x=horiz?rand(-35,35):side*rand(21.625,36.2)
    const z=horiz?side*rand(26.25,42):rand(-30,30)
    const h=rand(6.42,22.9),r=rand(.112,.323)
    trunks.tree(x,embankment(x,z),z,h,r,false)
    if(Math.max(Math.abs(z),Math.abs(x))<30)proxies.push([x,z,r,h/16])
  }
  for(const [x,z,h,r] of [
    [-5.69,20.08,10.836,.317],[5.68,18.783,4.227,.25],
    [12.816,21.264,9.96,.27],[-19.387,18.396,13.26,.332],
    [-19.62,6.641,6.389,.222],[-19.676,-.627,4.67,.222],
    [14.61,-6.841,13.86,.275],[18.86,8.326,9.31,.363],
    [19.975,-19.985,9.39,.278],[-6.108,-5.728,7.66,.225],
    [-9.68,-22.906,13.92,.24],[5.935,-8.066,5.144,.21]
  ]){
    const y=height(x,z)
    trunks.tree(x,y,z,h,r,true)
    obstacle(x,z,r*1.115,h)
    shadow(x,z,7.611*r,6.615*r,y+.014)
    proxies.push([x,z,r,h/16])
  }
  trunks.flush()
  verge(kit)
  return proxies
}

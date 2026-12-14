import * as T from 'three'
import {fern,foliage} from '../woodland.js'
import {halfTurn,rightAngle} from './kit.js'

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
        if(rand()<.07)continue
        const h=rand(1.697,1.953)*(rand()<.12?.667:1)
        box(m.wood,rand()<.26?0x77645a:0xb8a18a,((j+.5)/planks-.5)*length,h*.5,.139,.196,h,.086,rand(-.033,.027))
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

// Lightweight needle sprays for the distant forest, using the same scanned
// branch cards as the full-detail trail trees.
function pine(rand){
  const p=[],uv=[],c=[],index=[]
  for(let j=0;j<45;j++){
    const t=(j+.3)/45
    const theta=j*2.4+rand(-.3,.3),dx=Math.cos(theta),dz=Math.sin(theta)
    const reach=rand(2.5,4.375)*Math.pow(1-t,.68),h=t*13+rand(1.559,2.865)
    const width=reach*rand(.24,.493)
    const shade=rand(.586,1.175)
    const tile=j%2?[85,111,96,108]:[180,7,88,99]
    for(let k=0;k<=2;k++){
      const f=k/2
      for(const side of [-1,1]){
        const offset=side*width*(k===2?.754:1)
        const x=dx*reach*f+dz*offset,z=dz*reach*f-dx*offset
        const y=h+f*reach*(t*.89-.56+.27*f)+side*width*Math.sin(theta*3.73)*.557
        p.push(x,y,z)
        uv.push((tile[0]+(side+1)*tile[2]/2)/280,1-(tile[1]+tile[3]*(1-f))/280)
        const light=shade*(.589+.61*f)
        c.push(light*.8,light,light*.813)
      }
      if(k){
        const i=p.length/3-1
        index.push(i-3,i-2,i,i-3,i,i-1)
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('color',new T.Float32BufferAttribute(c,3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

export async function treeline(kit){
  const {scene,mat:m,rand,rod}=kit
  const loader=new T.TextureLoader()
  const [needles,leaves,ground]=await Promise.all([
    foliage(loader,'fir_tree_01_twig'),foliage(loader,'fern_02'),loader.loadAsync('./forest_leaves_03_diff_1k.jpg')
  ])
  ground.colorSpace=T.SRGBColorSpace
  ground.wrapS=ground.wrapT=T.RepeatWrapping
  needles.color.set(0x959679);leaves.color.set(0x9b8f65)
  const g=new T.PlaneGeometry(82,90,117,130).rotateX(-rightAngle)
  const pos=g.attributes.position
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i)
    pos.setY(i,embankment(x,z))
    g.attributes.uv.setXY(i,x/2.71,z/2.71)
  }
  g.computeVertexNormals()
  const hill=new T.Mesh(g,new T.MeshLambertMaterial({map:ground,color:0x968a75}))
  hill.name='embankment'
  hill.receiveShadow=true
  scene.add(hill)
  const trees=[],shrubs=[],proxies=[]
  const obj=new T.Object3D()
  function pose(x,y,z,s,h){
    obj.position.set(x,y,z)
    obj.scale.set(s,h,s)
    obj.rotation.set(0,rand(0,2*halfTurn),0)
    obj.updateMatrix()
    return obj.matrix.clone()
  }
  for(let j=0;j<185;j++){
    const horiz=j%4<2,d=j%2?1:-1
    const x=horiz?rand(-29,29):d*rand(21.95,33)
    const z=horiz?d*rand(28,42):rand(-31,31)
    const scale=rand(.459,1.397)
    const y=embankment(x,z)
    rod(m.wood,0x6a5645,[x,y-.12,z],[x,y+14.82*scale,z],.267*scale,.036,6)
    trees.push(pose(x,y,z,scale,scale))
    proxies.push([x,z,.317*scale,scale])
  }
  for(let j=0;j<219;j++){
    const x=rand(-18,14),z=rand(-28,26),s=rand(.37,1.239)
    if(Math.abs(x)>5.27&&Math.abs(z)>23.57)shrubs.push(pose(x,Math.max(0,embankment(x,z))-.027,z,s,s))
  }
  for(let j=0;j<141;j++){
    const x=rand(20.2,23.13)*(j%2?1:-1),z=rand(-25,25),s=rand(.45,1.38)
    shrubs.push(pose(x,Math.max(0,embankment(x,z))-.04,z,s,s))
  }
  for(const [geo,mat,poses] of [[pine(rand),needles,trees],[fern(rand),leaves,shrubs]]){
    const batch=new T.InstancedMesh(geo,mat,poses.length)
    batch.name=mat===needles?'pines':'fern'
    poses.forEach((p,i)=>batch.setMatrixAt(i,p))
    batch.castShadow=batch.receiveShadow=true
    scene.add(batch)
  }
  verge(kit)
  return proxies
}

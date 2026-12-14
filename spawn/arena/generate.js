// Runs in a browser under Vite. Build the actual game level once so the
// portable mesh, collision boundaries and item coordinates cannot drift.
import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {mistNoise} from '../../shared/arena/weather.js'
import {createTown} from '../../shared/arena/town.js'
import {sidewalks} from '../../shared/arena/town/road.js'

function layoutFor(level){
  const {bounds,spawn,spawnPoints,rooftops,landmarks,lights}=level
  const walls=level.walls.filter(([a,b,c,d])=>c>bounds[0]&&d>bounds[1]&&a<bounds[2]&&b<bounds[3])
  const obstacles=level.obstacles.filter(([x,z,r])=>Math.abs(x)<bounds[2]+r&&Math.abs(z)<bounds[3]+r)
    .map(([x,z,r,h])=>[x,z,r,h??5])
  const pickups=level.pickups.map(p=>({...p,floorY:level.height(p.x,p.z)}))
  const floors=sidewalks.map(([side,a,b])=>[side<0?-13.97:3.94,a,side<0?-3.94:13.97,b,.128])
  floors.push([-17.5,5,-12.3,15,.07])
  const layout={bounds,spawn,spawnPoints,pickups,obstacles,walls,floors,rooftops,landmarks,lights}
  return JSON.parse(JSON.stringify(layout,(k,v)=>typeof v==='number'?Math.round(v*10000)/10000:v))
}

// Preserve the original soft contact footprints without passing transparent
// meshes to the native importer. One ellipse per batched shadow quad.
function contactsFor(mesh){
  const p=mesh.geometry.attributes.position,contacts=[]
  for(let i=0;i<p.count;i+=4){
    const x=(p.getX(i)+p.getX(i+3))*.5,z=(p.getZ(i)+p.getZ(i+3))*.5
    if(Math.abs(x)>25 || Math.abs(z)>29 || p.getY(i)>.2)continue
    const dx=p.getX(i+1)-p.getX(i),dz=p.getZ(i+1)-p.getZ(i)
    const u=Math.hypot(dx,dz)*.5,v=Math.hypot(p.getX(i+2)-p.getX(i),p.getZ(i+2)-p.getZ(i))*.5
    contacts.push([x,z,u,v,Math.atan2(dz,dx)].map(n=>Math.round(n*1000)/1000))
  }
  return contacts
}

function pixelMap(texture,size){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  const g=canvas.getContext('2d')
  g.drawImage(texture.image,0,0,size,size)
  return {canvas,g,image:g.getImageData(0,0,size,size)}
}

// Translate the enamel wear shader to a standard base-color map.
function portabilityMap(material){
  const {canvas,g,image}=pixelMap(material.map,1024)
  const data=image.data
  for(let i=0;i<data.length;i+=4){
    const rust=T.MathUtils.smoothstep(data[i+1]/255,.13,.356)
    const enamel=.812+.188*data[i]/255
    for(let j=0;j<3;j++)data[i+j]=Math.round(T.MathUtils.lerp(data[i+j],enamel*255,rust))
  }
  g.putImageData(image,0,0)
  const map=new T.CanvasTexture(canvas)
  map.wrapS=material.map.wrapS
  map.wrapT=material.map.wrapT
  map.colorSpace=T.SRGBColorSpace
  return map
}

function litColors(object,lamps){
  const g=object.geometry
  const {position,normal,color}=g.attributes
  if(!color)return
  const out=new Uint8Array(position.count*4)
  const staticLit=object.name!=='litSign'
  const p=new T.Vector3(),n=new T.Vector3(),d=new T.Vector3(),rgb=new T.Color(),bounce=new T.Color()
  for(let i=0;i<position.count;i++){
    rgb.fromBufferAttribute(color,i)
    if(staticLit){
      p.fromBufferAttribute(position,i)
      n.fromBufferAttribute(normal,i)
      bounce.setRGB(.9,.97,1.04)
      for(const light of lamps){
        d.subVectors(light.p,p)
        const l2=d.lengthSq()
        if(l2>light.range**2)continue
        const angular=Math.max(0,d.dot(n)/Math.sqrt(l2+.01))
        const gain=.44*light.power*(.18+.82*angular)*(1-l2/light.range**2)**2/(l2+.61)
        bounce.r+=light.c.r*gain
        bounce.g+=light.c.g*gain
        bounce.b+=light.c.b*gain
      }
      rgb.multiply(bounce).addScalar(.003)
    }
    out[4*i]=Math.round(255*Math.min(1,rgb.r))
    out[4*i+1]=Math.round(255*Math.min(1,rgb.g))
    out[4*i+2]=Math.round(255*Math.min(1,rgb.b))
    out[4*i+3]=255
  }
  g.setAttribute('color',new T.BufferAttribute(out,4,true))
}

// The native material path shades unlit vertex colors as diffuse paint.
// A small palette texture preserves each lamp's actual emission instead.
function emissiveFixtures(mesh){
  const g=mesh.geometry,color=g.attributes.color
  const palette=new Map(),uv=new Float32Array(color.count*2)
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=128
  const brush=canvas.getContext('2d'),tone=new T.Color()
  for(let i=0;i<color.count;i++){
    const hex=tone.fromBufferAttribute(color,i).getHexString()
    if(!palette.has(hex)){
      const id=palette.size
      if(id>=64)throw new Error('Too many lamp colors')
      palette.set(hex,id)
      brush.fillStyle='#'+hex
      brush.fillRect((id%8)*16,Math.floor(id/8)*16,16,16)
    }
    const id=palette.get(hex)
    uv[2*i]=(id%8+.5)/8
    uv[2*i+1]=1-(Math.floor(id/8)+.5)/8
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.minFilter=map.magFilter=T.NearestFilter
  g.setAttribute('uv',new T.BufferAttribute(uv,2))
  g.deleteAttribute('color')
  mesh.material=new T.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,roughness:.55})
  mesh.material.name='fixtures'
}

// Bake cool skylight, pools around practical lamps and spatially varying
// roughness. Keep the 1k asphalt normal texture at its own 2.4 m UV scale.
function wetPavement(mesh,lamps){
  const g=mesh.geometry,m=mesh.material
  const {position}=g.attributes,uv=new Float32Array(position.count*2)
  for(let i=0;i<position.count;i++){
    uv[2*i]=.5+position.getX(i)/65
    uv[2*i+1]=.5-position.getZ(i)/79
  }
  g.setAttribute('uv1',new T.BufferAttribute(uv,2))
  const n=2048,rgb=new T.Color()
  const glow=pixelMap(m.map,n),rough=pixelMap(m.map,n)
  const color=glow.image.data,surface=rough.image.data
  const grit=pixelMap(m.normalMap,256).image.data
  const noise=mistNoise()
  const field=noise.image.data,k=noise.image.width
  const index=(x,size)=>Math.floor((x-Math.floor(x))*size)
  const sample=(x,z)=>field[index(x,k)+k*index(z,k)]/255
  for(let i=0;i<n*n;i++){
    const x=((i%n+.5)/n-.5)*65,z=((Math.floor(i/n)+.5)/n-.5)*79
    const grain=grit[4*(index(x/2.4,256)+256*index(z/2.4,256))]/255-.5
    const water=sample(.069*x,.069*z)+grain*.36
    const wet=T.MathUtils.smoothstep(water,.427,.585)
    const sky=(.003+wet*.010+sample(x*.012,z*.012)*.004)*Math.max(.1,1+grain*1.32)
    let r=sky*.55,g=sky*.76,b=sky*1.1
    for(const light of lamps){
      const dx=light.x-x,dz=light.z-z
      const d2=dx*dx+dz*dz+light.y*light.y
      if(d2>=light.range**2)continue
      const spec=wet*(1+grain*6)**2/(1+.95*dx*dx+.58*dz*dz)
      const gain=(.009+.022*spec)*light.power*(1-d2/light.range**2)**2/(.44+d2)
      r+=gain*light.c.r
      g+=gain*light.c.g
      b+=gain*light.c.b
    }
    color[i*4]=255*rgb.setRGB(r,g,b).convertLinearToSRGB().r
    color[i*4+1]=255*rgb.g
    color[i*4+2]=255*rgb.b
    surface[i*4]=255
    surface[i*4+1]=255*(.77-.415*wet+grain*.19)
    surface[i*4+2]=0
  }
  noise.dispose()
  function texture({canvas,g,image},color){
    g.putImageData(image,0,0)
    const map=new T.CanvasTexture(canvas)
    map.channel=1
    if(color)map.colorSpace=T.SRGBColorSpace
    map.userData.mimeType='image/jpeg'
    return map
  }
  m.color.setHex(0xabbcc5)
  m.emissive.setHex(0xffffff)
  m.emissiveMap=texture(glow,true)
  m.roughness=1
  m.metalnessMap=m.roughnessMap=texture(rough,false)
}

function roadPaint(group){
  const positions=[],indices=[],colors=[]
  function strip(x,z,w,d,color){
    const base=positions.length/3
    const c=new T.Color(color)
    for(const [a,b] of [[-1,-1],[-1,1],[1,1],[1,-1]]){
      positions.push(x+w*a*.5,.008,z+d*b*.5)
      colors.push(c.r,c.g,c.b)
    }
    indices.push(base,base+1,base+2,base,base+2,base+3)
  }
  for(const s of [-1,1]){
    for(const [a,b] of [[-20.14,-6.81],[-2.56,25.84]]){
      strip(.113*s,(a+b)/2,.087,b-a,0x9a7844)
      strip(3.498*s,(a+b)/2,.109,b-a,0x8c8677)
    }
    for(let x=-3.15;x<=3.22;x+=.65)strip(x,-4.665+2.81*s,.28,.97,0x878473)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true}))
  mesh.name='road markings'
  group.add(mesh)
}

export async function exportArena(){
  const scene=new T.Scene()
  const sun=new T.DirectionalLight(0xd7e4ff,.19)
  sun.position.set(26,32,-49)
  scene.add(sun)
  const world=await createTown({scene,camera:new T.PerspectiveCamera()})
  const layout=layoutFor(world)
  const lamps=layout.lights.map(l=>({...l,c:new T.Color(l.color),p:new T.Vector3(l.x,l.y,l.z)}))
  const group=new T.Group()
  group.name='Hollow Creek'
  for(const mesh of [...scene.children]){
    if(!mesh.isMesh||mesh.isReflector||mesh.material.isShaderMaterial)continue
    // Alpha-blended contact cards render as opaque cutouts in the native
    // importer. Let its lamp and surface shading handle contact instead.
    if(mesh.name==='shadow'){
      layout.contacts=contactsFor(mesh)
      continue
    }
    if(mesh.name==='glow')emissiveFixtures(mesh)
    const material=mesh.material
    if(mesh.name==='paint')material.map=portabilityMap(material)
    for(const t of [material.map,material.normalMap]){
      if(t&&mesh.name!=='glow')t.userData.mimeType='image/jpeg'
    }
    if(mesh.name==='asphalt')wetPavement(mesh,lamps)
    if(mesh.name==='glass')material.emissive.setHex(0x101a25)
    litColors(mesh,lamps)
    if(!material.map)mesh.geometry.deleteAttribute('uv')
    group.add(mesh)
  }
  roadPaint(group)
  const {min,max}=new T.Box3().setFromObject(group,true)
  layout.modelBounds=[min,max]
  const exporter=new GLTFExporter()
  const glb=await exporter.parseAsync(group,{binary:true,onlyVisible:true,trs:true})
  world.dispose()
  return {layout,glb}
}

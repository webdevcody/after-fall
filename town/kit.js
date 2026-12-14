import * as T from 'three'

export const halfTurn=Math.PI, rightAngle=halfTurn/2
export const steel=0x777974, coal=0x252628, cream=0xece2b6, vermilion=0xb22c20, ochre=0xe0a836, teal=0x35645d
const v=(x,y,z)=>new T.Vector3(x,y,z)
const up=v(0,1,0)
const position=new T.Vector3(),normal=new T.Vector3(),nmat=new T.Matrix3()
const cube=new T.BoxGeometry(),quad=new T.PlaneGeometry(),cylinders=new Map()

export function canvasTexture(w,h,draw){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  draw(canvas.getContext('2d'),w,h)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  return map
}

async function makeMaterials(atlas){
  const loader=new T.TextureLoader()
  async function surface(path,meters,roughness=.63){
    const [map,normalMap]=await Promise.all(['diff','nor_gl'].map(kind=>loader.loadAsync('./'+path+'_'+kind+'_1k.jpg')))
    for(const t of [map,normalMap]){
      t.wrapS=t.wrapT=T.RepeatWrapping
      t.anisotropy=4
    }
    map.colorSpace=T.SRGBColorSpace
    const mat=new T.MeshStandardMaterial({map,normalMap,roughness,vertexColors:true})
    mat.userData.meters=meters
    return mat
  }
  const [asphalt,brick,concrete,floor,wood,paint,bark,rubble]=await Promise.all([
    surface('town/worn_asphalt',2.4,.54),surface('town/brick_wall_02',2.1),
    surface('concrete',3.9),surface('concrete_floor_damaged_01',2.8),
    surface('rough_wood',1.8),surface('rusty_metal_03',1.65,.45),
    surface('town/knotted_pine_bark',1.34,.84),surface('town/rubble',2.21,.83)
  ])
  bark.normalScale.setScalar(1.25)
  rubble.normalScale.setScalar(.733)
  // Use rust density, not the yellow pigment baked into the source photo,
  // to break through the different colors of enamel.
  paint.normalScale.setScalar(.55)
  paint.metalness=.22
  paint.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>','').replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 patina=texture2D(map,vMapUv).rgb;
      float chip=1.-smoothstep(.021,.105,patina.g);
      diffuseColor.rgb=mix(diffuseColor.rgb*(.73+.64*patina.r),patina*vec3(.78,.66,.59),chip*.91);
    `)
  }
  // Reuse an unrelated material as a large-scale stain mask. The vertical
  // projection follows masonry joints while darkening old water streaks.
  brick.onBeforeCompile=s=>{
    s.uniforms.deposit={value:rubble.map}
    s.fragmentShader='uniform sampler2D deposit;\n'+s.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      float stain=texture2D(deposit,vMapUv*vec2(.74,.241)).r;
      float soot=texture2D(deposit,vMapUv*.32).r;
      diffuseColor.rgb*=.38+.69*smoothstep(.128,.422,stain*.57+soot*.43);
    `)
  }
  const glass=new T.MeshStandardMaterial({vertexColors:true,roughness:.517,metalness:.075})
  glass.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 reflected=inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix);
      float sheen=.003+.047*pow(1.-saturate(dot(normal,geometryViewDir)),3.);
      outgoingLight=diffuseColor.rgb*.068+outgoingLight*.174+
        vec3(.5,.68,.74)*sheen*smoothstep(-.19,.3,reflected.y);
      #include <opaque_fragment>
    `)
  }
  const flat=new T.MeshStandardMaterial({vertexColors:true,roughness:.67})
  const metal=new T.MeshStandardMaterial({vertexColors:true,roughness:.31,metalness:.48})
  const sign=new T.MeshStandardMaterial({vertexColors:true,map:atlas,roughness:.59})
  const litSign=new T.MeshStandardMaterial({vertexColors:true,map:atlas,emissiveMap:atlas,emissive:0xffe5c1,emissiveIntensity:.34,roughness:.56})
  const glow=new T.MeshBasicMaterial({vertexColors:true})
  const shadow=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,map:canvasTexture(128,128,g=>{
    const gradient=g.createRadialGradient(64,64,4,64,64,64)
    for(const [k,a] of [[0,.9],[.48,.65],[.78,.23],[1,0]])gradient.addColorStop(k,'rgba(0,0,0,'+a+')')
    g.fillStyle=gradient;g.fillRect(0,0,128,128)
  })})
  return {asphalt,brick,concrete,floor,wood,paint,bark,rubble,glass,flat,metal,sign,litSign,glow,shadow}
}

// Build into indexed arrays by material. Even the nails, shop stock, wheels,
// and aerial cables share draw calls. Distances and UVs are in meters.
export async function townKit(scene){
  const atlas=canvasTexture(2048,2048,()=>{})
  const mat=await makeMaterials(atlas)
  for(const [name,material] of Object.entries(mat))material.name=name
  const bins=new Map(),signs=new Map(),obstacles=[],walls=[],boxes=[]
  const landmarks=[]
  let seed=7249
  function rand(lo=0,hi=1){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return lo+(hi-lo)*seed/4294967296
  }
  let basis=new T.Matrix4()
  const transform=(x,y,z,yaw=0,pitch=0,roll=0)=>new T.Matrix4().makeRotationFromEuler(new T.Euler(pitch,yaw,roll,'YXZ')).setPosition(x,y,z)
  function group(x,y,z,yaw,build,pitch=0,roll=0){
    const parent=basis
    basis=parent.clone().multiply(transform(x,y,z,yaw,pitch,roll))
    build()
    basis=parent
  }
  function emit(g,m,tint,local,tile){
    const matrix=new T.Matrix4().multiplyMatrices(basis,local)
    nmat.getNormalMatrix(matrix)
    const source=g.attributes,color=new T.Color(tint)
    if(!bins.has(m))bins.set(m,{p:[],n:[],c:[],uv:[],indices:[]})
    const {p,n,c,uv,indices}=bins.get(m),base=p.length/3
    const span=m.userData.meters
    for(let i=0;i<source.position.count;i++){
      position.fromBufferAttribute(source.position,i).applyMatrix4(matrix)
      normal.fromBufferAttribute(source.normal,i).applyMatrix3(nmat).normalize()
      p.push(position.x,position.y,position.z)
      n.push(normal.x,normal.y,normal.z)
      const dark=span?1-.44*Math.max(0,1-Math.abs(position.y)*1.59):1
      c.push(color.r*dark,color.g*dark,color.b*dark)
      if(span&&m!==mat.bark){
        const {x,y,z}=position
        if(Math.abs(normal.y)>.7)uv.push(x/span,-z/span)
        else uv.push((Math.abs(normal.x)>.7?z:x)/span,y/span)
      }else{
        const s=source.uv.getX(i),t=source.uv.getY(i)
        if(tile===undefined)uv.push(s,t)
        else uv.push(((tile%4)*512+2+s*508)/2048,1-(Math.floor(tile/4)*256+254-t*252)/2048)
      }
    }
    if(g.index)for(const index of g.index.array)indices.push(base+index)
    else for(let i=0;i<source.position.count;i++)indices.push(base+i)
  }
  function box(m,tint,x,y,z,w,h,d,roll=0,pitch=0){
    emit(cube,m,tint,transform(x,y,z,0,pitch,roll).scale(v(w,h,d)))
  }
  function rod(m,tint,a,b,r,top=r,sides=10){
    const p=v(...a),q=v(...b),axis=q.clone().sub(p),key=sides+':'+top/r
    if(!cylinders.has(key))cylinders.set(key,new T.CylinderGeometry(top/r,1,1,sides))
    const matrix=new T.Matrix4().compose(p.lerp(q,.5),new T.Quaternion().setFromUnitVectors(up,axis.clone().normalize()),v(r,axis.length(),r))
    emit(cylinders.get(key),m,tint,matrix)
  }
  function cable(m,tint,points,r,sides=6){
    const curve=new T.CatmullRomCurve3(points.map(p=>v(...p)))
    emit(new T.TubeGeometry(curve,points.length*3,r,sides,false),m,tint,new T.Matrix4())
  }
  function shadow(x,z,w,d,y=.009){
    emit(quad,mat.shadow,0,transform(x,y,z,0,-rightAngle).scale(v(w,d,1)))
  }
  function sign(id,draw){
    const tile=signs.size
    if(tile===32)throw new Error('Town signage atlas full')
    signs.set(id,tile)
    const g=atlas.image.getContext('2d')
    g.save()
    g.translate((tile%4)*512,Math.floor(tile/4)*256)
    g.beginPath();g.rect(0,0,512,256);g.clip()
    draw(g)
    for(let j=0;j<580;j++){
      const x=rand(0,512),y=rand(0,256),edge=Math.min(x,y,512-x,256-y)
      const size=rand()**3*(edge<14?14:4)
      g.fillStyle=j%3?'#491e0b':'#2b2019'
      g.globalAlpha=rand(.17,.9)
      g.fillRect(x,y,size*1.22,size)
      g.globalAlpha=.095
      g.fillRect(x,y,size*.85,rand(0,57))
    }
    g.restore()
    atlas.needsUpdate=true
  }
  function label(id,x,y,z,w,h,lit=false,roll=0,pitch=0){
    if(!signs.has(id))throw new Error('Unknown sign '+id)
    if(['price','market','diner','feed','pharmacy','town','shelter','tank','lockdown','yard','triage','transit'].includes(id)){
      const at=v(x,y,z).applyMatrix4(basis)
      if(!landmarks.some(p=>p.name===id&&Math.hypot(p.x-at.x,p.z-at.z)<2)){
        landmarks.push({name:id,x:at.x,y:at.y,z:at.z})
      }
    }
    emit(quad,lit?mat.litSign:mat.sign,0xffffff,transform(x,y,z,0,pitch,roll).scale(v(w,h,1)),signs.get(id))
  }
  function obstacle(x,z,r,h){
    const p=v(x,0,z).applyMatrix4(basis)
    obstacles.push([p.x,p.z,r,h])
  }
  function volume(x,y,z,w,h,d,solid=false){
    const bb=new T.Box3().setFromCenterAndSize(v(x,y,z),v(w,h,d)).applyMatrix4(basis)
    const {min,max}=bb
    boxes.push([min.x,min.y,min.z,max.x,max.y,max.z])
    if(solid)walls.push([min.x,min.z,max.x,max.z,max.y])
  }
  function wall(x,z,w,d,h=3){
    volume(x,h/2,z,w,h,d,true)
  }
  function flush(){
    for(const [m,{p,n,c,uv,indices}] of bins){
      const geo=new T.BufferGeometry()
      for(const [key,data,count] of [['position',p,3],['normal',n,3],['color',c,3],['uv',uv,2]])
        geo.setAttribute(key,new T.Float32BufferAttribute(data,count))
      geo.setIndex(indices)
      const mesh=new T.Mesh(geo,m)
      mesh.name=m.name
      mesh.castShadow=!m.isMeshBasicMaterial&&m!==mat.sign&&m!==mat.litSign
      mesh.receiveShadow=true
      scene.add(mesh)
    }
    bins.clear()
  }
  const halo=canvasTexture(128,128,g=>{
    const ramp=g.createRadialGradient(64,64,0,64,64,64)
    for(const [t,a] of [[0,.95],[.05,.42],[.24,.19],[.58,.04],[1,0]])ramp.addColorStop(t,'rgba(255,255,255,'+a+')')
    g.fillStyle=ramp;g.fillRect(0,0,128,128)
  })
  const lamps=[]
  function light(x,y,z,color,power,range,radius,mode='steady',beam=0){
    const sprite=new T.Sprite(new T.SpriteMaterial({map:halo,color,opacity:.75,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
    sprite.position.set(x,y,z).applyMatrix4(basis)
    sprite.scale.setScalar(radius)
    scene.add(sprite)
    lamps.push({sprite,power,range,mode,beam})
  }
  const slots=Array.from({length:5},()=>new T.PointLight(0xffffff,0,5,1.9))
  scene.add(...slots)
  function updateLamps(camera,t){
    const p=camera.position
    for(const lamp of lamps){
      const {sprite,mode,power,range}=lamp
      const d=sprite.position.distanceTo(p)
      const blink=mode==='beacon'?.2+.8*Math.pow(.5+.5*Math.sin(t*3.8),3):
        mode==='fault'&&Math.sin(t*3.48)+Math.cos(t*7.9)>1.51?.13+.62*Math.max(0,Math.sin(t*71)):1
      lamp.level=blink*power
      sprite.material.opacity=.665*blink*T.MathUtils.smoothstep(d,.3,1.4)*(1-T.MathUtils.smoothstep(d,15,36))
      lamp.distance=d-range*.5
    }
    lamps.sort((a,b)=>a.distance-b.distance)
    for(let i=0;i<slots.length;i++){
      const o=slots[i],l=lamps[i]
      if(!l){o.intensity=0;continue}
      o.position.copy(l.sprite.position)
      o.color.copy(l.sprite.material.color)
      o.distance=l.range
      const end=lamps[slots.length]?.distance??60
      o.intensity=l.level*(1-T.MathUtils.smoothstep(l.distance,end-3,end))
    }
  }
  return {scene,mat,rand,group,emit,box,rod,cable,shadow,sign,label,obstacle,volume,wall,flush,light,updateLamps,obstacles,walls,boxes,landmarks,lamps}
}

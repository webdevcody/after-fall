import * as T from 'three'
import {fragments} from './fragments.js'

// Make a broken wet edge and scattered droplets once. Transparent pixels retain
// the neighbouring colour, so minification never leaves a pale outline.
function stainMap() {
  const n = 192, bytes = new Uint8Array(n*n*4)
  let seed = 17491
  const rand = () => (seed = seed*16807 % 2147483647) / 2147483647
  function paint(i, radius) {
    const alpha = T.MathUtils.clamp(1.05 - radius ** 5, 0, 1)
    const red = 190 + 48*rand() + 14*radius
    bytes.set([red, 22, 15, 255*alpha], i*4)
  }
  for(let j=0; j<n; j++) for(let i=0; i<n; i++) {
    const x = (i-n/2)/n, y = (j-n/2)/n
    const angle = Math.atan2(y,x)
    const edge = .24 + .032*Math.sin(5*angle) + .023*Math.sin(9*angle+1.5)
      + .018*Math.cos(20*angle) + .006*Math.cos(41*angle) + .02*rand()
    paint(i+j*n, Math.hypot(x,y) / edge)
  }
  for(let k=0; k<160; k++) {
    const angle = rand()*Math.PI*2, d = n*(.2 + .24*rand())
    const x = Math.round(n/2 + d*Math.sin(angle)), y = Math.round(n/2 + d*Math.cos(angle))
    const size = .6 + 5*rand()**5
    for(let j=-6; j<=6; j++) for(let i=-6; i<=6; i++) {
      const radius = Math.hypot(i,j)/size
      if(radius<1) paint((j+y)*n+i+x, radius)
    }
  }
  const map = new T.DataTexture(bytes,n,n)
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

// Batch all the contact shadows and all the stains in two draw calls. Use the
// level's terrain sampler so the decals follow the trail over slopes and dips.
function patches(parent, count, material, segments, height, shadow) {
  const geometry = new T.BufferGeometry()
  const stride = segments+1, vertices = stride*stride
  const pos = new T.BufferAttribute(new Float32Array(count*vertices*3),3).setUsage(T.DynamicDrawUsage)
  const normal = new T.BufferAttribute(new Float32Array(count*vertices*3),3)
  const color = new T.BufferAttribute(new Float32Array(count*vertices*4),4)
  const uv = new T.BufferAttribute(new Float32Array(count*vertices*2),2)
  const indices = []
  for(let k=0; k<count; k++) for(let j=0; j<=segments; j++) for(let i=0; i<=segments; i++) {
    const q = k*vertices + j*stride + i, u = i/segments, v = j/segments
    uv.setXY(q,u,v)
    normal.setXYZ(q,0,1,0)
    const alpha = shadow ? Math.max(0,1-4*((u-.5)**2 + (v-.5)**2))**2 : 1
    color.setXYZW(q,1,1,1,alpha)
    if(i<segments && j<segments) indices.push(q,q+stride,q+1,q+1,q+stride,q+stride+1)
  }
  geometry.setAttribute('position',pos)
  geometry.setAttribute('normal',normal)
  geometry.setAttribute('uv',uv)
  geometry.setAttribute('color',color)
  geometry.setIndex(indices)
  const mesh = new T.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  mesh.renderOrder = shadow ? 2 : 1
  parent.add(mesh)
  mesh.visible = false
  const life=shadow?null:new Float32Array(count)
  function draw(index, x,z, angle,w,h) {
    mesh.visible = true
    const c = Math.cos(angle), s = Math.sin(angle)
    for(let i=index*vertices; i<(index+1)*vertices; i++) {
      const u = (uv.getX(i)-.5)*w, v = (uv.getY(i)-.5)*h
      const px = x + u*c + v*s, pz = z - u*s + v*c
      pos.setXYZ(i,px,height(px,pz) + (shadow ? .025 : .019),pz)
      if(life)color.setW(i,1)
    }
    if(life) {
      life[index]=6
      color.needsUpdate=true
    }
    pos.needsUpdate = true
  }
  if(life)draw.update=dt=>{
    if(!mesh.visible)return
    let alive=false,dirty=false
    for(let index=0;index<count;index++) {
      if(life[index]<=0)continue
      const f=life[index]=Math.max(0,life[index]-dt)
      if(f>0)alive=true
      if(f>=1)continue
      for(let i=index*vertices;i<(index+1)*vertices;i++)color.setW(i,f)
      dirty=true
    }
    if(dirty)color.needsUpdate=true
    mesh.visible=alive
  }
  return draw
}

// A short cloud of fine droplets bridges the wet marks and the larger 3D
// drops. Flight and dissipation are evaluated on the GPU, including pause.
function aerosol(parent) {
  const capacity=400
  const geometry=new T.BufferGeometry()
  const position=new T.BufferAttribute(new Float32Array(capacity*3),3)
  const drift=new T.BufferAttribute(new Float32Array(capacity*4),4)
  geometry.setAttribute('position',position)
  geometry.setAttribute('drift',drift)
  const bloom=new T.BufferAttribute(new Float32Array(capacity),1)
  geometry.setAttribute('bloom',bloom)
  const clock={value:0}
  const cloud=new T.Points(geometry,new T.ShaderMaterial({
    uniforms:{clock},
    transparent:true,depthWrite:false,
    vertexShader:`
      uniform float clock;
      attribute vec4 drift;
      attribute float bloom;
      varying vec2 fade;
      void main(){
        float t=clock-drift.w;
        if(drift.w<.001 || t>.49) {
          gl_Position=vec4(-2.,-2.,0.,1.);
          gl_PointSize=1.;
          fade=vec2(0.);
          return;
        }
        float soft=step(.63,fract(float(gl_VertexID)*.61803399));
        float f=t/mix(.32,.37,soft);
        // A brief compact bloom gives way to finer suspended particles.
        if(bloom>0.) f=t/(bloom>1.? .21 : .49);
        vec3 pos=position+drift.xyz*t*(1.-t);
        pos.y-=t*t*mix(3.62,.42,soft);
        vec4 p=modelViewMatrix*vec4(pos,1.);
        gl_Position=projectionMatrix*p;
        float diameter=mix(11.,112.,soft)+f*soft*92.;
        if(bloom>0.) diameter=bloom>1.? 130.+f*95. : diameter*.73;
        gl_PointSize=clamp(diameter/max(-p.z,.15),1.,96.);
        fade=vec2(soft,(1.-smoothstep(.04,1.,f))*step(.001,drift.w)*smoothstep(.075,.4,-p.z));
      }
    `,
    fragmentShader:`
      varying vec2 fade;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float a=(1.-smoothstep(.01,.25,dot(p,p)))*fade.y;
        gl_FragColor=vec4(vec3(.27,.004,.006),a*mix(.97,.235,fade.x));
      }
    `
  }))
  cloud.frustumCulled=false
  cloud.visible=false
  parent.add(cloud)
  let slot=0, stop=0
  return {
    burst(at,path,count,power=1,zone) {
      if(!clock.value) clock.value=.001
      stop=Math.max(stop,clock.value+(zone==='head'?.49:.37))
      cloud.visible=true
      for(let i=0;i<count;i++) {
        const j=slot++%capacity
        const a=Math.random()*6.28,r=(.29+Math.random()**1.45*3.22)*power,back=Math.random()*1.35+.15
        const head=zone==='head',wide=zone==='chest'||zone==='waist'
        const core=head&&i<count*.18
        const spread=r*Math.sin(a)*(head?(core?.45:.76):wide?1.54:1)
        let rise=.3+r*Math.cos(a)
        if(head){
          // A drifting trail between the source and the faster high spray
          // remains readable as the first-person flash fades.
          const speed=i%3===0?.34:1
          rise=core?rise*.48:(Math.abs(rise)*1.15+power*(.48+Math.random()*2))*speed
        }
        if(wide)rise*=zone==='waist'?.54:.74
        bloom.setX(j,head?(core?2:1):0)
        position.setXYZ(j,at.x,at.y,at.z)
        drift.setXYZW(j,spread*path.z-path.x*back,rise-path.y*back,
          -spread*path.x-path.z*back,clock.value)
      }
      bloom.needsUpdate=position.needsUpdate=drift.needsUpdate=true
    },
    update(dt) {
      clock.value+=dt
      if(clock.value>=stop) cloud.visible=false
    }
  }
}

export function createImpacts(parent, level, eye, slots) {
  const {height} = level
  const capacity = 84, marks = 16
  const stain = stainMap()
  const mist = aerosol(parent)
  const options = {transparent:true, vertexColors:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1}
  const mark = patches(parent,marks,new T.MeshStandardMaterial({
    ...options, map:stain, roughness:.42, color:0x690906, emissive:0x120002, opacity:.82
  }),10,height,false)
  const shade = patches(parent,slots,new T.MeshBasicMaterial({
    ...options, color:0x020103, opacity:.57
  }),8,height,true)
  const drop=new T.SphereGeometry(1,8,6)
  const pos=drop.attributes.position
  for(let i=0;i<pos.count;i++) {
    const y=pos.getY(i),radius=.9+.42*y
    pos.setXYZ(i,pos.getX(i)*radius+.15*y*y,y,pos.getZ(i)*radius)
  }
  drop.computeVertexNormals()
  const spray = new T.InstancedMesh(
    drop,
    new T.MeshStandardMaterial({roughness:.34,emissive:0x120001}),
    capacity
  )
  spray.instanceMatrix.setUsage(T.DynamicDrawUsage)
  spray.count = 0
  spray.frustumCulled = false
  parent.add(spray)
  const particles = Array.from({length:capacity},()=>({
    life:0, pos:new T.Vector3(), velocity:new T.Vector3(), color:new T.Color()
  }))
  const up = new T.Vector3(0,1,0), direction = new T.Vector3(), transform = new T.Object3D()
  let next = 0, slot = 0, active = 0
  function pool(x,z,size) {
    mark(slot++%marks,x,z,Math.random()*6.28,size,size*(.6+.4*Math.random()))
  }
  const chunks=fragments(parent,level,eye,(position,v,size)=>{
    pool(position.x,position.z,2.5*size)
    mist.burst(position,v,5,.39)
  })
  function burst(point, path, lethal, critical, impact, across) {
    const count = (lethal ? 18 : 13) + (critical ? 3 : 0)
    mist.burst(point,path,impact?.mist??count*3,impact?.power??1,impact?.zone)
    if(impact)chunks.burst(point,path,impact,across)
    for(let i=0; i<count; i++) {
      const p = particles[next++%capacity]
      const outward = .22 + Math.random()*1.37
      const angle = Math.random()*6.28
      p.pos.copy(point)
      p.velocity.set(Math.cos(angle)*outward, Math.random()*1.8-.7, Math.sin(angle)*outward)
        .addScaledVector(path,-.42-Math.random()*.86)
      p.color.setHex(i%7===0 ? 0x290207 : i%2 ? 0x77050a : 0x570503)
      p.size = .003 + Math.random()**3 * (lethal ? .015 : .012)
      p.life = .17+Math.random()*.18
      p.spot = i%8===0
    }
    active = 1
    pool(point.x-.07*path.x, point.z-.07*path.z, lethal ? .64 : .42)
  }
  function update(dt) {
    chunks.update(dt)
    mist.update(dt)
    mark.update(dt)
    if(!active) return
    let n = 0
    for(const p of particles) {
      if(p.life<=0) continue
      p.life -= dt
      p.velocity.y -= 9.6*dt
      p.pos.addScaledVector(p.velocity,dt)
      if(p.pos.y<height(p.pos.x,p.pos.z)+.01) {
        if(p.spot) pool(p.pos.x,p.pos.z,.21+.21*Math.random())
        p.life=0
        continue
      }
      // A drop almost on the eye should blur away, never fill the frame.
      const d=p.pos.distanceTo(eye)
      const size = Math.min(p.size,.007*d)*T.MathUtils.smoothstep(d,.14,.9)*T.MathUtils.smoothstep(p.life,0,.17)
      if(!size) continue
      transform.position.copy(p.pos)
      transform.scale.set(size,size*(1+Math.min(2,p.velocity.length()*.53)),size*.78)
      transform.quaternion.setFromUnitVectors(up,direction.copy(p.velocity).normalize())
      transform.updateMatrix()
      spray.setMatrixAt(n,transform.matrix)
      spray.setColorAt(n++,p.color)
    }
    active = spray.count = n
    if(n) {
      spray.instanceMatrix.needsUpdate = true
      spray.instanceColor.needsUpdate = true
    }
  }
  return {burst,update,pool,shade,dispose:()=>stain.dispose()}
}

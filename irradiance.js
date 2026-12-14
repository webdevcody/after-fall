import * as T from 'three'

// Coarse static radiosity on a voxel proxy. Trace visibility once and reuse
// the first-hit indices for two diffuse transfers. RGB is indirect irradiance,
// A is hemispherical sky visibility. All four channels interpolate in hardware.
export function bakeLight(height,trees,rocks,sun,boxes=[]) {
  const size=72,layers=30,step=.85,row=size*size,total=row*layers
  const half=size/2,base=-3
  const kind=new Uint8Array(total)
  const index=(x,y,z)=>x+z*size+y*row
  const grid=v=>Math.floor(v/step+half)
  const layer=y=>Math.floor((y-base)/step)
  for(let z=0;z<size;z++)for(let x=0;x<size;x++){
    const floor=layer(height((x+.5-half)*step,(z+.5-half)*step))
    for(let y=0;y<=floor;y++)kind[index(x,y,z)]=1
  }
  for(const [x0,y0,z0,x1,y1,z1] of boxes){
    const lo=Math.max(0,grid(x0)),hi=Math.min(size-1,grid(x1))
    if(lo>hi)continue
    for(let z=Math.max(0,grid(z0));z<=Math.min(size-1,grid(z1));z++){
      for(let y=Math.max(0,layer(y0));y<=Math.min(layers-1,layer(y1));y++){
        kind.fill(4,index(lo,y,z),index(hi,y,z)+1)
      }
    }
  }
  function ellipsoid(x,y,z,rx,ry,type,porosity=0){
    for(let j=Math.max(0,layer(y-ry));j<=Math.min(layers-1,layer(y+ry));j++){
      const dy=(base+(j+.5)*step-y)/ry
      for(let k=Math.max(0,grid(z-rx));k<=Math.min(size-1,grid(z+rx));k++){
        const dz=((k+.5-half)*step-z)/rx
        for(let i=Math.max(0,grid(x-rx));i<=Math.min(size-1,grid(x+rx));i++){
          const dx=((i+.5-half)*step-x)/rx
          const at=index(i,j,k)
          if(dx*dx+dy*dy+dz*dz<1&&!kind[at]&&((at*2654435761)>>>0)>=porosity*4294967296)kind[at]=type
        }
      }
    }
  }
  for(const [x,z,r,s] of trees){
    const y=height(x,z)
    ellipsoid(x,y+8*s,z,Math.max(.42,r*1.22),9*s,2)
    ellipsoid(x,y+13*s,z,2.5*s,7*s,3,.87)
  }
  for(const [x,z,r] of rocks)ellipsoid(x,height(x,z),z,r,r*.84,4)

  // Fibonacci directions sampled over a sphere. A short ray budget keeps
  // startup bounded even on integrated GPUs and low power CPUs.
  const count=24,dirs=[]
  for(let i=0;i<count;i++){
    const h=(i+.5)*2/count-1,d=Math.sqrt(1-h*h),a=i*2.399963
    dirs.push([d*Math.cos(a),h,d*Math.sin(a)])
  }
  function trace(x,y,z,dx,dy,dz,limit){
    for(let t=1;t<=limit;t++){
      const i=Math.floor(x+.5+dx*t),j=Math.floor(y+.5+dy*t),k=Math.floor(z+.5+dz*t)
      if(i<0||i>=size||j<0||j>=layers||k<0||k>=size)break
      const at=index(i,j,k)
      if(kind[at])return at
    }
    return -1
  }
  const hits=new Int32Array(total*count)
  const visibility=new Float32Array(total)
  const light=new Float32Array(total*3)
  const incident=new Float32Array(total*3)
  const albedo=[[0,0,0],[.22,.17,.1],[.14,.095,.056],[.095,.18,.048],[.23,.24,.2]]
  const dir=sun.position.clone().normalize(),sunRGB=sun.color.toArray(),sky=[1.1,1.32,1.5]
  for(let y=0;y<layers;y++)for(let z=0;z<size;z++)for(let x=0;x<size;x++){
    const n=index(x,y,z)
    if(kind[n]){
      const direct=trace(x,y,z,dir.x,dir.y,dir.z,32)<0?sun.intensity*.49:0
      for(let c=0;c<3;c++)light[3*n+c]=albedo[kind[n]][c]*(sky[c]+direct*sunRGB[c])
      continue
    }
    for(let i=0;i<count;i++){
      const d=dirs[i]
      const h=trace(x,y,z,d[0],d[1],d[2],16)
      hits[n*count+i]=h
      if(h<0&&d[1]>0)visibility[n]+=2/count
    }
  }
  const offsets=[1,-1,size,-size,row,-row]
  for(let bounce=0;bounce<2;bounce++){
    for(let n=0;n<total;n++)if(!kind[n]){
      for(let i=0;i<count;i++){
        const h=hits[n*count+i]
        if(h<0)continue
        for(let c=0;c<3;c++)incident[3*n+c]+=light[3*h+c]/count
      }
    }
    // Extend the field one voxel into solids for trilinear reads along surfaces.
    for(let n=0;n<total;n++)if(kind[n]){
      let neighbors=0
      incident.fill(0,3*n,3*n+3)
      visibility[n]=0
      for(const off of offsets){
        const k=n+off
        if(k<0||k>=total||kind[k])continue
        neighbors++
        visibility[n]+=visibility[k]
        for(let c=0;c<3;c++)incident[3*n+c]+=incident[3*k+c]
      }
      visibility[n]/=neighbors||1
      for(let c=0;c<3;c++){
        incident[3*n+c]/=neighbors||1
        light[3*n+c]=incident[3*n+c]*albedo[kind[n]][c]
      }
    }
  }
  const bytes=new Uint8Array(total*4)
  for(let i=0;i<total;i++){
    for(let c=0;c<3;c++)bytes[i*4+c]=Math.min(255,incident[3*i+c]*255)
    bytes[i*4+3]=Math.min(255,visibility[i]*255)
  }
  const volume=new T.Data3DTexture(bytes,size,size,layers)
  volume.magFilter=volume.minFilter=T.LinearFilter
  volume.needsUpdate=true
  return {volume,span:new T.Vector3(size*step,size*step,layers*step),base}
}

export function applyLight(scene,field){
  scene.userData.irradiance=field.volume
  const bounceStrength=scene.userData.bounceStrength={value:1}
  scene.userData.lightActor=actor=>bindLight(actor,field,bounceStrength)
  bindLight(scene,field,bounceStrength)
}

function bindLight(scene,field,bounceStrength){
  const materials=new Set()
  scene.traverse(o=>{if(o.isMesh&&(o.material.isMeshLambertMaterial||o.material.isMeshStandardMaterial))materials.add(o.material)})
  for(const mat of materials){
    const previous=mat.onBeforeCompile
    const key=mat.customProgramCacheKey()
    mat.customProgramCacheKey=()=>key+'-irradiance'
    mat.onBeforeCompile=function(shader,renderer){
      previous.call(this,shader,renderer)
      shader.uniforms.indirect={value:field.volume}
      shader.uniforms.bounceStrength=bounceStrength
      shader.uniforms.span={value:field.span}
      shader.uniforms.baseY={value:field.base}
      shader.fragmentShader=`
        uniform highp sampler3D indirect;
        uniform vec3 span;
        uniform float baseY,bounceStrength;
      `+shader.fragmentShader.replace('#include <lights_fragment_end>',`
        vec3 worldN=inverseTransformDirection(geometryNormal,viewMatrix);
        vec3 probeP=cameraPosition+(vec4(geometryPosition,0.)*viewMatrix).xyz+worldN*.34;
        vec3 coord=(probeP.xzy-vec3(0.,0.,baseY))/span+vec3(.5,.5,0.);
        vec4 gi=texture(indirect,coord);
        float fade=1.-smoothstep(.40,.5,max(abs(coord.x-.5),abs(coord.y-.5)));
        irradiance*=mix(1.,.29+.82*gi.a,fade);
        irradiance+=gi.rgb*bounceStrength*fade*(1.54-.47*worldN.y);
        #include <lights_fragment_end>
      `)
      if(mat.isMeshLambertMaterial&&mat.side===T.DoubleSide){
        shader.fragmentShader=shader.fragmentShader.replace('#include <lights_lambert_pars_fragment>',
          T.ShaderChunk.lights_lambert_pars_fragment.replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',`
            float facing=dot(geometryNormal,directLight.direction);
            float forwardScatter=pow(max(0.,-dot(geometryViewDir,directLight.direction)),4.);
            float dotNL=max(0.,facing)+max(0.,-facing)*(.36+.74*forwardScatter);
          `))
      }
    }
  }
}

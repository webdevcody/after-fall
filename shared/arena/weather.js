import * as T from 'three'

// World-space mist noise. Wrap at each octave to avoid seams while it drifts.
export function mistNoise(){
  const size=256,field=new Uint8Array(size*size)
  let seed=427
  function lattice(n){
    const a=Float32Array.from({length:n*n},()=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      return seed/4294967296
    })
    const get=(x,y)=>a[x%n+(y%n)*n]
    return (x,y)=>{
      x*=n/size
      y*=n/size
      const i=Math.floor(x),j=Math.floor(y)
      const u=T.MathUtils.smoothstep(x-i,0,1),v=T.MathUtils.smoothstep(y-j,0,1)
      return T.MathUtils.lerp(T.MathUtils.lerp(get(i,j),get(i+1,j),u),
        T.MathUtils.lerp(get(i,j+1),get(i+1,j+1),u),v)
    }
  }
  const layers=[4,8,16,32,64].map(lattice)
  for(let i=0;i<field.length;i++){
    const noise=layers.reduce((v,f,k)=>v+f(i%size,Math.floor(i/size))*Math.pow(.57,k),0)
    field[i]=Math.min(255,noise*116)
  }
  const map=new T.DataTexture(field,size,size,T.RedFormat)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

// Rain is anchored to a wrapping volume around the viewer. Thin streaks fade
// at the volume edge and remain occluded by the rendered street.
export function drizzle(scene,time){
  const data=[]
  for(let i=0;i<1950;i++){
    const x=Math.random()*24,y=Math.random()*12,z=Math.random()*24
    data.push(x,y,z,x,y+.11,z)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(data,3))
  const rain=new T.LineSegments(g,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{time},
    vertexShader:`
      uniform float time;
      varying float fade;
      void main(){
        vec3 p=position;
        float id=fract(p.x*7.93+p.z*3.89);
        float lengthOffset=mod(float(gl_VertexID),2.)*.11;
        p.y-=lengthOffset;
        p+=vec3(time*.55,-time*(6.2+id*1.88),time*.12);
        vec3 box=vec3(24.,12.,24.);
        p=mod(p-cameraPosition+.5*box,box)-.5*box;
        p.y+=lengthOffset;
        p.x-=lengthOffset*.092;
        float distanceToEye=length(p);
        fade=smoothstep(.6,2.,distanceToEye)*(1.-smoothstep(4.,11.,distanceToEye))
          *(1.-smoothstep(5.5,5.8,abs(p.y)))*(.006+.017*id);
        gl_Position=projectionMatrix*viewMatrix*vec4(p+cameraPosition,1.);
      }`,
    fragmentShader:`varying float fade;
      void main(){gl_FragColor=vec4(.56,.73,.79,fade);}`
  }))
  rain.frustumCulled=false
  scene.add(rain)
  return rain
}

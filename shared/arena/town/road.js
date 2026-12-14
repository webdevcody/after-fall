import * as T from 'three'
import {Reflector} from 'three/addons/objects/Reflector.js'
import {mistNoise,drizzle} from '../weather.js'
import {rightAngle} from './kit.js'

export const sidewalks=[[-1,-20,-6.72],[-1,-2.61,3.4],[1,-20,-6.72],[1,-2.61,20]]
export function height(x,z){
  if(x<-12.3&&x>-17.5&&z>5&&z<15)return .07
  if(Math.abs(x)>3.94&&Math.abs(x)<13.97){
    for(const [side,start,end] of sidewalks)if(side*x>0&&z>start&&z<end)return .128
  }
  return 0
}

// The mirror camera only contributes where the porous asphalt holds water.
// Broad pools reflect readable silhouettes. The thinner film breaks light
// into narrow streaks following the grain, especially at grazing angles.
const surface={
  name:'Rain on asphalt',
  uniforms:{color:{value:null},textureMatrix:{value:null},tDiffuse:{value:null}},
  vertexShader:`
    uniform mat4 textureMatrix;
    varying vec4 image;
    varying vec3 place;
    void main(){
      image=textureMatrix*vec4(position,1.);
      place=(modelMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*viewMatrix*vec4(place,1.);
    }`,
  fragmentShader:`
    uniform sampler2D tDiffuse,noiseField,grit;
    uniform float townTime;
    varying vec4 image;
    varying vec3 place;
    void main(){
      vec2 p=place.xz;
      vec3 view=normalize(cameraPosition-place);
      vec2 surface=texture2D(grit,vec2(p.x,-p.y)/2.4).xy-.5;
      float pool=texture2D(noiseField,p*.069).r+.18*surface.y;
      float wet=smoothstep(.46,.59,pool);
      float film=.048+.27*smoothstep(.25,.58,pool);
      vec2 jitter=surface*mix(.22,.034,wet);
      jitter.y+=.0025*sin(84.*p.y+5.*sin(p.x*8.)+townTime*2.4)*wet;
      vec2 uv=clamp(image.xy/image.w+jitter,vec2(.001),vec2(.999));
      vec3 reflection=texture2D(tDiffuse,uv).rgb;
      float grazing=pow(1.-clamp(view.y,0.,1.),3.);
      float fade=1.-smoothstep(11.,19.,distance(cameraPosition,place));
      float gleam=min(.22,dot(reflection,vec3(.16)));
      float opacity=(film*(.1+.36*grazing)+wet*(.062+.45*grazing)+gleam)*fade;
      gl_FragColor=vec4(reflection,min(.78,opacity));
    }`
}

function rainclouds(scene,noise,time){
  const sky=new T.Mesh(new T.SphereGeometry(71,36,16),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{clouds:{value:noise},townTime:time,skyTint:{value:scene.background}},
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+ray,1.);
        gl_Position.z=gl_Position.w;
      }`,
    fragmentShader:`
      uniform sampler2D clouds;
      uniform vec3 skyTint;
      uniform float townTime;
      varying vec3 ray;
      void main(){
        vec3 d=normalize(ray);
        vec2 uv=.14*d.xz/(.27+max(d.y,0.))+townTime*vec2(.0012,.00037);
        float n=texture2D(clouds,uv).r*.8+texture2D(clouds,uv.yx*2.41).r*.25;
        float altitude=smoothstep(.01,.72,d.y);
        float haze=1.-smoothstep(.0,.19,d.y);
        vec3 base=mix(vec3(.69,.77,.82),vec3(.23,.312,.441),altitude);
        base*=mix(1.57,.32,smoothstep(.29,.72,n));
        vec3 color=mix(base,vec3(.52,.61,.683),haze)*skyTint;
        gl_FragColor=vec4(color,1.);
      }`
  }))
  sky.frustumCulled=false
  scene.add(sky)
}

export function wetRoad(kit,time){
  const {scene,box,mat:m,rand}=kit
  const noise=mistNoise()
  rainclouds(scene,noise,time)
  m.asphalt.onBeforeCompile=s=>{
    s.uniforms.noiseField={value:noise}
    s.uniforms.debrisMap={value:m.rubble.map}
    s.fragmentShader='uniform sampler2D noiseField,debrisMap;\n'+s.fragmentShader
      .replace('#include <map_fragment>',`
        vec2 p=vMapUv*vec2(2.4,-2.4);
        vec3 base=texture2D(map,vMapUv).rgb;
        vec3 macro=texture2D(map,vMapUv.yx*.391).rgb;
        float pool=texture2D(noiseField,p*.069).r;
        float drift=texture2D(noiseField,p*.121).r;
        vec3 debris=texture2D(debrisMap,p/2.42).rgb;
        float fringe=smoothstep(2.62,6.,abs(p.x))+.51*smoothstep(17.,24.,abs(p.y));
        float ash=smoothstep(.543,.718,drift+.188*fringe+.21*(debris.r-.16));
        if(p.x< -5.&&p.x> -18.&&abs(p.y-10.)<5.6)ash*=.28;
        if(p.x>15.83&&p.x<20.68&&abs(p.y+13.34)<3.9)ash*=.38;
        vec3 tar=mix(base,vec3(dot(base,vec3(.31,.58,.11))),.77)*(.73+macro*3.);
        tar=mix(tar,debris*vec3(.476,.51,.531),ash*.92);
        float edges=min(abs(abs(p.x)-.111),abs(abs(p.x)-3.49));
        float junction=abs(p.y+4.665);
        float line=(1.-smoothstep(.045,.067,edges))*(1.-smoothstep(17.,23.,-p.y))*smoothstep(2.1,2.16,junction);
        float zebra=(1.-smoothstep(.48,.51,abs(junction-2.81)))*(1.-smoothstep(3.47,3.53,abs(p.x)));
        line+=zebra*smoothstep(.28,.35,abs(fract(p.x*1.48)-.5));
        float wear=texture2D(noiseField,p*.213).r+base.r*.68;
        vec3 paint=abs(p.x)<1.&&zebra<.1?vec3(.65,.39,.11):vec3(.66,.61,.5);
        diffuseColor.rgb*=mix(tar,paint,smoothstep(.37,.67,wear)*line*.585*(1.-ash))
          *(1.-.48*smoothstep(.28,.58,pool));
      `).replace('#include <roughnessmap_fragment>','float roughnessFactor=mix(mix(.65,.23,smoothstep(.30,.61,pool)),.78,ash);')
  }
  box(m.asphalt,0xdbe3ea,0,-.123,0,65,.246,79)
  for(const [side,start,end] of sidewalks){
    const count=Math.ceil((end-start)/1.666)
    const width=(end-start)/count
    for(let i=0;i<count;i++){
      const z=end-(i+.5)*width
      box(m.floor,0xd9d4bf,8.964*side,.055,z,10.02,.147,width-.012)
      box(m.concrete,0xc4bb9e,4.01*side,.067,z,.198,.143,width-.008)
      if(rand()<.64)box(m.paint,0xb68855,3.903*side,.081,z,.018,.086,width-.025)
    }
  }
  const water=new Reflector(new T.PlaneGeometry(49,58),{
    textureWidth:640,textureHeight:360,multisample:0,clipBias:.002,shader:surface
  })
  water.material.depthWrite=false
  water.material.transparent=true
  water.rotation.x=-rightAngle
  water.position.set(0,.003,0)
  water.renderOrder=-2
  Object.assign(water.material.uniforms,{
    townTime:time,noiseField:{value:noise},grit:{value:m.asphalt.normalMap}
  })
  scene.add(water)
  const rain=drizzle(scene,time)
  rain.material.vertexShader=rain.material.vertexShader.replace('gl_Position=',`
    vec3 world=p+cameraPosition;
    if(world.x>15.83&&world.x<20.68&&abs(world.z+13.34)<3.89&&world.y<3.92)fade=0.;
    if(world.x< -12.37&&world.x> -17.46&&abs(world.z-10.)<5.1&&world.y<3.72)fade=0.;
    if(abs(world.x+8.04)<3.6&&abs(world.z-10.)<5.56&&world.y<4.32)fade=0.;
    if(abs(world.x-16.816)<2.391&&abs(world.z-15.291)<2.636&&world.y<2.891)fade=0.;
    gl_Position=`)
  return ()=>{water.dispose();noise.dispose()}
}

import {iris,lens,injuryVeil} from '../shared/lighting.js'
import * as T from 'three'

const vertexShader=`
  varying vec2 st;
  void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`

function quad(uniforms,fragmentShader){
  const material=new T.ShaderMaterial({
    vertexShader,fragmentShader,uniforms,depthTest:false,depthWrite:false,toneMapped:false
  })
  return new T.Mesh(new T.PlaneGeometry(2,2),material)
}

// Sample log brightness before tone mapping. The two single-texel targets
// hold iris history on the GPU, including on devices without float readback.
export function optics(renderer,camera,frame,screen){
  let read=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false})
  let write=read.clone()
  const gain={value:read.texture}
  const meter=quad({frame,previous:gain,elapsed:{value:0}},`
    uniform sampler2D frame,previous;
    uniform float elapsed;
    void main(){
      float sum=0.;
      for(int i=0;i<144;i++){
        vec2 uv=(vec2(i%12,i/12)+.5)/12.;
        vec3 rgb=texture2D(frame,uv*.88+.06).rgb;
        sum+=log(clamp(dot(rgb,vec3(.22,.68,.1)),.003,.6));
      }
      float target=clamp(pow(${iris.middle}/exp(sum/144.),${iris.power}),${iris.min},${iris.max});
      float old=texture2D(previous,vec2(.5)).x;
      float rate=target<old?${iris.close.toFixed(2)}:${iris.open.toFixed(2)};
      float value=elapsed<0.?target:mix(old,target,1.-exp(-elapsed*rate));
      gl_FragColor=vec4(value,0.,0.,1.);
    }`)
  let mode,lastYaw,lastPitch,lastRoll,pinTime=0
  function expose(s,dt){
    meter.material.uniforms.elapsed.value=!mode||mode==='menu'&&s.mode==='playing'?-1:s.mode==='paused'?0:dt
    renderer.setRenderTarget(write)
    renderer.render(meter,screen)
    const tmp=read
    read=write
    write=tmp
    gain.value=read.texture
  }

  // Work on the display-referred composite including the first-person arms.
  // Browser text and interaction prompts remain outside the optical path.
  let film
  const uniforms={
    image:{value:null},motion:{value:new T.Vector3()},clock:{value:0},
    strength:{value:1},fade:{value:0},injury:{value:0}
  }
  const sensor=quad(uniforms,`
    uniform sampler2D image;
    uniform vec3 motion;
    uniform float clock,strength,fade,injury;
    varying vec2 st;
    float noise(vec2 p){
      vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    void main(){
      vec2 d=st-.5;
      vec2 radius=d*vec2(2.,${lens.radiusY});
      float rr=dot(radius,radius);
      vec2 uv=.5+d*(1.+strength*(${lens.barrel}*rr-${lens.inset}));
      vec2 trail=motion.xy+motion.z*vec2(-d.y,d.x);
      vec2 ca=strength*d*rr*${lens.split};
      vec3 col=texture2D(image,uv).rgb;
      col.r=texture2D(image,uv+ca).r;
      col.b=texture2D(image,uv-ca).b;
      if(dot(trail,trail)>.0000004){
        vec3 blur=vec3(0.);
        for(int i=0;i<6;i++)blur+=texture2D(image,uv+trail*((float(i)-2.5)*.2)).rgb;
        col=mix(col,blur/6.,.73);
      }
      float lum=dot(col,vec3(.22,.69,.09));
      float grain=noise(gl_FragCoord.xy+clock)-noise(gl_FragCoord.yx-clock-72.);
      col=col*${lens.contrast}-${lens.black}+grain*(${lens.grain}-${lens.attenuation}*lum);
      float veil=injury*(.59*smoothstep(.09,1.08,4.*dot(d,d))+.09*injury);
      col=mix(col,col*vec3(.85,.23,.18)+vec3(.36,.005,.008),veil);
      float vignette=(1.-smoothstep(${lens.knee},${lens.edge},rr))*(1.-${lens.falloff}*rr);
      col*=mix(1.,vignette,strength);
      gl_FragColor=vec4(max(col*(1.-fade),vec3(0.)),1.);
    }`)
  function finish(s,dt){
    const {width,height}=renderer.domElement
    if(!film||film.image.width!==width||film.image.height!==height){
      film?.dispose()
      film=new T.FramebufferTexture(width,height)
      film.magFilter=film.minFilter=T.LinearFilter
      uniforms.image.value=film
    }
    renderer.copyFramebufferToTexture(film)
    const {x,y,z}=camera.rotation
    const v=uniforms.motion.value
    if(s.mode!==mode||s.reducedMotion||!dt)v.set(0,0,0)
    else v.set((y-lastYaw)/camera.aspect,lastPitch-x,z-lastRoll)
      .multiplyScalar(lens.shutter/Math.max(dt,.005)).clampLength(0,lens.trail)
    pinTime=s.pinned?.25:Math.max(0,pinTime-dt)
    v.multiplyScalar(1-3*pinTime)
    lastYaw=y
    lastPitch=x
    lastRoll=z
    const wound=uniforms.injury
    wound.value=injuryVeil(mode==='dead'&&s.mode==='playing'?0:wound.value,s,dt)
    mode=s.mode
    uniforms.strength.value=s.mode==='menu'?.58:1
    uniforms.fade.value=s.mode==='dead'?T.MathUtils.smoothstep(s.deathElapsed,.5,1.55)*.86:0
    if(s.mode!=='paused'&&!s.reducedMotion)uniforms.clock.value=(uniforms.clock.value+37.19)%700
    renderer.render(sensor,screen)
  }
  function dispose(){
    for(const mesh of [sensor,meter]){
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    read.dispose()
    write.dispose()
    film?.dispose()
  }
  return {expose,finish,gain,dispose}
}

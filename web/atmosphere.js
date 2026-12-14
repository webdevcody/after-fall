import {beam as lamp} from '../shared/lighting.js'
import {optics} from './optics.js'
import {mistNoise} from '../shared/arena/weather.js'
import * as T from 'three'

// An uneven reflector pattern breaks up the otherwise uniform spotlight.
// The map projects onto world surfaces and follows their perspective.
function reflector(){
  const size=128
  const data=new Uint8Array(size*size*4)
  for(let i=0;i<size*size;i++){
    const x=(i%size+.5)/size*2-1,y=(Math.floor(i/size)+.5)/size*2-1
    const a=Math.atan2(y,x)
    const r=Math.hypot(x+.043,y-.027)*(1+.022*Math.cos(6*a)+.012*Math.sin(9*a))
    const core=Math.exp(-r*r*6)
    const ring=Math.exp(-((r-.63)**2)*185)
    const value=255*(.46+.54*core+.16*ring+.029*Math.cos(r*39))
    data[i*4]=Math.min(255,value*(.93+.07*core))
    data[i*4+1]=Math.min(255,value)
    data[i*4+2]=Math.min(255,value*1.02)
    data[i*4+3]=255
  }
  const texture=new T.DataTexture(data,size,size)
  texture.minFilter=texture.magFilter=T.LinearFilter
  texture.needsUpdate=true
  return texture
}

export function atmosphere(renderer,scene,camera){
  const weather={
    sky:0x182031,fog:0x141a27,density:.04,upper:0xadc2ee,ground:0x736772,
    hemi:.2,end:.145,sun:0xd7e4ff,direct:.19,dusk:.122,exposure:1.05
  }
  const sky=new T.Color(weather.sky),fog=new T.Color(weather.fog)
  scene.background=sky.clone()
  scene.fog=new T.FogExp2(weather.fog,weather.density)
  const hemisphere=new T.HemisphereLight(weather.upper,weather.ground,weather.hemi)
  const sun=new T.DirectionalLight(weather.sun,weather.direct)
  sun.position.set(26,32,-49)
  sun.castShadow=true
  sun.shadow.mapSize.set(4096,4096)
  Object.assign(sun.shadow.camera,{left:-31,right:31,top:31,bottom:-31,near:1,far:130})
  sun.shadow.normalBias=.027
  sun.shadow.bias=-.00015
  sun.shadow.autoUpdate=false
  sun.shadow.needsUpdate=true

  // Cache only the sunlight. The camera lamp updates its own depth map.
  const torch=new T.SpotLight(0xedf6ff,0,lamp.range,lamp.halfAngle,.46,1.57)
  torch.castShadow=true
  torch.map=reflector()
  torch.shadow.mapSize.set(768,768)
  torch.shadow.camera.near=.09
  torch.shadow.bias=-.00018
  torch.shadow.normalBias=.021
  torch.shadow.autoUpdate=false
  scene.add(hemisphere,sun,torch,torch.target)
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate=true
  renderer.shadowMap.needsUpdate=true
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=weather.exposure

  const hdr=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType, samples:2, depthTexture:new T.DepthTexture(1,1)})
  const haze=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  const mist=new T.Scene(),pass=new T.Scene()
  const screen=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const uniforms={
    daylight:{value:1},lamp:{value:0},
    hazeTint:{value:new T.Color(0x243146)},
    weather:{value:mistNoise()},time:{value:0},
    atmosphereMap:{value:haze.texture},frame:{value:hdr.texture}, depth:{value:hdr.depthTexture}, shadows:{value:null},
    inverseProjection:{value:camera.projectionMatrixInverse}, eye:{value:camera.matrixWorld},
    sunMatrix:{value:sun.shadow.matrix}, sunDir:{value:sun.position.clone().normalize()}
  }
  const lens=optics(renderer,camera,uniforms.frame,screen)
  uniforms.gain=lens.gain
  uniforms.beamDir={value:new T.Vector3()}
  const vertexShader=`varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`
  // Integrate scattering at half resolution, then weight nearby samples by depth.
  mist.add(new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms,vertexShader,
    fragmentShader:`
      #include <packing>
      varying vec2 st;
      uniform sampler2D frame,depth,shadows,weather;
      uniform float time,daylight;
      uniform mat4 inverseProjection,eye,sunMatrix;
      uniform vec3 sunDir;
      void main(){
        vec4 p=inverseProjection*vec4(st*2.-1.,texture2D(depth,st).x*2.-1.,1.);
        vec3 ray=mat3(eye)*(p.xyz/p.w);
        float extent=min(length(ray),34.);
        vec3 dir=normalize(ray);
        float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
        vec3 start=(sunMatrix*eye[3]).xyz;
        vec3 stride=mat3(sunMatrix)*dir*extent/52.;
        float lit=0.;
        if(daylight>.0)for(int i=0;i<52;i++){
          vec3 q=start+(float(i)+jitter)*stride;
          float d=unpackRGBAToDepth(texture2D(shadows,q.xy));
          lit+=step(q.z,d);
        }
        // Integrate pools of mist near the street, including in shade.
        float fog=0.;
        for(int j=0;j<12;j++){
          float t=extent*(float(j)+jitter)/12.;
          vec3 wp=eye[3].xyz+t*dir;
          vec2 uv=wp.xz*.047-vec2(.004,.0009)*time;
          float swirl=texture2D(weather,uv+wp.y*.084).r;
          float height=wp.y-1.1*swirl-.4*sin(wp.z*.34);
          fog+=smoothstep(.23,.85,swirl)*exp(-height*height*.57);
        }
        vec3 hot=max(texture2D(frame,st).rgb-.3,vec3(0.));
        gl_FragColor=vec4(lit/52.*extent,extent,dot(hot,vec3(.3,.55,.15)),fog*extent/12.);
      }`
  })))
  pass.add(new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms,vertexShader,
    fragmentShader:`
      varying vec2 st;
      uniform sampler2D frame,depth,atmosphereMap,gain;
      uniform vec3 beamDir;
      uniform mat4 inverseProjection,eye;
      uniform vec3 sunDir;
      uniform float daylight,lamp;
      uniform vec3 hazeTint;
      float distanceAt(vec2 pos){
        vec4 p=inverseProjection*vec4(pos*2.-1.,texture2D(depth,pos).x*2.-1.,1.);
        return -p.z/p.w;
      }
      void main(){
        vec4 p=inverseProjection*vec4(st*2.-1.,texture2D(depth,st).x*2.-1.,1.);
        vec3 dir=normalize(mat3(eye)*p.xyz);
        float z=-p.z/p.w;
        float extent=min(length(p.xyz/p.w),34.);
        vec2 texel=1./vec2(textureSize(atmosphereMap,0));
        float sum=0.,light=0.,ao=0.,mist=0.;
        for(int i=0;i<10;i++){
          float t=float(i)*2.399963;
          vec2 axis=vec2(cos(t),sin(t));
          vec4 h=texture2D(atmosphereMap,st+texel*axis*sqrt(float(i))*.66);
          float w=1./(1.+abs(h.y-extent)*2.);
          sum+=w;
          light+=min(h.x,extent)*w;
          mist+=min(h.w,extent)*w;
          // Compare opposite samples to suppress darkening on smooth slopes.
          vec2 stepUV=axis*texel*clamp((3.+2.*float(i))/z,1.,10.);
          float a=z-distanceAt(st+stepUV);
          float b=z-distanceAt(st-stepUV);
          float bias=.002*z+.005;
          ao+=smoothstep(bias,bias+.055,a+b)*(1.-smoothstep(.18,.58,max(abs(a),abs(b))));
        }
        // Prefilter light pools to avoid repeated silhouettes of bright strips.
        float glow=.075*textureLod(atmosphereMap,st,1.4).b
                  +.068*textureLod(atmosphereMap,st,2.8).b
                  +.043*textureLod(atmosphereMap,st,4.2).b;
        float mu=max(dot(dir,sunDir),0.);
        vec3 col=texture2D(frame,st).rgb*(1.-ao*.054);
        col=mix(col,hazeTint*(.52+.48*daylight),1.-exp(-.069*mist/sum));
        col+=vec3(.69,.82,.89)*daylight*(light/sum)*.004*(.3+2.62*pow(mu,6.));
        col+=vec3(.77,.88,.9)*daylight*pow(mu,110.)*.079+vec3(glow);
        float beam=smoothstep(.94,.992,dot(dir,beamDir));
        col+=lamp*vec3(.008,.011,.015)*beam*(1.-exp(-.14*extent));
        float luma=dot(col,vec3(.22,.68,.1));
        col=mix(vec3(luma),col,.68+.26*smoothstep(.06,.36,col.r-col.g));
        col*=vec3(.9,1.02,1.01);
        col+=vec3(.001,.002,.0025);
        col*=texture2D(gain,vec2(.5)).x;
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })))
  function resize(){
    camera.aspect=innerWidth/innerHeight
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio,Math.sqrt(2100000/(innerWidth*innerHeight))))
    renderer.setSize(innerWidth,innerHeight)
    hdr.setSize(renderer.domElement.width,renderer.domElement.height)
    haze.setSize(Math.ceil(hdr.width/2),Math.ceil(hdr.height/2))
  }
  resize()
  addEventListener('resize',resize)
  const forward=new T.Vector3()
  const offset=new T.Vector3()
  let lastShadow=-1
  const beam=uniforms.beamDir.value
  function render(state={},dt=.016){
    const flash=state.skyFlash??0
    const dusk=T.MathUtils.clamp(state.progress??0,0,1)
    hemisphere.intensity=T.MathUtils.lerp(weather.hemi,weather.end,dusk)+flash*.35
    sun.intensity=T.MathUtils.lerp(weather.direct,weather.dusk,dusk)+flash*.68
    const fade=(sun.intensity-.68*flash)/weather.direct
    if(scene.userData.bounceStrength)scene.userData.bounceStrength.value=.45+.55*fade
    scene.background.copy(sky).multiplyScalar(.4+.6*fade+flash*2.)
    scene.fog.color.copy(fog).multiplyScalar(.57+.43*fade+flash*6.)
    uniforms.daylight.value=.105*fade+flash*.42
    uniforms.lamp.value=state.flashlight?1:0
    torch.intensity=state.flashlight?56:0
    if(state.flashlight){
      // A separately damped beam trails the chest during a turn. Clamp the
      // separation so a rapid reversal cannot extinguish the entire view.
      const sway=state.reducedMotion?0:Math.sin(state.breathPhase??0)*.016
      const bias=state.aiming?lamp.aim:1
      forward.set((lamp.yaw+sway)*bias,(lamp.pitch+sway)*bias,-1).normalize().applyQuaternion(camera.quaternion)
      if(lastShadow<0||state.reducedMotion)beam.copy(forward)
      else{
        beam.lerp(forward,1-Math.exp(-lamp.follow*dt))
        offset.subVectors(beam,forward).clampLength(0,lamp.lag)
        beam.copy(forward).add(offset).normalize()
      }
      torch.position.copy(camera.position).add(offset.set(lamp.x,lamp.y,0).applyQuaternion(camera.quaternion))
      torch.target.position.copy(camera.position).addScaledVector(beam,9)
      if(state.moving||beam.distanceToSquared(forward)>.0002||performance.now()-lastShadow>32){
        torch.shadow.needsUpdate=true
        lastShadow=performance.now()
      }
    }else lastShadow=-1
    uniforms.time.value=performance.now()*.001
    renderer.setRenderTarget(hdr)
    renderer.render(scene,camera)
    uniforms.shadows.value=sun.shadow.map?.texture??null
    lens.expose(state,dt)
    renderer.setRenderTarget(haze)
    renderer.render(mist,screen)
    renderer.setRenderTarget(null)
    renderer.render(pass,screen)
  }
  render.finish=lens.finish
  render.dispose=()=>{
    lens.dispose()
    removeEventListener('resize',resize)
    for(const target of [hdr,haze,sun.shadow,torch.shadow,torch.map,uniforms.weather.value])target.dispose()
    for(const screenScene of [mist,pass]){
      for(const o of screenScene.children){
        o.geometry.dispose()
        o.material.dispose()
      }
    }
  }
  return render
}

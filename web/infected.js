import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {workwear} from './workwear.js'
import {motionDriver,impactPhase} from '../shared/actors/infected-motion.js'

const flannels = [0,0x47807e,0x978345,0x5e6580,0x64653f]
const {sin,cos} = Math

export function infectionGrain() {
  const bytes=new Uint8Array(32**3)
  let seed=283
  for(let i=0;i<bytes.length;i++) bytes[i]=(seed=seed*16807%2147483647)%256
  const noise=new T.Data3DTexture(bytes,32,32,32)
  noise.format=T.RedFormat
  noise.wrapS=noise.wrapT=noise.wrapR=T.RepeatWrapping
  noise.magFilter=noise.minFilter=T.LinearFilter
  noise.needsUpdate=true
  return noise
}

export async function loadInfected(kind) {
  if(typeof window==='undefined') return null
  const source = kind==='mutant' ? 'mutant' : 'walker'
  try {
    const model = await new GLTFLoader().loadAsync('./creatures/'+source+'.glb')
    model.scene.updateMatrixWorld(true)
    return model
  } catch(error) {
    console.warn('Using the local emergency rig for '+source,error)
    return null
  }
}

// Keep functional articulated enemies even if an asset fails to stream.
function emergencyRig(mutant) {
  const root = new T.Group(), sphere = new T.SphereGeometry(1,12,9)
  const flesh = mutant ? 0xb29872 : 0xb8a18c
  function link(parent,name,x,y,z) {
    const o = new T.Group()
    o.name = name
    o.position.set(x,y,z)
    parent.add(o)
    return o
  }
  function form(parent,color,x,y,z,a,b,c) {
    const o = new T.Mesh(sphere,new T.MeshStandardMaterial({color}))
    o.position.set(x,y,z)
    o.scale.set(a,b,c)
    parent.add(o)
    return o
  }
  const pelvis = link(root,'Pelvis',0,.92,0)
  const chest = link(pelvis,'Chest',0,.37,0)
  form(chest,mutant ? flesh : 0x7f4632,0,-.08,0,.24,.35,.16)
  form(pelvis,0x354043,0,0,0,.19,.16,.14)
  const neck = link(chest,'Neck',0,.215,.05)
  const head = link(neck,'Head',0,.055,.04)
  form(head,flesh,0,.09,0,.12,.16,.137)
  form(head,0x350705,0,.025,.12,.069,.037,.018)
  for(const side of [-1,1]) {
    const id = side===1 ? 'L' : 'R'
    form(head,0x230f0b,side*.049,.11,.122,.046,.031,.018)
    form(head,0xb7c3a3,side*.049,.11,.14,.017,.013,.012)
    const arm = link(chest,'UpperArm'+id,side*.216,.067,0)
    const wrist = link(arm,'LowerArm'+id,0,-.29,0)
    const hand = link(wrist,'Hand'+id,0,-.27,0)
    link(hand,'Fingers'+id,0,-.08,.026)
    const thigh = link(pelvis,'Thigh'+id,side*.115,0,0)
    const shin = link(thigh,'Shin'+id,0,-.431,0)
    link(shin,'Foot'+id,0,-.395,.015)
    form(arm,0x683424,0,-.13,0,.091,.2,.087)
    form(wrist,flesh,0,-.16,0,.057,.208,.062)
    form(wrist,0x591811,0,-.35,0,.062,.101,.055)
    form(thigh,0x283336,0,-.2,0,.11,.27,.107)
    form(shin,0x384041,0,-.18,0,.085,.239,.09)
    form(shin,0x29251d,0,-.424,.045,.09,.072,.148)
    if(mutant) form(chest,0xbb7330,side*.16,.143,.053,.16,.154,.126)
  }
  return root
}

function poseRig(bones,phase,action,t) {
  const gait = action==='walk' ? sin(phase) : 0
  const swipe = action==='grab' ? .84 : action==='lunge' ? sin(Math.PI*t)**3 : 0
  const flinch = action==='hit'||action==='shove' ? sin(Math.PI*t) : 0
  const fall = action==='fall' ? T.MathUtils.smootherstep(t,0,.92) : 0
  bones.Pelvis.rotation.x = -fall*1.57
  bones.Pelvis.position.y = .92 - .746*fall
  bones.Chest.rotation.set(.156+.037*sin(phase)+swipe*.46-flinch*.37,.14*gait,.086*cos(phase))
  bones.Head.rotation.set(.09,.16*sin(phase),-.12)
  for(const [side,id] of [[1,'L'],[-1,'R']]) {
    bones['UpperArm'+id].rotation.set(-.73+.28*side*gait-1.15*swipe,0,side*.3)
    bones['LowerArm'+id].rotation.x = -.46-.13*side
    bones['Thigh'+id].rotation.x = -.39*gait*side
    bones['Shin'+id].rotation.x = .06+.41*Math.max(0,-side*cos(phase))*Math.abs(gait)
  }
}

// Shade the plaid in bind space. Its hue can change without tinting faces or
// denim. The torn, darkened patches stick to the fabric as the skeleton moves.
function dye(mat, mesh, actor, wounds, grain, pulse) {
  const growth=mat.name==='Bloom'
  const colour = flannels[actor.style]
  const transform = mesh.matrixWorld.clone()
  mat.customProgramCacheKey = () => growth ? 'afterfall-growth' : 'afterfall-cloth'
  mat.onBeforeCompile = shader => {
    shader.uniforms.feralBasis = {value:transform}
    shader.uniforms.flannel = {value:new T.Color(colour)}
    shader.uniforms.wounds = {value:wounds}
    shader.uniforms.grain3D = {value:grain}
    shader.uniforms.pulse = pulse
    shader.vertexShader = 'uniform mat4 feralBasis; varying vec3 feralP;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        feralP = (feralBasis*vec4(position,1.)).xyz;
      `)
    // As an infected lunges, the face can pass right beside the lamp. Soften
    // its near-field falloff to retain details without dimming distant targets.
    const lights=T.ShaderChunk.lights_pars_begin.replace(
      'getDistanceAttenuation( lightDistance, spotLight.distance',
      'getDistanceAttenuation( sqrt(sqrt(pow(lightDistance,4.)+16.)), spotLight.distance')
    shader.fragmentShader = 'uniform highp sampler3D grain3D; uniform vec3 flannel; uniform float pulse; uniform vec3 wounds[3]; varying vec3 feralP;\n'+shader.fragmentShader
      .replace('#include <lights_pars_begin>',lights)
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        float grit = texture(grain3D,feralP*5.62).r;
        float mottling = texture(grain3D,feralP*.71).r;
        vec3 dye = diffuseColor.rgb;
        float mask = smoothstep(.012,.08,dye.r-dye.g*1.38) * smoothstep(.76,.9,feralP.y)
          * (1.-smoothstep(1.37,1.5,feralP.y)) * (1.-smoothstep(.33,.46,abs(feralP.x)));
        if(flannel.r>0.) diffuseColor.rgb = mix(dye, dye*.22+flannel*dye.r*2.38,mask);
        diffuseColor.rgb*=.61+.47*grit+.26*mottling;
        float noise = .091*(grit-.5)+.105*(mottling-.5);
        for(int i=0;i<3;i++) {
          vec3 delta = feralP-wounds[i];
          delta.z*=.21;
          delta.y*=.78;
          float bleed = 1.-smoothstep(.04,.125,length(delta)+noise);
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.072,.0008,.0018)*(.5+dye.r),bleed*.96);
        }
      `)
    if(!growth) return
    // Keep the growths attached to the skin without baking their textures
    // into every animation. Fine channels pulse as the mutant winds up.
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        float bulb = texture(grain3D,feralP*.185).r;
        float scar = texture(grain3D,feralP*.49+bulb*.041).r;
        float ridge = .49*scar+.11*grit+.40*bulb;
        float vein = 1.-smoothstep(.001,.031,abs(ridge-.55));
        vec3 flesh = mix(vec3(.14,.013,.07),vec3(.96,.84,.59),smoothstep(.2,.76,ridge));
        diffuseColor.rgb*=flesh*(.53+.75*grit);
        float hot = smoothstep(.56,.83,bulb)*smoothstep(.22,.72,scar);
        float blight = vein*smoothstep(.28,.64,mottling)*.53+hot*(.083+.22*grit);
      `)
      .replace('#include <emissivemap_fragment>',`
        #include <emissivemap_fragment>
        totalEmissiveRadiance+=vec3(1.61,.334,.025)*blight*pulse;
      `)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition);
        vec3 tx=cross(dy,normal),ty=cross(normal,dx);
        float det=dot(dx,tx);
        vec3 grad=tx*dFdx(ridge)+ty*dFdy(ridge);
        normal=normalize(max(abs(det),1e-9)*normal+.0058*sign(det)*grad);
      `)
  }
}

export function infectedBody(actor, model, grain, height, wardrobe) {
  const object = model ? clone(model.scene) : emergencyRig(actor.mutant)
  const wounds = Array.from({length:3},()=>new T.Vector3(0,-8,0))
  const bones = {}, materials = [], pulse={value:0}
  object.name = actor.kind+' '+(actor.id+1)
  object.updateMatrixWorld(true)
  object.traverse(o=>{
    bones[o.name]=o
    if(!o.isMesh) return
    o.receiveShadow = true
    // Sun shadows are cached. A contact patch follows each moving character.
    o.castShadow = false
    // Bound all gait and fall poses, avoiding a CPU skinning pass on cull.
    if(o.isSkinnedMesh) o.boundingSphere=new T.Sphere(new T.Vector3(0,.84,-.1),2.14)
    if(model) {
      o.material = o.material.clone()
      if(o.material.map) o.material.map.anisotropy=4
      dye(o.material,o,actor,wounds,grain,pulse)
    }
    const m = o.material
    materials.push({m,base:m.emissive?.clone()})
  })
  if(model && !actor.mutant && typeof document!=='undefined') workwear(bones.Head,actor.style,wardrobe)
  actor.root.add(object)
  const animate=model ? motionDriver(actor,bones,model.animations,height) : null
  let time=actor.id*1.73, flash=0, slot=0
  const skin=object.getObjectByProperty('isSkinnedMesh',true)?.skeleton
  function hurt(point,bone) {
    flash=1
    // Project the point back through the nearest joint so a bent torso or
    // extended arm does not leave a mark hanging at the original hit height.
    const index=skin?.bones.indexOf(bones[bone])??-1
    const local=index<0 ? actor.root.worldToLocal(point.clone()) :
      bones[bone].worldToLocal(point.clone()).applyMatrix4(skin.boneInverses[index].clone().invert())
    local.z=T.MathUtils.clamp(local.z,-.18,.18)
    wounds[slot++%wounds.length].copy(local)
  }
  function pose(dt,paintOnly=false) {
    const {action,elapsed,duration}=actor
    time+=dt
    if(actor.mutant) {
      const swell=action==='lunge' ? Math.exp(-48*(elapsed/duration-impactPhase)**2) : 0
      pulse.value=(.45+.16*sin(time*3)+swell*2.3)*
        (actor.hp>0 ? 1 : 1-T.MathUtils.smoothstep(elapsed,0,1))
    }
    if(!paintOnly) {
      if(animate) animate(dt)
      else poseRig(bones,action==='walk' ? actor.gait*2*Math.PI : time*2.1,action,Math.min(1,elapsed/duration))
    }
    if(flash>0) {
      flash=Math.max(0,flash-dt*6.7)
      for(const {m,base} of materials) if(base) {
        m.emissive.copy(base)
        m.emissive.r+=flash*.033
      }
    }
  }
  return {
    pose,hurt,bones,
    reset() {
      flash=slot=0
      for(const wound of wounds) wound.set(0,-8,0)
      for(const {m,base} of materials) if(base) m.emissive.copy(base)
    },
    castShadow() {
      object.traverse(o=>{if(o.isMesh) o.castShadow=true})
    }
  }
}

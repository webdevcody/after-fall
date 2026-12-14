// Bake the live game's two-handed attacks and impact simulation as native clips.
// Run node spawn/creatures/generate.mjs to refresh the rigs and their mask.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { Group, Vector3, Quaternion } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { motionDriver } from '../../shared/actors/infected-motion.js'
import { createBodyPhysics } from '../../shared/actors/body-physics.js'
import { recordCrawl } from './crawl.mjs'
import { parts as addParts } from './parts.mjs'
import { variants } from './variants.mjs'
import { weathering, pattern } from './weathering.mjs'
import { crestGeometry } from '../../shared/actors/crest.js'
import { threatMotion } from '../../shared/actors/threat-motion.js'
import { leaperMotion, leapClips } from '../../shared/actors/leaper-motion.js'

const loader = new GLTFLoader().register(()=>({name:'NoTextures',loadTexture:async()=>null}))
const flat = {height:()=>0,walls:[],obstacles:[]}

function actorRig(model,mutant,id) {
  const root = new Group(), bones = {}
  root.add(clone(model.scene))
  root.traverse(o=>{if(o.isBone) bones[o.name]=o})
  root.updateMatrixWorld(true)
  for(const k of ['L','R'])bones['Foot'+k].sole=[]
  root.traverse(o=>{
    if(!o.isSkinnedMesh)return
    const verts=o.geometry.attributes.position
    for(let i=0;i<verts.count;i++){
      const joint=o.skeleton.bones[o.geometry.attributes.skinIndex.getX(i)]
      if(joint.sole){
        const v=new Vector3().fromBufferAttribute(verts,i).applyMatrix4(o.matrixWorld)
        joint.sole.push(joint.worldToLocal(v))
      }
    }
  })
  const actor = {root,mutant,id,scale:1,sequence:0,generation:1,action:'idle',duration:1,
    gait:id ? .52 : .04,turnLead:0,turnRate:0,elapsed:0,eyeHeight:mutant ? 1.41 : 1.57,
    distance:1.19,strikeSide:id ? -1:1,swipe:false}
  const animate=motionDriver(actor,bones,model.animations,flat.height)
  const physics=createBodyPhysics(actor,bones,flat)
  const dt=1/60
  function action(name,duration) {
    actor.sequence++
    actor.action=name
    actor.duration=duration
    actor.elapsed=0
  }
  function sample(time) {
    actor.elapsed=time
    if(actor.action==='shove')actor.gait=(2+(id ? .5 : 0)-1.2*(1-Math.exp(-3.8*time)))%1
    if(actor.action!=='fall')animate(dt)
    physics.update(dt)
  }
  function impact(joint,speed) {
    const p=bones[joint].getWorldPosition(new Vector3())
    const direction=new Vector3(id ? -.12 : .105,-.042,-1).normalize()
    physics.impact(p,direction,speed,true,joint)
    action('fall',2.3)
  }
  return {bones,actor,action,sample,impact}
}

// Solve each leg to the planted stance after the torso has reached the camera.
// During a grapple, the torso animation alone can lift the heels off the floor.
const clamp = (x, a, b) => Math.max(a,Math.min(b,x))
function smooth(a,b,t) {const u=clamp((t-a)/(b-a),0,1);return u*u*(3-2*u)}
const dy=new Vector3(0,1,0)
function stance(bones,mutant,id,name,time) {
  const q=bones.Pelvis.quaternion,p=bones.Pelvis.position
  const pulse=name==='reach' ? smooth(.15,.44,time)*(1-smooth(.54,.9,time)) :
    name==='shove' ? 1-smooth(0,.21,time) : 1
  if(!mutant&&name!=='collapse')p.y-=pulse*.083
  p.y=Math.min(p.y,.864)
  for(const s of [1,-1]){
    const k=s>0?'L':'R'
    const a=bones['Thigh'+k],b=bones['Shin'+k],c=bones['Foot'+k]
    const qa=q.clone().multiply(a.quaternion), qb=qa.clone().multiply(b.quaternion),qc=qb.clone().multiply(c.quaternion)
    const hip=a.position.clone().applyQuaternion(q).add(p)
    const u=b.position.clone().applyQuaternion(qa),l=c.position.clone().applyQuaternion(qb)
    const ankle=hip.clone().add(u).add(l)
    if(name==='collapse'){
      const n=dy.clone().applyQuaternion(qc.clone().invert())
      const next=n.clone()
      // Project the lowest point of the boot onto the pavement.
      for(let pass=0;pass<9;pass++){
        let contact,depth=0
        for(const v of c.sole){
          const h=ankle.y+next.dot(v)+.004
          if(h<depth){depth=h;contact=v}
        }
        if(!contact||depth>-.001)break
        const axis=contact.clone().addScaledVector(next,-contact.dot(next))
        next.addScaledVector(axis,clamp(-depth/(axis.lengthSq()+.000001),0,2.5)).normalize()
        if(next.dot(n)<.815){next.lerp(n,.19).normalize();break}
      }
      c.quaternion.multiply(new Quaternion().setFromUnitVectors(next,n))
      continue
    }
    const path=name==='reach'?smooth(.175,.422,time)*(1-smooth(.765,1.056,time)):1
    const lead=(mutant!==Boolean(id))?-1:1
    const start=s>0 ? (id ? .05 : .075) : (id ? -.13 : -.155)
    const end=s===lead ? (s>0 ? .281 : .203) : start
    const rise=s===lead ? .058*Math.sin(path*Math.PI) : 0
    const aim=new Vector3(s*((mutant ? .154 : .13)+(s===lead ? .035*path : 0)),.104+rise,start+(end-start)*path)
    const blend=name==='shove'?1-smooth(.012,.211,time):1
    const angle=new Quaternion().setFromAxisAngle(dy,-.155*s)
    const flex=rise>.001 ? .11*Math.sin(2*Math.PI*path) : 0
    angle.multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),flex))
    if(blend<1){
      ankle.y=Math.max(.103,ankle.y)
      aim.lerp(ankle,1-blend)
      angle.slerp(qc,1-blend)
    }
    const direction=aim.sub(hip)
    const d=clamp(direction.length(),.112,u.length()+l.length()-.003)
    direction.normalize()
    const along=(u.lengthSq()-l.lengthSq()+d*d)/(2*d)
    const bend=new Vector3(s*.173,0,1)
    bend.addScaledVector(direction,-bend.dot(direction)).normalize()
    const knee=direction.clone().multiplyScalar(along).addScaledVector(bend,Math.sqrt(Math.max(0,u.lengthSq()-along*along)))
    const next=direction.clone().multiplyScalar(d).sub(knee)
    qa.premultiply(new Quaternion().setFromUnitVectors(u.normalize(),knee.normalize()))
    qb.premultiply(new Quaternion().setFromUnitVectors(l.normalize(),next.normalize()))
    a.quaternion.copy(q).invert().multiply(qa)
    b.quaternion.copy(qa).invert().multiply(qb)
    c.quaternion.copy(qb).invert().multiply(angle)
  }
}

function record(model,mutant,id,name,duration) {
  const r=actorRig(model,mutant,id)
  const {actor,bones}=r
  if(name==='collapse') {
    r.action('walk',1)
    const contactPhase=(id ? .65 : .45) + (mutant ? (id ? .075 : .025) : 0)
    for(let i=-18;i<=0;i++) {
      actor.gait=(2+i/(mutant ? 55 : 74)+contactPhase)%1
      actor.root.position.z=i*(mutant ? 1.24 : 1)/60
      r.sample(0)
    }
    r.impact(id ? 'Chest' : 'Head',id ? 1.16:1.36)
  } else {
    for(let i=0;i<18;i++)r.sample(0)
    r.action('lunge',1.15)
    if(name!=='reach') {
      for(let i=0;i<32;i++)r.sample(i/60)
      r.action('grab',1.15)
      for(let i=0;i<24;i++)r.sample(0)
      if(name==='shove')r.action('shove',duration)
    }
  }
  const frames=[],n=Math.round(60*duration)
  for(let i=0;i<=n;i++) {
    if(i || name!=='collapse') r.sample(i*duration/n)
    const restore=Object.values(bones).map(b=>[b,b.position.clone(),b.quaternion.clone()])
    stance(bones,mutant,id,name,i*duration/n)
    const state={}
    for(const [joint,bone] of Object.entries(bones)) {
      state[joint]={q:bone.quaternion.clone().normalize(),p:bone.position.clone()}
    }
    frames.push(state)
    for(const [b,p,q] of restore) {b.position.copy(p);b.quaternion.copy(q)}
  }
  if(name==='collapse') {
    for(const key of ['FootL','FootR']) {
      const track=frames.map(f=>f[key].q.clone())
      for(let i=1;i<n-1;i++){
        const q=frames[i][key].q
        const near=track[i-1].clone().slerp(track[i+1],.5)
        const far=track[Math.max(0,i-2)].clone().slerp(track[i+2],.5)
        q.slerp(near,.61).slerp(far,.265)
      }
    }
  }
  if(name==='grab') {
    // Match the hold loop after the last struggle beat.
    for(let i=n-12;i<=n;i++) {
      const t=1-(n-i)/12, f=t*t*(3-2*t)
      for(const k in frames[i]) {
        frames[i][k].q.slerp(frames[0][k].q,f)
        frames[i][k].p.lerp(frames[0][k].p,f)
      }
    }
  }
  return frames.filter((_,i)=>i===n||i%2===0)
}

function special(model,mutant,sprint,duration) {
  const r=actorRig(model,mutant,0),{actor,bones}=r
  const pose=threatMotion(actor,bones)
  const n=Math.round(60*duration)
  Object.assign(actor,{
    role:mutant?'boss':'runner',styleName:mutant?'shock':'',swipe:mutant,
    profile:mutant?{contact:.92}:null,rush:sprint?1:0,hp:1,
    strideScale:sprint?1.47:1.31,distance:8
  })
  r.action(mutant?'idle':'walk',1)
  const frames=[]
  for(let i=-n;i<=n;i++) {
    const t=duration*i/n
    if(!i && mutant)r.action('lunge',duration)
    if(!mutant) {
      actor.gait=1+i/n
      actor.root.position.z=actor.gait*1.082*actor.strideScale
    }
    r.sample(mutant?Math.max(0,t):t+2)
    pose()
    if(i<0)continue
    if(mutant)stance(bones,true,0,'shock',t)
    const state={}
    for(const [joint,bone] of Object.entries(bones)){
      state[joint]={q:bone.quaternion.clone().normalize(),p:bone.position.clone()}
    }
    frames.push(state)
  }
  if(!mutant){
    for(let i=n-6;i<=n;i++) {
      const mix=smooth(n-6,n,i)
      for(const k in frames[i]) {
        frames[i][k].q.slerp(frames[0][k].q,mix)
        frames[i][k].p.lerp(frames[0][k].p,mix)
      }
    }
  }
  return frames.filter((_,i)=>i%2===0)
}

async function generate(name) {
  const original=readFileSync(new URL('../../public/creatures/'+name+'.glb',import.meta.url))
  const source=await loader.parseAsync(original.buffer.slice(original.byteOffset,original.byteOffset+original.length),'')
  const header=original.readUInt32LE(12)
  const doc=JSON.parse(original.subarray(20,20+header))
  assert.equal(JSON.parse(doc.asset.extras.AIGC).Label,'1')
  // Keep the original AI provenance, skin, textures and animated data.
  // Append only the new samplers and channels to the existing GLB chunks.
  const parts=[original.subarray(28+header)]
  let size=parts[0].length
  function append(array,type,width) {
    const payload=Buffer.from(array.buffer,array.byteOffset,array.byteLength)
    const view=doc.bufferViews.length
    doc.bufferViews.push({buffer:0,byteOffset:size,byteLength:payload.length})
    parts.push(payload)
    size+=payload.length
    const padding=(4-size%4)%4
    if(padding) { parts.push(Buffer.alloc(padding)); size+=padding }
    const componentType=array instanceof Float32Array ? 5126 : array instanceof Uint16Array ? 5123 : 5121
    return doc.accessors.push({bufferView:view,componentType,count:array.length/width,type})-1
  }
  function add(data,type,n) {
    assert(data.every(Number.isFinite))
    const id=append(Float32Array.from(data),type,data.length/n)
    if(type==='SCALAR'){doc.accessors[id].min=[data[0]];doc.accessors[id].max=[data.at(-1)]}
    return id
  }
  const { geometry, torso }=addParts(doc,source,append)
  const mask=pattern(geometry,torso)
  const mutant=name==='mutant'
  variants(doc,source,append,mutant)
  if(mutant) {
    const shell=crestGeometry(doc.skins[0].joints.map(i=>doc.nodes[i].name))
    const attributes={}
    for(const [key,name] of Object.entries({
      POSITION:'position',NORMAL:'normal',TEXCOORD_0:'uv',JOINTS_0:'skinIndex',WEIGHTS_0:'skinWeight'
    })) {
      const attr=shell.getAttribute(name)
      const ix=append(attr.array,'VEC'+attr.itemSize,attr.itemSize)
      const accessor=doc.accessors[ix]
      doc.bufferViews[accessor.bufferView].target=34962
      if(attr.normalized)accessor.normalized=true
      if(key==='POSITION') {
        accessor.min=shell.boundingBox.min.toArray()
        accessor.max=shell.boundingBox.max.toArray()
      }
      attributes[key]=ix
    }
    const indices=append(shell.index.array,'SCALAR',1)
    doc.bufferViews[doc.accessors[indices].bufferView].target=34963
    const material=doc.materials.push({name:'Crest',doubleSided:true,
      pbrMetallicRoughness:{baseColorFactor:[.29,.11,.035,1],roughnessFactor:.55,metallicFactor:0}})-1
    doc.meshes[0].primitives.push({attributes,indices,material})
  }
  function take(name,frames,times) {
    const input=add(times,'SCALAR',frames.length)
    const anim={name,channels:[],samplers:[]}
    for(const {target} of doc.animations[0].channels) {
      const k=doc.nodes[target.node].name
      const rotation=target.path==='rotation'
      const data=[]
      let previous
      for(const frame of frames) {
        const value=rotation?frame[k].q:frame[k].p
        if(rotation&&previous&&previous.dot(value)<0)value.set(-value.x,-value.y,-value.z,-value.w)
        data.push(...value.toArray())
        previous=value
      }
      anim.channels.push({sampler:anim.samplers.length,target})
      anim.samplers.push({input,output:add(data,rotation?'VEC4':'VEC3',frames.length)})
    }
    doc.animations.push(anim)
  }
  const upright={reach:1.15,grab:1.15,shove:.97,collapse:2.3}
  if(!mutant) {
    const {actor,bones}=actorRig(source,false,1)
    actor.role='leaper'
    actor.hp=1
    actor.bakingLoop=true
    const pose=leaperMotion(actor,bones)
    for(const [key,duration] of Object.entries(leapClips)) {
      actor.action=key
      const steps=Math.ceil(duration*(key==='climb'?48:key==='watch'?16:30))
      const times=Array.from({length:steps+1},(_,i)=>i*duration/steps)
      const frames=times.map(t=>{
        actor.elapsed=t
        assert.ok(pose())
        const state={}
        for(const [joint,bone] of Object.entries(bones)){
          state[joint]={q:bone.quaternion.clone().normalize(),p:bone.position.clone()}
        }
        return state
      })
      take(key==='shove'?'repel':key,frames,times)
    }
  }
  for(const [key,duration] of Object.entries(mutant?{shock:2}:{jog:.7,sprint:.4})) {
    const frames=special(source,mutant,key==='sprint',duration)
    take(key,frames,frames.map((_,i)=>duration*i/(frames.length-1)))
  }
  const prone={buckle:.87,crawl:mutant ? 1.08 : 1.43,snatch:1.15,struggle:1.15,retreat:.97,sprawl:2.3}
  for(const [action,duration] of Object.entries({...upright,...prone})) {
    for(const id of [0,1]) {
      const frames=action in prone ? recordCrawl(actorRig(source,mutant,id),id,action,duration) :
        record(source,mutant,id,action,duration)
      const n=frames.length,last=Math.round(duration*60)
      const suffix=id?'2':''
      take(action+suffix,frames,frames.map((_,i)=>i===n-1?duration:duration*2*i/last))
      if(action==='collapse'||action==='sprawl') {
        // Spawn can repeat stored motion. Give a settled body a constant
        // take containing every final transform, including the pelvis.
        const rest=action==='collapse' ? 'rest' : 'prone'
        take(rest+suffix,[frames.at(-1),frames.at(-1)],[0,1])
      }
    }
  }
  const bin=Buffer.concat(parts)
  doc.buffers[0].byteLength=bin.length
  let json=Buffer.from(JSON.stringify(doc))
  json=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)])
  const out=Buffer.alloc(28+json.length+bin.length)
  original.copy(out,0,0,20)
  out.writeUInt32LE(out.length,8)
  out.writeUInt32LE(json.length,12)
  json.copy(out,20)
  out.writeUInt32LE(bin.length,20+json.length)
  out.write('BIN\x00',24+json.length)
  bin.copy(out,28+json.length)
  assert.deepEqual(out.subarray(28+json.length,28+json.length+parts[0].length),parts[0])
  assert.deepEqual(JSON.parse(json).asset,JSON.parse(original.subarray(20,20+header)).asset)
  writeFileSync(new URL(name+'.glb',import.meta.url),out)
  console.log(name,doc.animations.length,out.length)
  return mask
}
const walker=await generate('walker'), mutant=await generate('mutant')
writeFileSync(new URL('weathering.png',import.meta.url),weathering(walker,mutant))

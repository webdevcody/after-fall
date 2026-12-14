import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { AnimationMixer, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { build } from 'esbuild'
import { model } from '../native/teammate.js'

const data=readFileSync(new URL('responder.glb',import.meta.url))
const doc=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)))

test('one self-contained skinned responder supplies all color and gear slots',()=>{
  assert.equal(model,'@asset:spawn/allies/responder.glb')
  assert.equal(data.readUInt32LE(8),data.byteLength)
  assert.ok(data.byteLength<1_500_000)
  assert.equal(doc.skins.length,1)
  assert.equal(doc.skins[0].joints.length,17)
  assert.equal(doc.images.length,2)
  assert.ok(doc.images.every(image=>image.mimeType==='image/png'&&image.bufferView!=null))
  const parts=doc.meshes[0].primitives
  assert.equal(parts.length,7)
  for(const [slot,part] of parts.entries()) {
    assert.equal(part.material,slot)
    const {POSITION,JOINTS_0,WEIGHTS_0}=part.attributes
    assert.equal(doc.accessors[POSITION].count,doc.accessors[JOINTS_0].count)
    assert.equal(doc.accessors[POSITION].count,doc.accessors[WEIGHTS_0].count)
    assert.deepEqual(part.attributes,parts[0].attributes)
  }
  assert.ok(parts.reduce((n,p)=>n+doc.accessors[p.indices].count/3,0)<22_000)
})

test('baked gait plants at least one boot, jumps clear and lowers the shoulders on crouch',async()=>{
  const loader=new GLTFLoader().register(()=>({name:'SkipImages',loadTexture:async()=>null}))
  const {scene,animations}=await loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'')
  const mixer=new AnimationMixer(scene)
  const at=name=>scene.getObjectByName(name).getWorldPosition(new Vector3())
  const skin=scene.getObjectByName('Responder').children[0]
  const {skinWeight,skinIndex}=skin.geometry.attributes
  for(let i=0;i<skinWeight.count;i++) {
    let total=0
    for(let j=0;j<4;j++) {
      total+=skinWeight.getComponent(i,j)
      assert.ok(skinIndex.getComponent(i,j)<skin.skeleton.bones.length)
    }
    assert.ok(Math.abs(total-1)<1e-6)
  }
  for(const clip of animations) {
    mixer.stopAllAction()
    mixer.clipAction(clip).reset().play()
    for(let i=0;i<24;i++){
      mixer.setTime(i*clip.duration/24)
      const sole=Math.min(at('FootL').y,at('FootR').y)-.104
      if(clip.name==='air')assert.ok(sole>.09)
      else assert.ok(Math.abs(sole)<.02,clip.name+' boot displacement '+sole)
      const head=at('Head').y
      if(clip.name==='idle')assert.ok(head>1.5)
      if(['low','sneak'].includes(clip.name))assert.ok(head<1.31)
      if(clip.name==='down')assert.ok(head<1.05)
      for(const side of ['L','R']) {
        assert.ok(at('UpperArm'+side).distanceTo(at('Hand'+side))<.57)
      }
    }
  }
})

async function fixture(){
  const {outputFiles}=await build({
    bundle:true,write:false,platform:'neutral',format:'iife',globalName:'adapter',
    entryPoints:[fileURLToPath(new URL('../native/teammates.js',import.meta.url))],
    plugins:[{
      name:'localMotion',
      setup(b) {
        b.onResolve({filter:/^lib\/motion/},a=>({path:a.path,namespace:'mock'}))
        b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:`
          export const stored=id=>({id,motion:name=>name})
          export const play=(actor,clip,option)=>{actor.here=option.here;actor.rate=option.rate;actor.clip=clip;actor.starts=(actor.starts||0)+1}
          export const playing=(actor,clip)=>actor.clip===clip
          export const stop=actor=>{actor.clip=null}
        `}))
      }
    }]
  })
  const entities=new Set()
  const device={
    spawn(node){
      node.at={x:node.at[1],y:node.at[2],z:node.at[3]}
      if(node.rotation)node.rotation={x:0,y:node.rotation[1],z:0}
      entities.add(node)
      return node
    },
    destroy(node){assert.ok(entities.delete(node))}
  }
  runInNewContext(outputFiles[0].text,device)
  const roster=Array.from({length:4},(_,i)=>({
    seat:i,id:101+i,own:i===0,name:'P'+(i+1),mode:'playing',health:100,yaw:0,
    x:i,y:0,z:-3,grounded:true,shotAt:-100,shoveAt:-100,reloadAt:-100,swingAt:-100
  }))
  const game={state:{roster,mode:'playing',time:3},camera:{position:{x:0,y:1.6,z:0}}}
  const step=()=>{game.state.time+=1/60;device.adapter.teammates(game,1/60)}
  return {roster,game,step,entities,clear:()=>device.adapter.teammates(null,0)}
}

test('remote responders exclude the viewer and menus, clean up on leave and reset on reconnect',async()=>{
  const {roster,game,step,entities,clear}=await fixture()
  step()
  assert.equal(entities.size,6)
  const bodies=[...entities].filter(entity=>entity.teammate)
  assert.deepEqual(bodies.map(b=>b.teammate.seat),[1,2,3])
  assert.ok(bodies.every(b=>b.passable&&b.here&&!b.player))
  assert.deepEqual([...entities].filter(t=>t.text).map(t=>t.text),['P2','P3','P4'])
  for(let i=0;i<30;i++)step()
  assert.ok(bodies.every(b=>b.starts===1))
  roster[1].mode='menu'
  roster.pop()
  step()
  assert.equal(entities.size,2)
  roster[2].id=208
  step()
  assert.equal(entities.size,2)
  assert.ok(!entities.has(bodies[1]))
  game.state.mode='menu'
  step()
  assert.equal(entities.size,0)
  game.state.mode='playing'
  step()
  clear()
  assert.equal(entities.size,0)
})

test('walking, cover, airborne, grab, recovery and redeploy use authored clips',async()=>{
  const {roster,game,step,entities}=await fixture()
  step()
  const p=roster[1],body=[...entities].find(t=>t.teammate?.seat===1)
  function expect(props,name){
    Object.assign(p,props)
    step()
    assert.equal(body.clip,name)
    const clip=doc.animations.find(c=>c.name===name)
    assert.ok(clip)
    const duration=doc.accessors[clip.samplers[0].input].max[0]
    assert.ok(Math.abs(duration*body.rate-1)<1e-6)
  }
  expect({moving:true,z:-3.1},'walk')
  expect({running:true},'run')
  expect({running:false,crouching:true},'sneak')
  expect({moving:false},'low')
  expect({grounded:false},'air')
  expect({grounded:true,crouching:false,aiming:true},'ready')
  expect({grabbed:true},'trapped')
  expect({grabbed:false,shoveAt:game.state.time},'escape')
  game.state.time+=.6
  expect({swingAt:game.state.time},'sweep')
  game.state.time+=.8
  expect({health:0,mode:'dead',flashlight:true},'down')
  assert.equal(body.teammate.lamp,0)
  expect({health:100,mode:'playing',aiming:false,x:15},'idle')
  assert.equal(body.teammate.lamp,1)
  assert.equal(body.at.x,15)
})

import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {Vector3} from 'three'
import {move,visible} from '../../shared/navigation.js'
import {pursuit} from '../../shared/pursuit.js'
import {height} from '../../shared/arena/town/road.js'
import {supplySites} from '../../shared/arena/town.js'
import {town} from '../native/town.js'

const level=JSON.parse(readFileSync(new URL('./layout.json',import.meta.url),'utf8'))
level.height=height
const point=(x,z)=>new Vector3(x,height(x,z)+1.1,z)
const targets=[level.spawn,...level.pickups.map(({x,z})=>[x,z])]

test('the native model is self-contained and matches the layout extents',()=>{
  const glb=readFileSync(new URL('./town.glb',import.meta.url))
  assert.equal(glb.toString('ascii',0,4),'glTF')
  assert.equal(glb.readUInt32LE(4),2)
  assert.equal(glb.readUInt32LE(8),glb.length)
  const data=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)))
  assert.ok(data.images.length>0&&data.images.every(image=>!image.uri&&Number.isInteger(image.bufferView)))
  assert.ok(data.buffers.every(buffer=>!buffer.uri))
  assert.ok(!data.cameras?.length)
  assert.ok(!data.extensionsUsed?.includes('EXT_mesh_gpu_instancing'))
  // Native alpha blending drops the feathering from web contact shadows.
  assert.ok(!data.materials.some(m=>m.name==='shadow'||m.alphaMode==='BLEND'))
  assert.ok(data.materials.find(m=>m.name==='fixtures')?.emissiveTexture)
  // The native shader recognizes glass and enamel by these channels.
  for(const [name,roughness,metalness] of [['glass',.517,.075],['paint',.45,.22]]){
    const pbr=data.materials.find(m=>m.name===name)?.pbrMetallicRoughness
    assert.equal(pbr?.roughnessFactor,roughness,name)
    assert.equal(pbr?.metallicFactor,metalness,name)
  }
  const positions=data.meshes.flatMap(mesh=>mesh.primitives.map(p=>data.accessors[p.attributes.POSITION]))
  for(const [i,axis] of ['x','y','z'].entries()){
    assert.equal(Math.min(...positions.map(p=>p.min[i])),level.modelBounds[0][axis])
    assert.equal(Math.max(...positions.map(p=>p.max[i])),level.modelBounds[1][axis])
  }
})

test('entries and supplies have clearance and leave concealed approaches',()=>{
  assert.deepEqual(new Set(level.pickups.map(p=>p.type)),new Set(['ammo','health','scatter','carbine','sword','sledge','ak','deagle']))
  assert.deepEqual(level.pickups,supplySites().map(p=>({...p,floorY:height(p.x,p.z)})))
  for(const [x,z] of [...targets,...level.spawnPoints]){
    assert.deepEqual(move(level,point(x,z),0,0,.454),point(x,z),'Blocked at '+[x,z])
  }
  const [x0,z0,x1,z1]=level.bounds
  for(let z=z0+1;z<z1;z+=2)for(let x=x0+1;x<x1;x+=2){
    const p=point(x,z)
    if(move(level,p.clone(),0,0,.3).distanceTo(p)>.001)continue
    const hidden=level.spawnPoints.filter(([u,v])=>Math.hypot(u-x,v-z)>13&&!visible(level,p,point(u,v)))
    assert.ok(hidden.length>=3,'Too few hidden entry points around '+[x,z])
  }
})

test('new street cases face the approach and both portals reveal the vault case',()=>{
  const entry=point(...level.spawn)
  for(const type of ['sword','sledge','ak','deagle']){
    const {x,z,floorY,heading}=level.pickups.find(p=>p.type===type)
    assert.ok(Number.isFinite(heading))
    const label=new Vector3(x,floorY+.14,z)
    const approaches=type==='ak'?[point(18.25,-7.8),point(18.25,-18.6)]:
      type==='deagle'?[entry,point(-3,17)]:[entry,point(0,0)]
    for(const p of approaches)assert.ok(visible(level,p,label),type+' hidden at '+[p.x,p.z])
    const pa=point(x,z)
    assert.deepEqual(move(level,pa.clone(),0,0,.62),pa,type+' case intersects a wall')
  }
})

test('pursuit reaches the player start and every supply from every entry',()=>{
  const steer=pursuit(level)
  for(const [x,z] of targets){
    const goal=point(x,z)
    for(const [u,v] of level.spawnPoints){
      const actor=point(u,v),step=new Vector3()
      const reached=()=>Math.hypot(actor.x-x,actor.z-z)<.78
      for(let tick=0;tick<1150&&!reached();tick++){
        steer(actor,goal,step)
        step.sub(actor).setY(0).setLength(.086)
        move(level,actor,step.x,step.z,.298)
      }
      assert.ok(reached(),'Unreachable route from '+[u,v]+' to '+[x,z])
    }
  }
})

test('native assembly keeps one anchored town and one lamp per location',t=>{
  const objects=new Set(),writes=[],fields=[]
  globalThis.spawn=record=>{objects.add(record);return record}
  globalThis.destroy=record=>objects.delete(record)
  globalThis.me={reduceFlashing:true}
  globalThis.gpu={
    writeBuffer:buffer=>writes.push(buffer.slice()),
    writeTexture:(field,start,size)=>fields.push({field,start,size})
  }
  t.after(()=>{
    delete globalThis.spawn
    delete globalThis.destroy
    delete globalThis.me
    delete globalThis.gpu
  })
  const game={state:{time:0}}
  town(game,level)
  game.state.time=2
  town(game,level)
  assert.equal(objects.size,level.lights.length+1)
  assert.equal(writes.length,1)
  assert.equal(writes[0].slice(0,32).filter((v,i)=>i%4===3&&v>0).length,level.lights.filter(l=>l.beam).length)
  assert.ok(writes[0].every(Number.isFinite))
  assert.ok(writes[0].slice(32,64).some((v,i)=>i%4===3&&v>0),'missing colored reflections')
  const bulbs=level.lights.filter(l=>l.color===0xffc381)
  assert.equal(bulbs.length,2)
  for(const [i,bulb] of bulbs.entries()){
    const base=96+4*i
    assert.deepEqual([...writes[0].slice(base,base+3)],[bulb.x,bulb.y,bulb.z].map(Math.fround))
    assert.ok(writes[0][base+3]>0)
  }
  assert.equal(fields.length,1)
  const [{field,start,size}]=fields
  assert.deepEqual(start,[0,0,0])
  assert.deepEqual(size,[1024,1024,1])
  assert.equal(field.length,1024*1024*4)
  const sample=(x,z,c)=>field[4*(Math.floor(x/56*1024+512)+1024*Math.floor(z/56*1024+512))+c]
  assert.equal(sample(0,0,0),0)
  assert.ok(sample(-4.9,16.08,0)>195)
  assert.ok(sample(-4.9,16.08,1)>68)
  assert.ok(level.contacts.every(([x,z,a,b,r])=>a>0&&b>0&&[x,z,a,b,r].every(Number.isFinite)))
  const model=[...objects].find(o=>o.town)
  const [a,b]=level.modelBounds
  assert.deepEqual(model.at,[1,(a.x+b.x)*.5,a.y,(a.z+b.z)*.5])
  assert.deepEqual(model.size,[b.x-a.x,b.y-a.y,b.z-a.z])
  const fixtures=[...objects].filter(o=>o.townLight)
  for(const [i,lamp] of fixtures.entries()){
    assert.ok(lamp.color.every(Number.isFinite))
    if(level.lights[i].mode!=='steady')assert.equal(lamp['light/lamp'].intensity,level.lights[i].power)
  }
})

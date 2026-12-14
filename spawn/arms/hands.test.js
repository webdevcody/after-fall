import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { readFileSync } from 'node:fs'
import { Euler, Matrix4, Vector3 } from 'three'
import { build } from 'esbuild'
import { cases } from '../../shared/case-marks.js'
import { equipment, playerState } from '../../shared/campaign.js'

// Exercise Spawn's local stock renderer with the same actor identity and
// shape used by a remote room. Supply snapshots may skip a hidden interval.
async function fixture(){
  const path = name => fileURLToPath(new URL(name, import.meta.url))
  const {outputFiles} = await build({
    bundle:true, write:false, platform:'neutral', format:'iife', globalName:'adapter',
    entryPoints:[path('../native/hands.js')],
    plugins:[{
      name:'localPoses',
      setup(b) {
        b.onResolve({filter:/^\.\/assets\.js$/},()=>({path:'poses',namespace:'mock'}))
        b.onLoad({filter:/.*/,namespace:'mock'},()=>({
          contents:"export {default as poses} from './poses.json'", resolveDir:path('./')
        }))
      }
    }]
  })
  const actors = new Set()
  const device={
    me:{reduceFlashing:false},
    spawn(a){
      a.at={x:a.at[1],y:a.at[2],z:a.at[3]}
      if(a.rotation)a.rotation={x:0,y:a.rotation[1],z:0}
      actors.add(a)
      return a
    },
    destroy(a){assert.ok(actors.delete(a),'actor removed once')}
  }
  runInNewContext(outputFiles[0].text,device)
  const state={...playerState(),mode:'playing',time:3,shotAt:-100,swingAt:-100,weaponAt:-100}
  const pickup={x:-1,z:2,floorY:.15,readyAt:0,heading:0,type:'sword'}
  const game={state,supplies:[pickup]}
  const eye={camera:1.35}
  const step=()=>{state.time+=1/60;device.adapter.hands(game,eye,1/60)}
  return {actors,pickup,state,eye,step,clear:()=>device.adapter.hands(null,eye,0)}
}

// Collect camera-side vertices from the actual baked meshes. The far end
// of the silhouette cannot reach the near plane in these poses.
function foreground(id){
  const bytes=readFileSync(new URL('./'+id+'.glb',import.meta.url))
  const end=20+bytes.readUInt32LE(12)
  const file=JSON.parse(bytes.toString('utf8',20,end))
  const vertices=[]
  for(const mesh of file.meshes)for(const part of mesh.primitives){
    const pos=file.accessors[part.attributes.POSITION]
    const buffer=file.bufferViews[pos.bufferView]
    const start=end+8+(buffer.byteOffset||0)+(pos.byteOffset||0)
    for(let i=0;i<pos.count;i++){
      const offset=start+i*(buffer.byteStride||12)
      const z=bytes.readFloatLE(offset+8)
      if(z>0)vertices.push(new Vector3(bytes.readFloatLE(offset),bytes.readFloatLE(offset+4),z))
    }
  }
  return vertices
}

test('long foreground silhouettes clear the camera near plane through motion and zoom',async()=>{
  const {actors,state,eye,step,clear}=await fixture()
  const vertex=new Vector3()
  const near=.05
  for(const id of ['ak','carbine','scatter']){
    state.weapon=id
    const points=foreground(id)
    let minimum=Infinity
    for(let i=0;i<240;i++){
      state.aiming=i>=16&&i<48
      state.running=state.moving=i>=76&&i<100
      state.reloading=i>=110&&i<220
      if(i===110){state.reloadAt=state.time;state.reloadDuration=1.85}
      const fov=(state.aiming?56:state.running?85:82)*Math.PI/180
      eye.camera+=(fov-eye.camera)*(1-Math.exp(-14/60))
      step()
      const item=[...actors].find(a=>a['hand'+id])
      for(const a of actors)if(a.handcradle||a.handleft||a.handright)assert.equal(a.size[2],item.size[2])
      const {rotation:r,at,size}=item
      const matrix=new Matrix4().makeRotationFromEuler(new Euler(-r.x,r.y-Math.PI,-r.z,'YXZ'))
        .scale(new Vector3().setScalar(size[2])).setPosition(at.x,at.y,at.z)
      const slope=Math.tan(eye.camera/2)
      for(const point of points){
        vertex.copy(point).applyMatrix4(matrix)
        const h=-vertex.z*slope
        if(Math.abs(vertex.x)<h*16/9&&Math.abs(vertex.y)<h)minimum=Math.min(minimum,-vertex.z)
      }
    }
    assert.ok(minimum>near&&Number.isFinite(minimum),id+' nearest visible depth '+minimum)
  }
  clear()
})

test('native pickup swaps replace visible models on the same node even when updates skip cooldown',async()=>{
  const {actors,pickup,state,step,clear}=await fixture()
  for(const id of Object.keys(cases)){
    const spec=cases[id]
    pickup.type=id
    step()
    const boxes=[...actors].filter(a=>a.handcase)
    assert.equal(boxes.length,1)
    const [box]=boxes
    assert.equal(box.handcase.kind,id)
    assert.equal(box.rotation.y,0)
    assert.deepEqual(Array.from(box.size),[spec.length,spec.height,spec.width])
    const props=[...actors].filter(a=>a.handwide||a.handlong||Object.keys(a).some(k=>k.endsWith('World')&&a[k]))
    assert.equal(props.length,spec.scale?1:0,id)
    if(spec.scale){
      const key=id==='scatter'?'handwide':id==='carbine'?'handlong':'hand'+id+'World'
      assert.equal(props[0][key],true)
      assert.equal(props[0].at.y,pickup.floorY+spec.height)
      assert.ok(props[0].size.every(n=>Number.isFinite(n)&&n>0))
    }
    step()
    assert.ok(actors.has(box),'unchanged stock reused')
  }
  pickup.readyAt=state.time+.5
  step()
  assert.equal([...actors].filter(a=>a.handcase).length,0)
  state.time+=.6
  step()
  assert.equal([...actors].filter(a=>a.handcase).length,1)
  clear()
  assert.equal(actors.size,0)
})

test('native hand props are exclusive through the whole loadout and clear on leaving play',async()=>{
  const {actors,state,step,clear}=await fixture()
  for(const id in equipment){
    state.weapon=id
    step()
    const hands=[...actors].filter(a=>'handpistol' in a)
    assert.equal(hands.length,1)
    assert.equal(hands[0]['hand'+id],true)
    assert.equal(Object.keys(equipment).filter(name=>hands[0]['hand'+name]).length,1)
    assert.ok(Object.values(hands[0].at).every(Number.isFinite))
    const support=[...actors].filter(a=>a.handfree||a.handsupport||a.handcradle)
    assert.equal(support.length,1)
    assert.equal(!!support[0].handcradle,['ak','carbine','scatter'].includes(id))
  }
  state.pinned=state.grabbed=true
  for(let i=0;i<10;i++)step()
  assert.ok([...actors].some(a=>a.handpush))
  assert.ok(![...actors].some(a=>a.handfree||a.handsupport||a.handcradle))
  state.pinned=state.grabbed=false
  state.shoveAt=state.time
  for(let i=0;i<33;i++)step()
  assert.ok([...actors].some(a=>a['hand'+state.weapon]))
  assert.ok(![...actors].some(a=>a.handpush))
  state.mode='menu'
  step()
  assert.equal(actors.size,0)
  clear()
  assert.equal(actors.size,0)
})

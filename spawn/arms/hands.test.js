import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { readFileSync } from 'node:fs'
import { Euler, Matrix4, Quaternion, Vector3 } from 'three'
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
          contents:"export {default as poses} from './poses.json'; export {default as layout} from '../arena/layout.json'", resolveDir:path('./')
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
  const camera={position:{x:1.15,y:1.57,z:22.82},rotation:{x:0,y:0}}
  const game={state,supplies:[pickup],camera,enemies:[]}
  const eye={camera:1.35}
  const step=(dt=1/60)=>{state.time+=dt;device.adapter.hands(game,eye,dt)}
  return {actors,pickup,state,eye,step,camera,enemies:game.enemies,clear:()=>device.adapter.hands(null,eye,0)}
}

// Use the shipped mesh so the test covers each end of the silhouette.
function verticesOf(id){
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
      vertices.push(new Vector3(bytes.readFloatLE(offset),bytes.readFloatLE(offset+4),z))
    }
  }
  return vertices
}

function modelMatrix({rotation:r,at,size}){
  return new Matrix4().makeRotationFromEuler(new Euler(-r.x,r.y-Math.PI,-r.z,'YXZ'))
    .scale(new Vector3().setScalar(size[2])).setPosition(at.x,at.y,at.z)
}

for(const id of ['ak','carbine','scatter'])test('baked '+id+' stays vertical at screen center through repeated focus',async()=>{
  const {actors,state,eye,step,clear}=await fixture()
  const base=JSON.parse(readFileSync(new URL('./poses.json',import.meta.url)))[id]
  const origin=new Vector3(base.x,base.y,-base.depth).sub(new Vector3(...base.pivot))
  const undo=new Quaternion(...base.orientation).invert()
  const sections=[.0479,.0516,.05385,.05525,.0569,.05812,.05911,.06019].map(z=>({z,points:[]}))
  for(const point of verticesOf(id)){
    const local=point.clone().add(origin).applyQuaternion(undo)
    // The attached glove reaches a little farther back than the metal.
    assert.ok(local.z<.101,'extended case silhouette in camera model')
    if(local.y>-.016)assert.ok(local.z<.061)
    for(const section of sections)if(Math.abs(section.z-local.z)<1e-6)section.points.push(point)
  }
  state.weapon=id
  for(let i=0;i<180;i++){
    state.moving=i>20
    state.aiming=i<70||i>=110
    eye.camera=(state.aiming?56:82)*Math.PI/180
    step()
    if(i!==66&&i!==174)continue
    const item=[...actors].find(a=>a['hand'+id])
    const matrix=modelMatrix(item),slope=Math.tan(eye.camera/2)
    for(const {points} of sections){
      assert.ok(points.length>=20)
      const projected=points.map(p=>p.clone().applyMatrix4(matrix)).sort((a,b)=>a.x-b.x)
      const a=projected[0],b=projected.at(-1)
      assert.ok(Math.abs(a.x/a.z+b.x/b.z)*180/slope<.01,'baked center drift')
      assert.ok(Math.abs(a.y/a.z-b.y/b.z)*360/slope<.01,'baked tilt')
    }
  }
  clear()
})

test('baked long silhouettes stay off the jacket and clear the near plane during buffered zoom',async()=>{
  const {actors,state,eye,step,clear}=await fixture()
  const poses=JSON.parse(readFileSync(new URL('./poses.json',import.meta.url)))
  const sleeve=verticesOf('right')
  const v=new Vector3()
  for(const id of ['ak','carbine','scatter']){
    state.weapon=id
    const base=poses[id]
    const origin=new Vector3(base.x,base.y,-base.depth).sub(new Vector3(...base.pivot))
    const undo=new Quaternion(...base.orientation).invert()
    const local=p=>p.add(origin).applyQuaternion(undo)
    // Match the height test in the Three.js camera, relative to the pivot.
    // Baked geometry includes the fitted hand, so isolate the upper curve.
    let limit=Infinity
    const rear=verticesOf(id).filter(point=>{
      local(v.copy(point))
      if(v.z<.0479||v.y<-.016)return false
      limit=Math.min(limit,v.y)
      return true
    })
    assert.ok(rear.length>0)
    let clearance=Infinity,nearest=Infinity
    for(const lag of [.04,.085]){
      for(let i=-24;i<48;i++){
        state.aiming=i>=0
        // The local pose reacts now. The scene camera receives its delayed
        // 82 to 56 degree blend after the host interpolation interval.
        const elapsed=Math.max(0,(i+1)/60-lag)
        eye.camera=(56+26*Math.exp(-14*elapsed))*Math.PI/180
        step()
        if(i<0)continue
        const held=[...actors].find(a=>a['hand'+id])
        const arm=[...actors].find(a=>a.handright)
        const matrix=modelMatrix(held),slope=Math.tan(eye.camera/2)
        for(const point of rear){
          v.copy(point).applyMatrix4(matrix)
          const h=-v.z*slope
          if(Math.abs(v.x)<h*2.4&&Math.abs(v.y)<h)nearest=Math.min(nearest,-v.z)
        }
        const relative=matrix.invert().multiply(modelMatrix(arm))
        for(const point of sleeve){
          local(v.copy(point).applyMatrix4(relative))
          clearance=Math.min(clearance,limit-v.y)
        }
      }
    }
    assert.ok(clearance>0&&Number.isFinite(clearance),id+' jacket clearance '+clearance)
    assert.ok(nearest>.05&&Number.isFinite(nearest),id+' buffered near depth '+nearest)
  }
  clear()
})

test('long foreground silhouettes clear both the camera near plane and east arch wall',async()=>{
  const {actors,state,eye,step,camera,clear}=await fixture()
  const vertex=new Vector3()
  const near=.05
  for(const id of ['ak','carbine','scatter']){
    state.weapon=id
    const points=verticesOf(id)
    let minimum=Infinity
    let farthest=0
    camera.rotation.y=-Math.PI/2
    camera.position.z=-13.34
    for(let i=0;i<480;i++){
      camera.position.x=Math.min(20.0785,18.26+Math.max(0,i-201)*2.85/60)
      const phase=i%240
      state.aiming=phase>=16&&phase<48
      state.running=state.moving=phase>=76&&phase<100
      state.reloading=phase>=110&&phase<220
      if(phase===110){state.reloadAt=state.time;state.reloadDuration=1.85}
      const fov=(state.aiming?56:state.running?85:82)*Math.PI/180
      eye.camera+=(fov-eye.camera)*(1-Math.exp(-14/60))
      step()
      const item=[...actors].find(a=>a['hand'+id])
      for(const a of actors)if(a.handcradle||a.handleft||a.handright)assert.equal(a.size[2],item.size[2])
      const matrix=modelMatrix(item)
      const slope=Math.tan(eye.camera/2)
      for(const point of points){
        vertex.copy(point).applyMatrix4(matrix)
        if(i>=240)farthest=Math.max(farthest,-vertex.z)
        const h=-vertex.z*slope
        if(Math.abs(vertex.x)<h*16/9&&Math.abs(vertex.y)<h)minimum=Math.min(minimum,-vertex.z)
      }
    }
    assert.ok(minimum>near&&Number.isFinite(minimum),id+' nearest visible depth '+minimum)
    assert.ok(farthest>0&&farthest<.22,id+' crossed the wall at '+farthest)
  }
  clear()
})

test('a corner, post or moving actor lowers the pose smoothly, then clears after a pin',async()=>{
  const {actors,state,step,camera,enemies,clear}=await fixture()
  state.weapon='ak'
  const travel=n=>{for(let i=0;i<n;i++)step()}
  travel(4)
  const item=[...actors].find(a=>a.handak)
  const original={...item.at}
  const scale=item.size[2]
  // Face the outer corner of the eastern arch, then turn away in place.
  const diagonal=.22/Math.sqrt(2)
  Object.assign(camera.position,{x:20.2985-diagonal,z:-9.48+diagonal})
  camera.rotation.y=-Math.PI/4
  travel(24)
  assert.ok(item.size[2]<.2)
  camera.rotation.y+=Math.PI
  travel(60)
  assert.equal(item.size[2],scale)
  // A cylindrical post south of the start, approached along the center.
  Object.assign(camera.position,{x:-4.9,z:16.08+.47+.22})
  camera.rotation.y=0
  travel(28)
  assert.ok(item.size[2]<.2)
  Object.assign(camera.position,{x:1.15,z:22.82})
  travel(60)
  assert.equal(item.size[2],scale)
  const enemy={x:1.15,y:0,z:21.67,scale:1,hp:1}
  enemies.push(enemy)
  for(let i=0;i<40;i++){
    const before=item.size[2]
    enemy.z+=.016
    step()
    assert.ok(item.size[2]<=before&&before-item.size[2]<.035)
  }
  assert.ok(item.size[2]<.2)
  state.pinned=state.grabbed=true
  travel(15)
  assert.ok(item.handpush&&!item.handak)
  state.pinned=state.grabbed=false
  state.shoveAt=state.time
  enemy.z-=2
  travel(60)
  assert.ok(item.handak&&!item.handpush)
  assert.equal(item.size[2],scale)
  assert.deepEqual(item.at,original)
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

test('sword camera pieces clear the lens and the eastern wall on all three animations',async()=>{
  const {camera,state,actors,eye,step,clear,enemies}=await fixture()
  const geometry=Object.fromEntries(['sword','right','left','free'].map(id=>[id,verticesOf(id)]))
  state.weapon='sword'
  camera.rotation.y=-Math.PI/2
  camera.position.z=-13.34
  eye.camera=82*Math.PI/180
  const q=new Vector3()
  const slope=Math.tan(eye.camera/2)
  for(const x of [18.3,20.0785]){
    camera.position.x=x
    for(let n=0;n<30;n++)step()
    let nearest=Infinity,farthest=0
    for(let combo=0;combo<3;combo++){
      state.swingAt=state.time
      for(let i=0;i<47;i++){
        if(i===14&&combo!==1)state.hitAt=state.time+1/60
        step()
        const held=[...actors].find(a=>a.handsword)
        for(const [id,points] of Object.entries(geometry)){
          const actor=[...actors].find(a=>a['hand'+id])
          assert.equal(actor.size[2],held.size[2])
          const matrix=modelMatrix(actor)
          for(const p of points){
            q.copy(p).applyMatrix4(matrix)
            const half=-q.z*slope
            if(Math.abs(q.x)>half*2.4||Math.abs(q.y)>half)continue
            nearest=Math.min(nearest,-q.z)
            farthest=Math.max(farthest,-q.z)
          }
        }
      }
    }
    assert.ok(Number.isFinite(nearest)&&nearest>.05,'near-plane cut at '+nearest)
    if(x>20)assert.ok(farthest>0&&farthest<.22,'wall overlap at '+farthest)
  }
  camera.position.x=18.3
  for(let n=0;n<45;n++)step()
  const held=[...actors].find(a=>a.handsword)
  const open=held.size[2]
  enemies.push({x:18.84,z:camera.position.z,y:0,hp:10,scale:1})
  for(let n=0;n<18;n++)step()
  assert.ok(held.size[2]<open)
  enemies[0].hp=0
  for(let n=0;n<55;n++)step()
  assert.equal(held.size[2],open)
  state.grabbed=state.pinned=true
  for(let n=0;n<9;n++)step()
  assert.ok(!held.handsword&&held.handpush)
  clear()
})

test('a sprint ending at the service wall cannot clip the moving sword on the contact frame',async()=>{
  const points=verticesOf('sword')
  const wall=20.2985,q=new Vector3()
  for(const rate of [12,30,60,120]){
    const {camera,state,actors,eye,step,clear}=await fixture()
    const dt=1/rate
    state.weapon='sword'
    camera.rotation.y=-Math.PI/2
    camera.position.z=-12.2
    eye.camera=82*Math.PI/180
    for(let arc=0;arc<3;arc++){
      state.running=state.moving=true
      camera.position.x=wall-.79
      for(let i=0;i<Math.floor(rate*.4);i++)step(dt)
      state.swingAt=state.time+dt
      for(let frame=0;frame<=Math.ceil(rate*equipment.sword.cadence);frame++){
        const gap=Math.min(.79,Math.max(.22,.22+(.25-frame*dt)*5.1))
        camera.position.x=wall-gap
        state.running=state.moving=gap>.22
        step(dt)
        assert.equal(state.pose.combo,arc)
        if(gap>.45)continue
        const matrix=modelMatrix([...actors].find(a=>a.handsword))
        let far=0
        for(const p of points)far=Math.max(far,-q.copy(p).applyMatrix4(matrix).z)
        assert.ok(far<gap,rate+' Hz, arc '+arc+', frame '+frame+' crossed the wall by '+(far-gap))
      }
    }
    clear()
  }
})

test('compact cuffs clear the near plane through kick, focus and replacement in open and tight views',async()=>{
  const {actors,state,camera,eye,step,clear}=await fixture()
  const sleeves=['left','right','support'].map(id=>[id,verticesOf(id)])
  const v=new Vector3()
  camera.rotation.y=-Math.PI/2
  camera.position.z=-12.2
  for(const id of ['pistol','deagle']){
    state.weapon=id
    const samples=[...sleeves,[id,verticesOf(id)]]
    for(const wall of [false,true]){
      camera.position.x=wall?20.0785:18
      let near=Infinity,far=0
      for(let i=-55;i<196;i++){
        state.aiming=i>=20&&i<60
        if(i===0||i===52)state.shotAt=state.time
        state.reloading=i>=73
        if(i===73){state.reloadAt=state.time;state.reloadDuration=equipment[id].reload}
        const fov=(state.aiming?56:82)*Math.PI/180
        eye.camera+=(fov-eye.camera)*(1-Math.exp(-14/60))
        step()
        if(i<0)continue
        const slope=Math.tan(eye.camera/2)
        const size=[...actors].find(a=>a['hand'+id]).size[2]
        for(const [key,points] of samples){
          const actor=[...actors].find(a=>a['hand'+key])
          assert.equal(actor.size[2],size)
          const matrix=modelMatrix(actor)
          for(const point of points){
            v.copy(point).applyMatrix4(matrix)
            const h=-v.z*slope
            if(Math.abs(v.x)<h*2.4&&Math.abs(v.y)<h){
              near=Math.min(near,-v.z)
              far=Math.max(far,-v.z)
            }
          }
        }
      }
      assert.ok(near>.05&&Number.isFinite(near),id+' sleeve near '+near)
      if(wall)assert.ok(far<.22,id+' reached wall '+far)
    }
  }
  clear()
})

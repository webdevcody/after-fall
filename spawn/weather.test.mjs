import test from 'node:test'
import assert from 'node:assert/strict'
import { weather, buffers, textures } from './native/weather.js'
import {lens} from '../shared/lighting.js'

test('a pin caps shutter trails after projection and restores them without a release flash', t => {
  globalThis.me = { reduceMotion: false }
  globalThis.spawn = record => record
  globalThis.destroy = () => {}
  globalThis.gpu = { writeBuffer() {} }
  globalThis.canvas = {}
  t.after(() => {
    weather(null, {}, 0)
    for (const key of ['me', 'spawn', 'destroy', 'gpu', 'canvas']) delete globalThis[key]
  })
  for (const [width, height, fps] of [[1280, 720, 30], [390, 844, 60], [1920, 1080, 144]]) {
    Object.assign(canvas, { width, height })
    const state = { mode: 'playing', time: 0, pinned: false, health: 100 }
    const rotation = { x: 0, y: 0, z: 0 }
    const game = { state, camera: { position: { x: 0, y: 1.57, z: 0 }, rotation } }
    const advance = change => {
      rotation.x += change
      rotation.y += change
      state.time += 1 / fps
      weather(game, {}, 1 / fps)
      const f = buffers.weatherFrame
      return Math.min(lens.trail, Math.hypot(f[16] * height / width, f[17], f[18]))
    }
    assert.equal(advance(0), 0)
    const normal = advance(.003)
    state.pinned = true
    assert.ok(Math.abs(advance(.003) - normal * .25) < 1e-7)
    assert.ok(Math.abs(advance(.77) - lens.trail * .25) < 1e-7)
    state.pinned = false
    let trail = advance(-.003)
    assert.ok(Math.abs(trail - normal * (.25 + 3 / fps)) < 1e-7)
    for (let frame = 0; frame <= fps / 4; frame++) {
      const next = advance(-.003)
      assert.ok(next >= trail - 1e-7 && next - trail <= normal * .11)
      trail = next
    }
    assert.ok(Math.abs(trail - normal) < 1e-7)
    me.reduceMotion = state.pinned = true
    assert.equal(advance(.7), 0)
    me.reduceMotion = false
  }
})

test('native weather tracks a single torch and freezes capture values on pause',t=>{
  const lamps=[],frames=[],gone=[]
  globalThis.me={reduceMotion:false,reduceFlashing:false}
  globalThis.spawn=record=>{ lamps.push(record);return record }
  globalThis.destroy=lamp=>gone.push(lamp)
  globalThis.gpu={writeBuffer:data=>frames.push(data.slice())}
  t.after(()=>{
    delete globalThis.me
    delete globalThis.spawn
    delete globalThis.destroy
    delete globalThis.gpu
  })
  const camera={position:{x:2,y:1.57,z:7},rotation:{x:0,y:Math.PI-.018}}
  const state={mode:'playing',time:0,flashlight:true,hurtAt:-1}
  const game={state,camera}
  for(let i=0;i<15;i++)weather(game,{},1/60)
  assert.equal(lamps.length,1)
  const lamp=lamps[0]
  assert.ok(lamp['light/lamp'].intensity>80)
  assert.ok(lamp['light/lamp'].castShadow)
  assert.equal(lamp.at[0],1)
  const angle=lamp.rotation[1]
  camera.rotation.y=-Math.PI+.018
  weather(game,{},1/60)
  assert.ok(Math.abs(lamp.rotation[1]-angle)<.035)
  assert.equal(frames.length,16)
  assert.ok(Math.abs(buffers.weatherFrame[16])<.021,'camera yaw did not wrap')
  assert.equal(buffers.weatherFrame[19],1)
  state.mode='paused'
  weather(game,{},1)
  assert.equal(frames.length,16)
  assert.deepEqual(buffers.weatherFrame,frames.at(-1))
  state.mode='playing'
  state.flashlight=false
  state.time=15.31
  weather(game,{},.1)
  const first=buffers.weatherFrame[1]
  assert.ok(first>.35)
  state.time+=24.7
  weather(game,{},.1)
  assert.ok(Math.abs(first-buffers.weatherFrame[1])<1e-4)
  assert.equal(lamp['light/lamp'].intensity,0)
  assert.ok(buffers.weatherFrame.every(Number.isFinite))
  assert.equal(textures.weatherNoise.source.length,128*128*4)
  for (const [x,z] of [[-8,10],[17,-11],[-16,9],[15,15]]) {
    camera.position={x,y:1.57,z}
    weather(game,{},1/60)
    assert.equal(buffers.weatherFrame[3],0,'rain under a roof')
  }
  camera.position={x:15.83,y:1.57,z:-12}
  weather(game,{},1/60)
  assert.ok(Math.abs(buffers.weatherFrame[3]-.45)<1e-4)
  camera.position.x=0
  camera.rotation.z=.02
  state.aiming=true
  weather(game,{},1/60)
  assert.equal(buffers.weatherFrame[3],1)
  assert.equal(buffers.weatherFrame[2],1)
  assert.ok(buffers.weatherFrame[18]>.009)
  state.aiming=false
  globalThis.me={reduceMotion:true,reduceFlashing:true}
  camera.rotation.y=1
  weather(game,{},1/60)
  assert.equal(buffers.weatherFrame[1],0)
  assert.equal(buffers.weatherFrame[2],0)
  assert.ok(buffers.weatherFrame[3]<.4)
  assert.ok(buffers.weatherFrame.slice(16,19).every(v=>v===0))
  assert.ok(Math.abs(buffers.weatherFrame[4]+Math.sin(.954)*Math.cos(.059))<1e-4)
  // A bright fixture behind the camera cannot close the iris.
  camera.rotation={x:0,y:0,z:0}
  const lampAhead={lights:[{x:0,y:1.57,z:-14,power:110}]}
  const lampBehind={lights:[{x:0,y:1.57,z:-10,power:110}]}
  state.time=12
  for(let i=0;i<32;i++)weather(game,lampBehind,.1)
  const shade=buffers.weatherFrame[23]
  weather(game,lampAhead,.1)
  const firstClose=buffers.weatherFrame[23]
  assert.ok(firstClose<shade)
  weather(game,lampAhead,.1)
  const secondClose=buffers.weatherFrame[23]
  assert.ok(secondClose<firstClose)
  weather(game,lampBehind,.1)
  assert.ok(buffers.weatherFrame[23]>secondClose && buffers.weatherFrame[23]<shade)
  state.progress=0
  state.time=77.5
  weather(game,{},1/60)
  assert.equal(buffers.weatherFrame[21],.5)
  state.time=206
  weather(game,{},1/60)
  assert.equal(buffers.weatherFrame[21],1)
  state.mode='dead'
  state.deathElapsed=1.56
  weather(game,{},1/60)
  assert.ok(Math.abs(buffers.weatherFrame[14]-.86)<1e-5)
  state.mode='playing'
  state.health=100
  weather(game,{},1/60)
  assert.equal(buffers.weatherFrame[11],0)
  state.health=35
  for(let i=0;i<60;i++)weather(game,{},1/60)
  const tint=buffers.weatherFrame[11]
  assert.ok(tint>.5 && tint<1)
  state.mode='paused'
  state.teamSize=2
  state.health=100
  weather(game,{},1/60)
  assert.ok(buffers.weatherFrame[11]>0 && buffers.weatherFrame[11]<tint)
  state.mode='playing'
  weather({...game},{},1/60)
  assert.equal(lamps.length,2)
  assert.deepEqual(gone,[lamp])
  weather(null,{},1/60)
  assert.equal(gone.length,2)
  assert.ok(buffers.weatherFrame.every(x=>x===0))
})

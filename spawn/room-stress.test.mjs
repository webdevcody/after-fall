import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { build } from 'esbuild'
import { plan } from './build.mjs'
import { sample, buttons, readSeat, readEnemy } from './native/wire.js'

async function authority(players) {
  const { files } = await plan()
  const bundle = await build({
    bundle:true, entryPoints:['matchState.js'], format:'iife', globalName:'authority',
    write:false, platform:'neutral', logLevel:'silent', plugins:[{
      name:'staged room',
      setup(plugin) {
        plugin.onResolve({filter:/.*/}, ({path}) => ({path:path.replace(/^\.\//,''),namespace:'native'}))
        plugin.onLoad({filter:/.*/}, ({path}) => ({contents:files.get(path)}))
      }
    }]
  })
  // Audit each write *before* the publisher's last-good-value guard. Passing
  // only the received frame could hide NaNs discarded by the transport.
  function CheckedFloats(length) {
    return new Proxy(new Float32Array(length), {
      get(array,key) { return array[key] },
      set(array,key,value) {
        array[key] = value
        if (!Number.isFinite(array[key])) assert.fail('Invalid raw packet value at '+key+' of '+length)
        return true
      }
    })
  }
  const world = { having: () => players, Float32Array: CheckedFloats }
  runInNewContext('let seed=345; Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);\n'+bundle.outputFiles[0].text, world)
  const { schema, step } = world.authority
  const matchState = {}
  for (const [key, type] of Object.entries(schema)) {
    const n = /^f32\[(\d+)\]$/.exec(type)
    matchState[key] = n ? new Float32Array(+n[1]) : type === 'player' ? null : 0
  }
  return { matchState, tick: dt => step({matchState},dt) }
}

function member(id) {
  const arena = { session:1, pulse:0, extra:0, heartbeat:0, down:0, look:{turn:0,tilt:0},
    move:{right:0,forward:0}, alternate:{}, bestWave:0, bestScore:0 }
  for (const button of buttons) arena[button]={}
  return {player:{name:'Seat '+id},arena}
}

// Exercise the exact packed referee without reaching through to the match.
// A client may idle for many seconds, disappear or restart while others play.
test('all server values remain finite across four seats, idle joins, re-entry and room resets', async () => {
  const players = Array.from({length:4},(_,i)=>member(i))
  const {matchState:m,tick} = await authority(players)
  let largest=0, casualties=0, maxScore=0
  for (let i=0; i<1600; i++) {
    if (i===430 || i===1100) players.length=0
    if (i===460 || i===1130) players.push(...Array.from({length:4},(_,k)=>member(k)))
    if (i===680) players[2].arena.session++
    if (i===770) players.reverse()
    for (const [k,{arena:a}] of players.entries()) {
      if (k===2 && i%500>220) continue
      a.heartbeat++
      const local=readSeat(m.seats,k,{})
      const target=m.count?readEnemy(m.infected,0):null
      if(target) {
        a.look.turn=Math.atan2(local.x-target.x,local.z-target.z)
        a.look.tilt=Math.atan2(target.y+1.5*target.scale-local.cameraY,
          Math.hypot(local.x-target.x,local.z-target.z))
      }
      const fight=i>460 && i<1080
      a.move.right=fight?Math.sin(i*.014+k):0
      a.move.forward=fight?Math.cos(i*.013+k):0
      sample(a,{ start:i%19===1, jump:fight&&i%21===1, fire:fight&&i%5===0,
        pause:i%300===41||i%300===45,reload:fight&&i%67===0,held:{aim:fight} })
    }
    tick([.1,.09,.05,1/60][i%4])
    for (const key of ['infected','seats','stock']) {
      const data=m[key]
      for(let j=0;j<data.length;j++) if(!Number.isFinite(data[j])) {
        assert.fail('Nonfinite '+key+'['+j+'] at frame '+i+', round '+m.round)
      }
    }
    largest=Math.max(largest,m.count)
    for(let k=0;k<players.length;k++){
      const state=readSeat(m.seats,k,{})
      if(state.mode==='dead')casualties++
      maxScore=Math.max(maxScore,state.score)
    }
  }
  assert.ok(m.round>=3 && largest>=6 && largest<=30)
  assert.ok(casualties && maxScore>0)
})

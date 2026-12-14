import test from 'node:test'
import assert from 'node:assert/strict'
import {director,waveDuration,waveAt,maxEnemies,pointsForKill,spawnPicker,waveBonus} from './director.js'

test('wave pressure increases within each wave and across waves',()=>{
  let lastStart=0,lastEnd=0,lastCap=0
  for(let i=0;i<25;i++){
    const start=waveAt(i*waveDuration),end=waveAt((i+1)*waveDuration-.01)
    assert.equal(start.wave,i+1)
    assert.ok(start.spawnsPerSecond>lastStart)
    assert.ok(end.spawnsPerSecond>lastEnd)
    assert.ok(end.spawnsPerSecond>=start.spawnsPerSecond*2.6)
    assert.ok(start.capacity>=lastCap)
    assert.ok(end.capacity<=maxEnemies)
    lastStart=start.spawnsPerSecond;lastEnd=end.spawnsPerSecond;lastCap=end.capacity
  }
})

test('surviving enemies do not gate the next wave; spawning continues at cap',()=>{
  const tick=director(()=>.75)
  let live=0,recycled=0
  const waves=[]
  for(let i=0;i<180*60;i++){
    tick(i/60,live,(_kind,_id,recycle)=>{
      if(recycle)recycled++
      else live++
      assert.ok(live<=maxEnemies)
      return true
    },({wave})=>waves.push(wave))
    if(i===0)assert.equal(live,3)
  }
  assert.deepEqual(waves,[1,2,3,4])
  assert.equal(live,maxEnemies)
  assert.ok(recycled>100)
})

test('blocked entries never build a backlog and a cleared map gets immediate pressure',()=>{
  const tick=director()
  const quiet=()=>{}
  for(let i=0;i<1200;i++)tick(i/30,8,()=>false,quiet)
  let arrived=0
  const enter=()=>{arrived++;return true}
  tick(41,2,enter,quiet)
  assert.equal(arrived,1)
  tick(41.01,0,enter,quiet)
  assert.equal(arrived,2)
})

test('at cap only concealed nearby arrivals qualify and refused points retry safely',()=>{
  const accepted=[]
  const pick=spawnPicker({
    level:{height:()=>0,spawnPoints:[[0,-12],[0,-2],[0,30],[0,9],[4,8]]},
    camera:{position:{x:0,z:0},rotation:{y:0}},
    state:{time:16},visible:()=>true,
    survivors:{recycle:(x,z)=>{accepted.push(z);return accepted.length===2}}
  },()=>.5)
  assert.ok(pick('zombie',10,true))
  assert.deepEqual(accepted.sort((a,b)=>a-b),[8,9])
})

test('score distinguishes enemy types and bonuses',()=>{
  assert.equal(pointsForKill({kind:'zombie'},'pistol'),100)
  assert.equal(pointsForKill({kind:'mutant',headshot:true},'carbine'),225)
  assert.equal(pointsForKill({kind:'zombie'},'knife'),175)
})

test('survival rewards reflect completed waves, including no bonus at entry',()=>{
  assert.deepEqual([0,1,2,3].map(waveBonus),[0,250,500,750])
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {playerState,playerActions,pickupCooldown,records,keepRecords} from './campaign.js'
import {move,visible} from './navigation.js'

function fixture(){
  const state=playerState()
  const input={pressed:new Set(),fire:false,aim:false}
  const events=[],hits=[]
  const actions=playerActions({state,input,emit:name=>events.push(name),survivors:{attack:kind=>hits.push(kind)}})
  function tick(dt,...pressed){
    input.pressed=new Set(pressed)
    actions.update(dt)
  }
  return {state,input,events,hits,tick,actions}
}

test('reload uses game time, transfers only what is available and suppresses attacks',()=>{
  const {state,tick,hits,events}=fixture()
  state.inventory.pistol.ammo=3
  state.inventory.pistol.reserve=4
  tick(.01,'Mouse0')
  tick(.01,'KeyR')
  tick(1.60,'Digit2','Mouse0')
  assert.equal(state.ammo,2)
  assert.equal(state.reloading,true)
  assert.deepEqual(hits,['pistol'])
  tick(.06)
  assert.equal(state.reloading,false)
  assert.equal(state.ammo,6)
  assert.equal(state.reserve,0)
  assert.deepEqual(events,['shot','reload','reloadEnd'])
})

test('one melee contact per swing, with a delay and a recovery window',()=>{
  const {tick,hits,events}=fixture()
  tick(.01,'Digit2')
  tick(.3,'Mouse0')
  tick(.18,'Mouse0')
  assert.deepEqual(hits,[])
  tick(.02,'Mouse0')
  assert.deepEqual(hits,['knife'])
  tick(.4,'Mouse0')
  assert.deepEqual(events,['weapon','swing'])
  tick(.1,'Mouse0')
  tick(.2)
  assert.deepEqual(hits,['knife','knife'])
})

test('empty magazine feedback plays once per press',()=>{
  const {state,input,tick,hits,events}=fixture()
  state.inventory.pistol.ammo=0
  input.fire=true
  tick(.1)
  tick(.4)
  input.fire=false
  tick(.1)
  tick(.01,'Mouse0')
  assert.deepEqual(hits,[])
  assert.deepEqual(events,['empty','empty'])
})

test('a grab interrupts reload and a single shove creates a brief recovery',()=>{
  const {state,tick,hits,actions,events}=fixture()
  tick(.01,'Mouse0')
  tick(.01,'KeyR')
  state.grabbed=true
  actions.interrupt()
  tick(3,'Mouse0')
  assert.equal(state.reloading,false)
  assert.equal(state.ammo,11)
  assert.deepEqual(events,['shot','reload','reloadCancel'])
  state.grabbed=false
  actions.interrupt(true)
  tick(.1,'Mouse0')
  assert.deepEqual(hits,['pistol'])
  tick(.4,'Mouse0')
  assert.equal(hits.length,2)
})

test('each pickup unlocks a slot with its own supply and duplicates top it up',()=>{
  const {state,tick,hits,actions}=fixture()
  tick(.01,'Digit4')
  assert.equal(state.weapon,'pistol')
  assert.equal(actions.collect({type:'scatter'}),1)
  tick(.35,'Mouse0')
  assert.equal(state.ammo,5)
  assert.equal(actions.collect({type:'carbine'}),1)
  tick(.35,'Mouse0')
  assert.equal(state.ammo,23)
  tick(.4,'Digit3')
  assert.equal(state.ammo,5)
  assert.equal(actions.collect({type:'scatter'}),12)
  assert.equal(state.reserve,30)
  tick(.1,'KeyQ')
  assert.equal(state.weapon,'carbine')
  assert.deepEqual(hits,['scatter','carbine'])
  const fresh=playerState()
  assert.equal(fresh.inventory.scatter,null)
  assert.equal(fresh.inventory.carbine,null)
})

test('record persistence only restores valid high scores',()=>{
  let raw
  const storage={getItem:()=>raw,setItem:(k,v)=>raw=v}
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage})
  try{
    keepRecords({...records(),score:400,wave:3})
    keepRecords({...records(),score:100,wave:1})
    assert.deepEqual(records(),{bestScore:400,bestWave:3})
    raw='{"bestScore":-1,"bestWave":2}'
    assert.deepEqual(records(),{bestScore:0,bestWave:0})
    raw='invalid'
    assert.deepEqual(records(),{bestScore:0,bestWave:0})
  }finally{
    if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor)
    else delete globalThis.localStorage
  }
})

const level={height:()=>0,walls:[[0,-4,.05,4]],bounds:[-10,-10,10,10],obstacles:[[-4,1,.4,.65]]}
test('movement cannot tunnel through thin barriers or cross circular map limits',()=>{
  const p={x:-2,z:0}
  move(level,p,4,1,.22)
  assert.equal(p.x,-.22)
  assert.ok(Math.abs(p.z-1)<.001)
  move({...level,radius:8},p,-12,7,.22)
  assert.ok(Math.hypot(p.x,p.z)<=7.781)
})
test('line of sight respects walls but can pass above low rocks',()=>{
  const start={x:-5,y:1,z:1}
  assert.ok(visible(level,start,{x:-1,y:1,z:1}))
  assert.ok(!visible(level,start,{x:2,y:1,z:1}))
  assert.ok(!visible(level,{...start,y:.3},{x:-1,y:.3,z:1}))
  const low={...level,walls:[[0,-4,.05,4,.6]]}
  assert.ok(visible(low,start,{x:2,y:1,z:1}))
  assert.ok(!visible(low,start,{x:2,y:.15,z:1}))
  assert.ok(visible(level,{x:-5,z:6},{x:5,z:6}))
})

test('pickup availability uses the same seconds across hosts',()=>{
  assert.deepEqual(['health','ammo','scatter','carbine'].map(pickupCooldown),[36,22,42,42])
})

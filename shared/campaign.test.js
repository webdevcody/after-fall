import test from 'node:test'
import assert from 'node:assert/strict'
import {playerState,playerActions,pickupCooldown,pickupPrompt,pickupDestination,
  resetPickup,syncPickup,swapDuration,equipment,isMelee,weaponDamage,meleeContacts} from './campaign.js'
import {move,visible} from './navigation.js'

function fixture(){
  const state=playerState()
  const input={pressed:new Set(),fire:false,aim:false}
  const events=[],hits=[]
  const actions=playerActions({state,input,emit:name=>events.push(name),survivors:{attack:kind=>hits.push(kind)}})
  function tick(dt,...pressed){
    state.time+=dt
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
  tick(1.60,'Digit3','Mouse0')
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
  tick(.01,'Digit3')
  tick(swapDuration,'Mouse0')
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

test('empty slot reservations, retired keys and Q without history do not change equipment',()=>{
  const {state:s,tick,hits,events}=fixture()
  assert.deepEqual(s.slots,[null,'pistol','knife'])
  assert.equal(s.selectedSlot,2)
  tick(.01,'Digit1')
  assert.equal(s.weapon,'pistol')
  assert.equal(s.selectedSlot,1)
  tick(.01,'KeyQ','Digit4','Mouse0')
  assert.deepEqual(hits,['pistol'])
  assert.deepEqual(events,['shot'])
  assert.equal(s.selectedSlot,1)
  assert.equal(pickupDestination(s,'ak'),1)
  assert.equal(pickupPrompt(s,'ak'),'E · Interact')
})

test('either ranged slot can hold any primary and retains its private supply',()=>{
  for(const kind of ['scatter','carbine','ak','deagle']){
    const {state:s,tick,hits,actions}=fixture()
    assert.equal(actions.collect({type:kind}),1)
    assert.equal(s.selectedSlot,1)
    assert.equal(s.weapon,kind)
    tick(swapDuration-.01,'Mouse0')
    assert.deepEqual(hits,[])
    tick(.02,'Mouse0')
    assert.deepEqual(hits,[kind])
    assert.equal(s.ammo,equipment[kind].capacity-1)
    const second=kind==='scatter'?'ak':'scatter'
    tick(1,'Digit2')
    tick(swapDuration)
    const node={type:second}
    assert.equal(actions.collect(node),1)
    assert.deepEqual(s.slots,[kind,second,'knife'])
    assert.equal(s.inventory.pistol,null)
    assert.equal(node.type,'pistol')
    assert.equal(actions.collect({type:kind}),equipment[kind].capacity*2)
    assert.equal(s.selectedSlot,2)
    tick(1,'Digit1')
    assert.equal(s.ammo,equipment[kind].capacity-1)
    assert.equal(s.reserve,equipment[kind].reserve+equipment[kind].capacity*2)
  }
})

test('melee always uses slot 3 and ranged swaps remember the last selected gun',()=>{
  const {state:s,tick,actions}=fixture()
  actions.collect({type:'carbine'})
  tick(.5,'Digit2')
  tick(.5,'Digit3')
  tick(.5)
  const blade={type:'sword'}
  assert.equal(pickupDestination(s,blade.type),3)
  assert.equal(actions.collect(blade),1)
  assert.equal(blade.type,'knife')
  assert.equal(s.lastGunSlot,2)
  tick(.5)
  assert.equal(actions.collect({type:'sword'}),0)
  assert.equal(pickupPrompt(s,'deagle'),'E · Interact')
  actions.collect({type:'deagle'})
  assert.deepEqual(s.slots,['carbine','deagle','sword'])
  assert.equal(s.selectedSlot,2)
  assert.equal(s.inventory.knife,null)
  assert.equal(pickupPrompt(s,'carbine'),'E · Interact')
  assert.equal(pickupPrompt(s,'health'),'E · Medical kit')
})

test('a dropped item changes hands exactly once and the node keeps the original refill time',()=>{
  const a=fixture(),b=fixture()
  a.actions.collect({type:'scatter'})
  a.tick(1,'Mouse0')
  a.tick(.8)
  const node={type:'ak'}
  const spent=a.state.inventory.scatter.ammo
  assert.equal(a.actions.collect(node),1)
  assert.equal(a.state.inventory.scatter,null)
  const deadline=node.refillAt
  assert.equal(node.type,'scatter')
  b.state.time=a.state.time
  assert.equal(b.actions.collect(node),0)
  b.tick(.5)
  assert.equal(b.actions.collect(node),1)
  assert.equal(b.state.ammo,spent)
  assert.equal(node.readyAt,deadline)
  assert.equal(node.dropped,null)
  assert.equal(syncPickup(node,deadline-.01),false)
  assert.equal(syncPickup(node,deadline),true)
  assert.equal(node.type,'ak')
  const old={type:'sledge'}
  a.tick(1)
  a.actions.collect(old)
  assert.equal(old.type,'knife')
  resetPickup(old)
  assert.equal(old.type,'sledge')
  assert.equal(old.dropped,null)
})

test('repeated swaps preserve the original pickup time and lock out conflicting actions',()=>{
  const {state:s,tick,actions}=fixture()
  const node={type:'sledge'}
  actions.collect(node)
  const end=node.refillAt
  assert.equal(actions.collect({type:'carbine'}),0)
  assert.equal(actions.select(2),false)
  for(let i=0;i<7;i++){
    tick(.51)
    assert.equal(actions.collect(node),1)
    assert.equal(node.refillAt,end)
    assert.equal(s.slots[2],i%2?'sledge':'knife')
  }
  assert.equal(syncPickup(node,end),true)
  assert.equal(node.type,'sledge')
  assert.equal(node.dropped,null)
})

test('all melee variants have a delayed contact and a grab cancels a pending strike',()=>{
  for(const id of ['knife','sword','sledge']){
    const {state:s,tick,hits,actions,input}=fixture()
    assert.ok(isMelee(id))
    if(id==='knife')actions.select(3)
    else actions.collect({type:id})
    input.aim=true
    tick(.5,'Mouse0')
    assert.equal(s.aiming,false)
    tick(equipment[id].contact-.01,'Digit2')
    assert.deepEqual(hits,[])
    assert.equal(s.weapon,id)
    tick(.02)
    assert.deepEqual(hits,[id])
    tick(equipment[id].cadence,'Mouse0')
    actions.interrupt()
    tick(1)
    assert.deepEqual(hits,[id])
  }
})

test('sword sweep chooses two nearest living visible targets, heavy strike contacts one',()=>{
  const actors=[{hp:0,d:.5},{hp:15,d:2},{hp:9,d:1},{hp:100,d:1.5},{hp:36,d:3}]
  const sample=(a,reach)=>a.d<reach?{distance:a.d}:null
  const resolve=kind=>meleeContacts(actors,kind,sample).map(([actor])=>actor.d)
  assert.deepEqual(resolve('sword'),[1,1.5])
  assert.deepEqual(resolve('sledge'),[1])
  assert.deepEqual(resolve('knife'),[1])
  assert.ok(weaponDamage('sledge')>weaponDamage('sword'))
  assert.ok(weaponDamage('deagle')>weaponDamage('ak'))
  assert.equal(weaponDamage('scatter',9,true,true),52)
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

test('sustained fire preserves cadence across render rates without burst backlogs',()=>{
  const old={pistol:.245,scatter:.78,carbine:.115,ak:.16,deagle:.48}
  for(const [id,previous] of Object.entries(old)){
    const {cadence,capacity}=equipment[id]
    assert.ok(cadence<previous)
    for(const hz of [12,20,30,60,120,144]){
      const {actions,input,hits,tick,state}=fixture()
      if(id!=='pistol')actions.collect({type:id})
      tick(1)
      input.fire=true
      const frames=[]
      for(let frame=0;frame<=Math.ceil(hz*capacity*cadence);frame++){
        const n=hits.length
        tick(1/hz)
        if(hits.length!==n)frames.push(frame)
      }
      assert.equal(state.ammo,0)
      assert.equal(frames.length,capacity)
      for(const [i,frame] of frames.entries()){
        assert.ok(Math.abs(frame/hz-i*cadence)<1/hz+1e-8,id+' at '+hz+' Hz')
      }
    }
  }
  const {input,hits,tick}=fixture()
  input.fire=true
  tick(.01)
  tick(1)
  tick(.02)
  assert.equal(hits.length,2)
})

test('one early press bridges a deadline but cannot survive interruptions or stale frames',()=>{
  for(const hz of [12,30,60,144]){
    const {tick,hits}=fixture()
    tick(.01,'Mouse0')
    tick(.087,'Mouse0')
    for(let i=0;i<hz;i++)tick(1/hz)
    assert.deepEqual(hits,['pistol','pistol'])
  }
  for(const reason of ['pause','switch','grab','reload','stale','early']){
    const {tick,actions,hits}=fixture()
    tick(.01,'Mouse0')
    tick(reason==='early'?.04:.12,'Mouse0')
    if(reason==='switch')tick(.01,'Digit3')
    if(reason==='grab')actions.interrupt()
    if(reason==='pause')actions.clearPending()
    if(reason==='reload')tick(.01,'KeyR')
    if(reason==='stale')tick(1)
    for(let i=0;i<180;i++)tick(1/60)
    assert.deepEqual(hits,['pistol'],reason)
  }
})

test('Q follows actual owned history including melee, skips drops and clears on restart',()=>{
  const {state:s,tick,actions}=fixture()
  tick(.01,'Digit3')
  tick(.3,'Digit1')
  assert.equal(s.weapon,'knife')
  tick(.01,'KeyQ')
  assert.equal(s.weapon,'pistol')
  tick(.3,'KeyQ')
  assert.equal(s.weapon,'knife')
  tick(.3)
  actions.collect({type:'ak'})
  tick(.3)
  actions.collect({type:'scatter'})
  assert.equal(s.inventory.ak,null)
  tick(.3,'KeyQ')
  assert.equal(s.weapon,'knife')
  tick(.3,'KeyQ')
  assert.equal(s.weapon,'scatter')
  const fresh=fixture()
  fresh.tick(.01,'KeyQ')
  assert.equal(fresh.state.weapon,'pistol')
})

test('Q near switch completion queues once without resetting recovery',()=>{
  const {state:s,tick,hits,actions}=fixture()
  actions.collect({type:'scatter'})
  tick(swapDuration,'Mouse0')
  tick(.003,'KeyQ')
  assert.equal(s.weapon,'pistol')
  tick(swapDuration-.04,'KeyQ')
  assert.equal(s.weapon,'pistol')
  tick(.041)
  assert.equal(s.weapon,'scatter')
  tick(swapDuration,'Mouse0')
  assert.deepEqual(hits,['scatter'])
  tick(.02,'KeyR')
  tick(.05,'KeyQ')
  tick(equipment.scatter.reload)
  assert.equal(s.weapon,'pistol')
  assert.equal(s.inventory.scatter.ammo,equipment.scatter.capacity-1)
  assert.equal(s.inventory.scatter.reserve,equipment.scatter.reserve)
})

test('only a valid quick switch can cancel reload without transferring stock',()=>{
  const {state:s,tick,events}=fixture()
  tick(.01,'Mouse0')
  tick(.01,'KeyR')
  tick(.01,'KeyQ')
  assert.ok(s.reloading)
  tick(2)
  assert.equal(s.ammo,12)
  assert.equal(s.reserve,47)
  tick(.01,'Digit3')
  tick(.4,'Digit2')
  tick(.4,'Mouse0')
  for(const at of [.05,.65,1.64]){
    tick(.01,'KeyR')
    assert.ok(s.reloading)
    tick(at,'KeyQ')
    assert.equal(s.weapon,'knife')
    assert.ok(!s.reloading)
    assert.deepEqual(events.slice(-2),['reloadCancel','weapon'])
    tick(.31,'KeyQ')
    tick(.31)
    assert.equal(s.weapon,'pistol')
    assert.equal(s.ammo,11)
    assert.equal(s.reserve,47)
  }
  assert.equal(events.filter(e=>e==='reloadEnd').length,1)
})

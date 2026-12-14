import test from 'node:test'
import assert from 'node:assert/strict'
import {createReadout,nextSlot,waveLabel} from './hud.js'

const spawn=()=>({
  mode:'playing',time:60,waveTime:15,slots:[null,'pistol','knife'],
  selectedSlot:2,weapon:'pistol',x:7,z:12
})

test('reserving an empty slot preserves the equipped weapon and reveals the change briefly',()=>{
  const hud=createReadout(), s=spawn()
  const start=hud.update(s)
  assert.equal(start.slotTime,0)
  assert.equal(start.slots[0].label,'Empty')
  assert.equal(start.slots[1].label,'Glock')
  assert.ok(!start.melee)
  s.selectedSlot=1
  const reserved=hud.update(s)
  assert.equal(reserved.held,2)
  assert.equal(reserved.slots[0].label,'Reserved')
  assert.ok(reserved.slots[0].selected && !reserved.slots[0].held)
  assert.ok(reserved.slots[1].held)
  assert.ok(reserved.slotTime>1)
  s.time+=2
  assert.equal(hud.update(s).slotTime,0)
  s.weapon=s.slots[0]='carbine'
  assert.equal(hud.update(s).slots[0].label,'M4A1')
  s.weapon=s.slots[0]='deagle'
  assert.equal(hud.update(s).slots[0].label,'Desert Eagle')
  s.weapon=s.slots[0]='ak'
  assert.equal(hud.update(s).slots[0].label,'AK-47')
  s.slots[1]='scatter'
  s.weapon=s.slots[2]='sledge'
  s.selectedSlot=3
  const melee=hud.update(s)
  assert.ok(melee.melee)
  assert.deepEqual(melee.slots.map(item=>item.label),['AK-47','Shotgun','Sledgehammer'])
  s.grabbed=true
  assert.equal(hud.update(s).slotTime,0)
})

test('touch switching uses occupied slots and wraps from melee',()=>{
  const s=spawn()
  assert.equal(nextSlot(s),3)
  s.selectedSlot=3
  assert.equal(nextSlot(s),2)
  s.slots[0]='ak'
  assert.equal(nextSlot(s),1)
  s.selectedSlot=1
  assert.equal(nextSlot(s),2)
})

test('a boss swing takes precedence over a runner and a grab clears both',()=>{
  const hud=createReadout(), s=spawn()
  hud.update(s)
  assert.equal(waveLabel(2),'Runners inbound')
  assert.equal(waveLabel(4),'Boss wave')
  assert.equal(waveLabel(8),'Boss wave')
  hud.event(s,'runnerRush')
  assert.equal(hud.update(s).warning.text,'Runner charging')
  hud.event(s,'bossWindup')
  hud.event(s,'runnerRush')
  assert.ok(hud.update(s).warning.urgent)
  hud.event(s,'bossShock')
  assert.equal(hud.update(s).warning,null)
  hud.event(s,'bossWindup')
  hud.event(s,'bossCancel')
  assert.equal(hud.update(s).warning,null)
  hud.event(s,'bossArrival')
  assert.equal(hud.update(s).warning.text,'Boss inbound')
  s.grabbed=true
  assert.equal(hud.update(s).warning,null)
  s.grabbed=false
  assert.equal(hud.update(s).warning,null)
})

test('native snapshots suppress old runs, distant threats and already cancelled swings',()=>{
  const hud=createReadout(), s=spawn()
  const runner={role:'runner',hp:1,rushAt:59.9,x:7,z:19}
  const boss={id:42,role:'boss',hp:1,action:'walk',x:6,z:13}
  const enemies=[runner,boss]
  const tick=()=>hud.update(s,enemies)?.warning??null
  assert.equal(tick(),null)
  s.time=61
  assert.equal(tick(),null)
  runner.rushAt=s.time=62
  assert.equal(tick().text,'Runner charging')
  s.time=64
  assert.equal(tick(),null)
  runner.x=40
  s.time=runner.rushAt=67
  assert.equal(tick(),null)
  boss.id++
  assert.equal(tick().text,'Boss inbound')
  Object.assign(boss,{action:'lunge',style:'shock',impact:67.9})
  assert.ok(tick().urgent)
  boss.action='hit'
  assert.equal(tick(),null)
  s.mode='paused'
  assert.equal(tick(),null)
  s.time=runner.rushAt=74
  runner.x=7
  s.mode='playing'
  assert.equal(tick(),null)
})

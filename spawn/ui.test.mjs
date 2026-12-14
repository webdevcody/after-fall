import assert from 'node:assert/strict'
import {after,test} from 'node:test'
import {playerState} from '../shared/campaign.js'
import {hud} from './ui.js'

const created=[]
globalThis.spawn=config=>{
  created.push(config)
  return config
}
globalThis.canvas={width:1280,height:720,safeArea:[0,0,1280,720]}
globalThis.pointer={touch:false}
after(()=>{
  delete globalThis.spawn
  delete globalThis.canvas
  delete globalThis.pointer
})
const buttons={start:{label:'Enter'},pause:{label:'P'},jump:{label:'Mouse 4'},collect:{label:'X'}}
const state={
  ...playerState(),mode:'playing',time:52,waveTime:7,wave:2,
  bestWave:3,bestScore:8650,kills:12,score:1375,
  hurtAt:-100,weaponAt:-100,shotAt:-100
}
function draw(changes={},control=buttons){
  const signals=hud({...state,...changes},control)
  for(const box of created)if(box.press)box.press={}
  return signals
}
const visible=()=>created.filter(box=>!box.style.includes('display:none'))
function find(text){
  const box=visible().find(b=>b.text.includes(text))
  assert.ok(box,'Missing box '+text)
  return box
}

test('native display reuses screen boxes and sends start, pause and retry actions',()=>{
  draw({mode:'menu'})
  find('AFTERFALL')
  find('CONTROLS').press.pressed=true
  draw({mode:'menu'}); draw({mode:'menu'})
  find('MOUSE 4  JUMP')
  find('HOLD H  STATUS')
  const menuCount=created.length
  const start=find('START RUN')
  assert.ok(start.text.includes('ENTER'))
  start.press.pressed=true
  assert.equal(draw({mode:'menu'}).start,true)
  assert.equal(created.length,menuCount)
  draw({mode:'paused'})
  find('RESUME').press.pressed=true
  assert.equal(draw({mode:'paused'}).pause,true)
  draw({mode:'dead'})
  find('BEST  8650')
  find('TRY AGAIN').press.pressed=true
  assert.equal(draw({mode:'dead'}).start,true)
})

test('quiet exploration, temporary status and weapon feedback follow the run',()=>{
  draw()
  assert.equal(visible().length,0)
  draw({}, {...buttons,status:{held:true}})
  find('WAVE 02')
  find('0:38')
  find('SCORE  1375')
  find('12 / 48')
  find('100 HP')
  draw({weapon:'knife',weaponAt:51.7})
  find('KNIFE')
  assert.equal(visible().filter(b=>b.text==='KNIFE').length,1)
  draw({reloading:true})
  find('RELOADING')
  draw({ammo:3,shotAt:51.9,hurtAt:51.8,health:38})
  find('3 / 48')
  find('38 HP')
  assert.ok(visible().some(b=>b.style.includes('box-shadow:inset')))
  draw({time:59,health:38})
  assert.equal(visible().length,0)
})

test('wave, score and low-ammo notices fade, even in the final two seconds',()=>{
  draw({mode:'menu'})
  draw({time:.4,waveTime:.4})
  const intro=find('WAVE 02')
  assert.match(intro.style,/opacity:1.00/)
  assert.equal(visible().length,1)
  draw({time:1.64,waveTime:1.64})
  assert.match(intro.style,/opacity:0.50/)
  draw({time:2,waveTime:2})
  assert.equal(visible().length,0)
  const recent={score:1475,shotAt:42,ammo:3}
  draw({...recent,time:42,waveTime:42})
  const reward=find('+100'), ammo=find('3 / 48')
  draw({...recent,time:42.89,waveTime:42.89})
  assert.match(reward.style,/opacity:0.50/)
  draw({...recent,time:43.24,waveTime:43.24})
  assert.match(ammo.style,/opacity:0.50/)
  draw({...recent,time:43.5,waveTime:43.5})
  assert.equal(visible().length,0)
})

test('pause switches classic mode, separating the countdown from the wave number',()=>{
  draw({mode:'paused'})
  find('IMMERSIVE').press.pressed=true
  draw({mode:'paused'})
  draw({waveTime:43})
  const wave=find('WAVE 02'), time=find('0:02')
  assert.notEqual(wave,time)
  assert.notEqual(wave.style.match(/left:(\d+)px/)[1],time.style.match(/left:(\d+)px/)[1])
  draw({mode:'paused'})
  find('CLASSIC')
  draw({mode:'paused'},{...buttons,status:{pressed:true}})
  draw({waveTime:43})
  assert.equal(visible().length,0)
})

test('rebound pickup key and one-press shove take priority over other prompts',()=>{
  draw({prompt:'E · Scattergun ammo'})
  find('X  /  SCATTERGUN AMMO')
  draw({grabbed:true,prompt:'E · Carbine'})
  assert.ok(!visible().some(b=>b.text.includes('CARBINE')))
  find('PRESS  MOUSE 4  ONCE TO SHOVE').press.pressed=true
  assert.equal(draw({grabbed:true}).jump,true)
  assert.equal(draw({grabbed:true}).jump,undefined)
})

test('phone buttons respect the thumb area and discard hidden presses',()=>{
  pointer.touch=true
  canvas.width=390; canvas.height=844; canvas.safeArea=[0,45,390,763]
  draw({prompt:'E · Carbine'})
  const pads=visible().filter(b=>b.press)
  assert.equal(pads.length,6)
  for(const box of pads){
    assert.match(box.style,/safe-area-inset-bottom/)
    assert.match(box.style,/safe-area-inset-right/)
    const width=Number(box.style.match(/width:(\d+)px/)[1])
    const height=Number(box.style.match(/height:(\d+)px/)[1])
    const right=Number(box.style.match(/inset-right\) \+ (\d+)px/)[1])
    assert.ok(width>=48&&height>=48&&width+right<=160)
  }
  find('FIRE').press={pressed:true,held:true}
  pads.find(b=>b.text==='TAKE').press.pressed=true
  const press=draw({prompt:'E · Carbine'})
  assert.equal(press.fire,true)
  assert.equal(press.held.fire,true)
  assert.equal(press.collect,true)
  find('KIT').press.pressed=true
  draw(); draw()
  find('WAVE 02')
  find('SCORE  1375')
  find('100 HP')
  find('12 / 48')
  find('LIGHT').press.pressed=true
  assert.equal(draw().light,true)
  draw()
  find('FIRE').press.pressed=true
  assert.equal(draw({grabbed:true}).fire,undefined)
  const shove=find('TAP ONCE TO SHOVE')
  assert.equal(visible().filter(b=>b.press).length,1)
  shove.press.pressed=true
  assert.equal(draw({grabbed:true}).jump,true)
  pointer.touch=false
  draw()
  assert.ok(pads.every(box=>box.style.includes('pointer-events:none')))
})

import assert from 'node:assert/strict'
import {after,test} from 'node:test'
import {equipment,playerState,pickupPrompt} from '../shared/campaign.js'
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
function draw(changes={},control=buttons,enemies=[]){
  const signals=hud({...state,...changes},control,enemies)
  for(const box of created)if(box.press)box.press={}
  return signals
}
const visible=()=>created.filter(box=>!box.style.includes('display:none'))
const noHealth=()=>assert.ok(!visible().some(b=>/\bHP\b|\bHEALTH\b|^\+\s*\d+\s*HP/.test(b.text)))
function noGear(){
  for(const box of visible()){
    assert.doesNotMatch(box.text,/\b(?:AMMO|RELOAD(?:ING)?|RESERVED|EMPTY|REPLACE|MELEE|RANGED|SLOT)\b|^\d+\s*\/\s*\d+$/i)
    for(const item of Object.values(equipment))assert.ok(!box.text.includes(item.label.toUpperCase()),box.text)
  }
}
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
  find('1 / 2  RANGED')
  find('3  MELEE')
  find('Q  PREVIOUS')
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

test('quiet exploration and temporary status never expose equipment',()=>{
  draw()
  assert.equal(visible().length,0)
  draw({}, {...buttons,status:{held:true}})
  find('WAVE 02')
  find('0:38')
  find('SCORE  1375')
  noGear()
  noHealth()
  draw({weapon:'knife',selectedSlot:3,weaponAt:51.7})
  assert.equal(visible().length,0)
  draw({reloading:true})
  assert.equal(visible().length,0)
  draw({ammo:3,shotAt:51.9,hurtAt:51.8,health:38})
  noGear()
  noHealth()
  assert.ok(!visible().some(b=>b.style.includes('box-shadow:inset')))
  draw({time:59,health:38})
  assert.equal(visible().length,0)
})

test('wave and score notices fade, even in the final two seconds',()=>{
  draw({mode:'menu'})
  draw({time:.4,waveTime:.4})
  const intro=find('WAVE 02')
  assert.match(intro.text,/RUNNERS INBOUND/)
  assert.match(intro.style,/opacity:1.00/)
  assert.equal(visible().length,1)
  draw({time:1.64,waveTime:1.64})
  assert.match(intro.style,/opacity:0.50/)
  draw({time:2,waveTime:2})
  assert.equal(visible().length,0)
  const recent={score:1475,shotAt:42,ammo:3}
  draw({...recent,time:42,waveTime:42})
  const reward=find('+100')
  draw({...recent,time:42.89,waveTime:42.89})
  assert.match(reward.style,/opacity:0.50/)
  draw({...recent,time:43.24,waveTime:43.24})
  assert.equal(visible().length,0)
  draw({...recent,time:43.5,waveTime:43.5})
  assert.equal(visible().length,0)
})

test('pause switches classic mode, separating the countdown from the wave number',()=>{
  draw({mode:'paused'})
  find('IMMERSIVE').press.pressed=true
  draw({mode:'paused'})
  draw({waveTime:43})
  noGear()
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
  draw({pickupAt:51.8,pickupType:'health'})
  find('MEDICAL KIT USED')
  noHealth()
  draw({pickupAt:51.8,pickupType:'ammo'})
  assert.equal(visible().length,0)
  draw({prompt:'E · Shotgun ammo'})
  find('X  /  INTERACT')
  noGear()
  draw({grabbed:true,prompt:'E · M4A1'})
  assert.ok(!visible().some(b=>b.text.includes('M4A1')))
  find('PRESS  MOUSE 4  ONCE TO SHOVE').press.pressed=true
  assert.equal(draw({grabbed:true}).jump,true)
  assert.equal(draw({grabbed:true}).jump,undefined)
})

test('switches, low stock, reloads and drops stay hidden on every gameplay overlay',()=>{
  const flags={...buttons,status:{held:true}}
  const active={slots:['ak','deagle','sledge'],selectedSlot:2,weapon:'deagle'}
  for(const classic of [false,true]){
    if(classic){
      draw({mode:'paused'})
      draw({mode:'paused'},{...buttons,status:{pressed:true}})
    }
    for(const touch of [false,true]){
      pointer.touch=touch
      for(const control of [buttons,flags]){
        for(const changes of [
          {selectedSlot:1,lastGunSlot:1},
          {...active,weaponAt:52},
          {...active,reloading:true,ammo:3,reserve:17},
          {...active,weapon:'sledge',selectedSlot:3,ammo:0,reserve:0,weaponAt:52},
          {shotAt:51.89,ammo:0,reserve:0},
          {shotAt:51.89,ammo:0,reserve:5},
          {pickupAt:51.8,pickupType:'ammo',message:'Ammo collected'},
          {message:'Reloading'},
          {pickupAt:51.89,pickupType:'scatter',message:'Shotgun'},
          {prompt:'E · Replace Glock → 2',promptType:'deagle'},
          {prompt:pickupPrompt(active,'scatter'),promptType:'scatter'}
        ]){
          draw(changes,control)
          noGear()
          if(changes.prompt)find(touch?'TAKE':'X  /  INTERACT')
          else if(!touch && !classic && control===buttons)assert.equal(visible().length,0)
        }
      }
    }
    pointer.touch=false
  }
  draw({mode:'paused'})
  draw({mode:'paused'},{...buttons,status:{pressed:true}})
  draw()
})

test('wave four and nearby windups have brief cues that yield to the shove action',()=>{
  const run={wave:4,waveTime:.25,x:1,z:1}
  draw(run)
  find('WAVE 04  /  BOSS WAVE')
  const boss={id:2,hp:1,role:'boss',action:'lunge',style:'shock',x:3,z:1,impact:52.8}
  draw(run,buttons,[boss])
  find('SHOCKWAVE · MOVE AWAY')
  draw({...run,grabbed:true},buttons,[boss])
  find('ONCE TO SHOVE')
  assert.equal(visible().length,1)
  draw({...run,time:55,waveTime:3},buttons,[boss])
  assert.equal(visible().length,0)
})

test('a rooftop pin replaces the dodge hint, uses the rebound key and only sends a fresh escape press',()=>{
  draw({mode:'menu'})
  const run={wave:5,waveTime:6,id:19,prompt:'E · Ammo'}
  const enemy={role:'leaper',action:'pounce',impact:53.74,targetId:19,hp:1}
  draw(run,buttons,[enemy])
  find('LEAPER · DODGE')
  assert.equal(visible().length,1)
  const pinned={...run,grabbed:true,pinned:true}
  const held={...buttons,jump:{...buttons.jump,held:true}}
  assert.equal(draw(pinned,held,[enemy]).jump,undefined)
  find('PINNED  /  RELEASE  MOUSE 4  THEN TAP ONCE')
  draw(pinned)
  const shove=find('PINNED  /  PRESS  MOUSE 4  ONCE TO BREAK FREE')
  assert.equal(visible().length,1)
  shove.press.pressed=true
  assert.equal(draw(pinned).jump,true)
  assert.equal(draw(pinned).jump,undefined)
  draw({...run,grabbed:true})
  find('ONCE TO SHOVE')
  pointer.touch=true
  draw(pinned)
  const touch=find('PINNED  /  TAP ONCE TO BREAK FREE')
  assert.equal(visible().length,1)
  touch.press.pressed=true
  assert.equal(draw(pinned).jump,true)
  assert.equal(draw(pinned).jump,undefined)
  pointer.touch=false
  draw()
})

test('phone buttons respect the thumb area and discard hidden presses',()=>{
  pointer.touch=true
  canvas.width=390; canvas.height=844; canvas.safeArea=[0,45,390,763]
  draw({prompt:'E · M4A1'})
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
  find('ATTACK').press={pressed:true,held:true}
  pads.find(b=>b.text==='TAKE').press.pressed=true
  const press=draw({prompt:'E · M4A1'})
  assert.equal(press.fire,true)
  assert.equal(press.held.fire,true)
  assert.equal(press.collect,true)
  find('SWAP').press.pressed=true
  assert.equal(draw().slot3,true)
  const melee={slots:['ak','pistol','sword'],selectedSlot:3,weapon:'sword'}
  draw(melee)
  find('SWAP').press.pressed=true
  assert.equal(draw(melee).slot1,true)
  find('ATTACK')
  draw()
  find('KIT').press.pressed=true
  draw(); draw()
  find('WAVE 02')
  find('SCORE  1375')
  noHealth()
  noGear()
  find('LIGHT').press.pressed=true
  assert.equal(draw().light,true)
  draw()
  find('ATTACK').press.pressed=true
  assert.equal(draw({grabbed:true}).fire,undefined)
  const shove=find('TAP ONCE TO SHOVE')
  assert.equal(visible().filter(b=>b.press).length,1)
  shove.press.pressed=true
  assert.equal(draw({grabbed:true}).jump,true)
  pointer.touch=false
  canvas.width=1280; canvas.height=720; canvas.safeArea=[0,0,1280,720]
  draw()
  assert.ok(pads.every(box=>box.style.includes('pointer-events:none')))
})

const squad={
  coop:true,maxPlayers:4,teamSize:3,teamActive:2,teamKills:29,teamWave:2,respawnIn:0,
  roster:[
    {seat:0,own:true,name:'Local',mode:'playing',health:37},
    {seat:1,name:'Ada',mode:'playing',health:54,grabbed:true},
    {seat:2,name:'Sol',mode:'dead',health:0,respawnIn:5.2}
  ]
}

test('co-op menu handles empty sessions, invitations and joining an active wave',()=>{
  const menu={...squad,mode:'menu',teamWave:0,teamActive:0,teamSize:0,roster:[]}
  draw(menu)
  find('START RUN')
  find('1–4 PLAYERS')
  assert.ok(find('AFTERFALL').style.includes('spawn/interface/afterfall.png'))
  const settings=find('SETTINGS')
  assert.ok(settings.style.includes('barlow-condensed-600.woff2'))
  settings.press.pressed=true
  assert.equal(draw(menu).settings,true)
  assert.equal(draw(menu).settings,undefined)
  assert.equal(draw(menu,{...buttons,pause:{pressed:true}}).settings,true)
  draw(menu)
  find('INVITE').press.pressed=true
  assert.equal(draw(menu).invite,true)
  assert.equal(draw(menu).invite,undefined)
  assert.equal(draw(menu,{...buttons,invite:{pressed:true}}).invite,true)
  find('CONTROLS').press.pressed=true
  draw(menu); draw(menu)
  find('OPTION / ALT / Z')
  draw(menu,{...buttons,status:{pressed:true}})
  const live={...squad,mode:'menu'}
  draw(live)
  find('IN PROGRESS  ·  WAVE 02')
  find('JOIN RUN').press.pressed=true
  assert.equal(draw(live).start,true)
  const full={...live,roster:[...squad.roster,{seat:3,mode:'menu',name:'Guest'}]}
  assert.equal(draw(full,{...buttons,invite:{pressed:true}}).invite,undefined)
  find('FULL')
  assert.ok(!visible().some(b=>b.text.startsWith('INVITE')))
})

test('the live squad view is on demand, with consistent seat colors and no health readout',()=>{
  const roster=[...squad.roster,{seat:3,name:'Mina',mode:'playing',health:61}]
  const play={...squad,teamSize:4,teamActive:3,roster,health:37}
  draw(play)
  assert.equal(visible().length,0)
  const remoteKill={...play,score:1475,teamKills:30}
  draw(remoteKill)
  assert.equal(visible().length,0)
  draw(remoteKill,{...buttons,status:{held:true}})
  find('TEAM SCORE  1475')
  find('12 KILLS  /  TEAM 30')
  find('GRABBED')
  find('BACK 6s')
  for (const [index,color] of ['#86d7ff','#efa943','#c6e590','#ea9ab4'].entries()) {
    const name=['YOU','Ada','Sol','Mina'][index]
    assert.ok(find('P'+(index+1)+'   '+name).style.includes(color))
  }
  noHealth()
  draw({...remoteKill,teamActive:1})
  find('LAST ALIVE  /  ALLY BACK IN 6s')
  draw({...remoteKill,teamActive:1,grabbed:true},{...buttons,status:{held:true}})
  assert.equal(visible().length,1)
  find('ONCE TO SHOVE')
  draw({...remoteKill,roster:roster.slice(0,2)},{...buttons,status:{held:true}})
  assert.ok(!visible().some(b=>b.text.startsWith('P3')||b.text.startsWith('P4')))
})

test('options are local during co-op and true pause is labeled only on solo runs',()=>{
  draw({...squad,mode:'paused'})
  find('OPTIONS')
  find('MATCH LIVE  ·  YOU CAN BE HIT')
  find('RESUME').press.pressed=true
  assert.equal(draw({...squad,mode:'paused'}).pause,true)
  find('INVITE')
  draw({...squad,mode:'paused',grabbed:true,pinned:true,roster:squad.roster.map(p=>({...p,pinned:p.grabbed}))})
  find('PINNED  ·  RESUME TO BREAK FREE')
  assert.equal(visible().filter(b=>b.text==='PINNED').length,1)
  draw({...squad,mode:'paused',teamSize:1,roster:squad.roster.slice(0,1)})
  find('PAUSED')
  assert.ok(!visible().some(b=>b.text.includes('MATCH LIVE')))
})

test('an automatic respawn hides restart, a wipe permits a fresh run, survivors can be rejoined',()=>{
  const waiting={...squad,mode:'dead',respawnIn:9.9}
  draw(waiting)
  find('RESPAWN IN  10s')
  assert.ok(visible().every(b=>!b.press))
  draw({...waiting,respawnIn:.2})
  find('RESPAWN IN  1s')
  const wipe={...waiting,respawnIn:0,teamWave:0,teamActive:0}
  draw(wipe)
  find('SQUAD LOST')
  find('NEW RUN').press.pressed=true
  assert.equal(draw(wipe).start,true)
  draw({...waiting,respawnIn:0})
  find('JOIN RUN')
  draw(squad)
  assert.equal(visible().length,0)
})

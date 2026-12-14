import {duskTime} from '../shared/lighting.js'
import {records,keepRecords} from './records.js'
import * as T from 'three'
import {atmosphere} from './atmosphere.js'
import {controls} from './controls.js'
import {regain,strikeGrace} from '../shared/combat.js'
import {playerState,playerActions} from '../shared/campaign.js'
import {director,pointsForKill,spawnPicker,waveAt,waveBonus} from '../shared/director.js'
import {move,visible} from '../shared/navigation.js'
import {createTown} from '../shared/arena/town.js'
import {supplies,resetSupplies} from './routes.js'
import {createPickups} from './pickup-models.js'
import {createInterface} from './interface.js'
import {createSurvivors} from './survivors.js'
import {createViewmodel} from './viewmodel.js'
import {createSoundscape} from './soundscape.js'

const renderer=new T.WebGLRenderer({powerPreference:'high-performance',antialias:true})
const camera=new T.PerspectiveCamera(68,1,.045,110)
document.body.prepend(renderer.domElement)
const loading=document.getElementById('loading')
const preference='afterfall.reducedMotion.v1'
let reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches
try{reducedMotion=JSON.parse(localStorage.getItem(preference))??reducedMotion}catch{}
const state={reducedMotion,deathElapsed:0,...playerState(),...records(),mode:'loading',muted:false,sensitivity:1}
const input={keys:new Set(),pressed:new Set(),fire:false,aim:false,dx:0,dy:0}
const ctx={camera,renderer,state,input,scene:null,level:null,zone:1,emit,action,damage,
  move:(...args)=>move(ctx.level,...args),visible:(...args)=>visible(ctx.level,...args)}
let ui,audio,render,actions,advance,spawn,worldTime=0,messageTime=0,invulnerable=0
const control=controls(ctx)
audio=createSoundscape(ctx)
ui=createInterface(ctx)

function award(amount){
  state.score+=amount
  emit('score',{amount,score:state.score})
}
function emit(name,data={}){
  control.event(name)
  if(name==='kill'){
    state.kills++
    award(pointsForKill(data,data.weapon??state.weapon))
  }
  if(name==='grab'||name==='shove')actions?.interrupt(name==='shove')
  ui?.event?.(name,data)
  audio?.event?.(name,data)
  ctx.viewmodel?.event?.(name,data)
  ctx.survivors?.event?.(name,data)
}
function mode(next){
  state.mode=next
  control.clear()
  if(next!=='playing'&&next!=='loading'&&document.pointerLockElement)document.exitPointerLock()
  emit('mode',{mode:next})
}
function notify(message){
  state.message=message
  messageTime=2.15
}
function damage(amount,position){
  if(state.mode!=='playing'||invulnerable>0||dev.invincible)return
  invulnerable=strikeGrace
  state.hurtAt=state.time
  state.health=Math.max(0,state.health-amount)
  emit('hurt',{amount,position})
  if(!state.health){
    ctx.survivors.cancelGrab?.()
    keepRecords(state)
    mode('dead')
    const {score,wave,kills,time}=state
    emit('death',{score,wave,kills,time})
  }
}
function action(name,value){
  if(name==='mute'){
    state.muted=typeof value==='boolean'?value:!state.muted
    emit('mute',{muted:state.muted})
  }else if(name==='reducedMotion'){
    state.reducedMotion=!!value
    try{localStorage.setItem(preference,JSON.stringify(!!value))}catch{}
  }else if(name==='sensitivity')state.sensitivity=T.MathUtils.clamp(value,.2,2.5)
  else if(state.mode==='loading')return
  else if(name==='pause'&&state.mode==='playing'){
    ctx.survivors.cancelGrab?.()
    mode('paused')
    emit('pause')
  }else if(name==='resume'&&state.mode==='paused'){
    control.lock()
    mode('playing')
    emit('resume')
  }else if(name==='menu')load(true)
  else if(name==='start'||name==='restart'||name==='retry'){
    control.lock()
    load(false)
  }
}

function tickWaves(){
  Object.assign(state,waveDisplay(state.time))
  advance(state.time,ctx.survivors.remaining(),spawn,({wave,waveDuration})=>{
    if(wave>1)award(waveBonus(wave-1))
    emit('wave',{wave,duration:waveDuration})
  })
  state.remaining=ctx.survivors.remaining()
}
function waveDisplay(time){
  const {wave,waveTime,waveProgress}=waveAt(time)
  return {wave,waveTime,waveProgress}
}

async function load(menu){
  mode('loading')
  loading.textContent='Entering Hollow Creek…'
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  try{
    ctx.viewmodel?.dispose?.()
    ctx.survivors?.dispose?.()
    ctx.viewmodel=ctx.survivors=null
    Object.assign(state,playerState(),{hurtAt:-100})
    if(!ctx.level){
      render?.dispose()
      ctx.scene=new T.Scene()
      render=atmosphere(renderer,ctx.scene,camera)
      const level=await createTown({scene:ctx.scene,camera,renderer})
      level.lightActor??=ctx.scene.userData.lightActor
      ctx.pickups=createPickups(ctx.scene,level)
      ctx.level=level
    }
    resetSupplies(ctx.pickups,!menu)
    worldTime=messageTime=state.skyFlash=0
    nextFlash=22
    flashTime=-10
    invulnerable=1.5
    emit('zone',{zone:1})
    if(menu){
      const view=ctx.level.menu??ctx.level.spawn
      control.spawn(view,view[3]??.035)
      mode('menu')
      return
    }
    state.flashlight=true
    control.spawn(ctx.level.spawn,-.04)
    actions=playerActions(ctx)
    ctx.survivors=createSurvivors(ctx)
    ctx.viewmodel=createViewmodel(ctx)
    await Promise.all([ctx.survivors.ready,ctx.viewmodel.ready])
    advance=director()
    spawn=spawnPicker(ctx)
    mode('playing')
    emit('start',{zone:1})
    tickWaves()
  }catch(error){
    console.error(error)
    if(document.pointerLockElement)document.exitPointerLock()
    mode('loading')
    loading.textContent='Could not load Hollow Creek. '
    const retry=document.createElement('button')
    retry.textContent='Retry'
    retry.onclick=()=>load(menu)
    loading.append(retry)
    retry.focus()
  }
}

let nextFlash=22,flashTime=-10
function storm(){
  if(!state.reducedMotion&&state.time>=nextFlash){
    flashTime=state.time
    nextFlash=flashTime+34+Math.random()*29
    emit('lightning',{position:new T.Vector3(26,32,-49)})
  }
  const t=state.time-flashTime
  state.skyFlash=state.reducedMotion?0:Math.exp(-((t-.19)**2)/.022)+.45*Math.exp(-((t-.78)**2)/.017)
}

const clock=new T.Clock()
let lastRender=-Infinity
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&state.mode==='playing')action('pause')
  clock.getDelta()
  lastRender=-Infinity
})
function frame(now=0){
  // Continue polling inputs at native refresh. Avoid full-scene GPU work while
  // navigating the menu, after the fall, or when a tab loses visibility.
  const idle=state.mode==='paused'||(state.mode==='dead'&&state.deathElapsed>1.65)
  const interval=idle?250:state.mode==='menu'?50:0
  if(document.hidden||now-lastRender<interval){
    requestAnimationFrame(frame)
    return
  }
  lastRender=now
  const dt=Math.min(.065,clock.getDelta())
  if(state.mode==='playing'){
    state.time+=dt
    storm()
    invulnerable-=dt
    if(!state.grabbed)state.health=regain(state.health,state.time-state.hurtAt,dt)
    if((messageTime-=dt)<=0)state.message=''
    control.update(dt)
    actions.update(dt)
    tickWaves()
    ctx.survivors.update(dt,state.time)
    if(state.mode==='playing'){
      state.progress=Math.min(1,state.time/duskTime)
      const result=supplies(ctx,actions,ctx.pickups)
      if(result)notify(result)
      ctx.viewmodel.update(dt,state.time)
    }
  }
  if(state.mode!=='loading'&&ctx.level){
    if(state.mode==='playing'||state.mode==='menu'){
      worldTime+=dt
      ctx.level.update?.(dt,worldTime)
    }
    if(state.mode==='dead')control.death(dt)
    render(state,dt)
    if(state.mode==='playing')ctx.viewmodel.render()
    render.finish?.(state,dt)
  }
  ui.update(dt,state.time)
  audio.update(dt,state.time)
  input.pressed.clear()
  input.dx=input.dy=0
  requestAnimationFrame(frame)
}

const dev={invincible:false}
if(import.meta.env.DEV){
  window.afterfall={ctx,dev,load:()=>load(false),
    place:(x,z,yaw=0,pitch=0)=>control.spawn([x,z,yaw],pitch)}
}
frame()
await load(true)
clock.getDelta()

import {waveDuration} from './director.js'

export const equipment={
  pistol:{capacity:12,reserve:48,cadence:.245,reload:1.65,label:'Pistol'},
  knife:{capacity:0,reserve:0,cadence:.62,label:'Knife'},
  scatter:{capacity:6,reserve:18,cadence:.78,reload:2.1,label:'Scattergun'},
  carbine:{capacity:24,reserve:72,cadence:.115,reload:1.85,label:'Carbine'}
}
const pickupSeconds={health:36,ammo:22,scatter:42,carbine:42}
export function pickupCooldown(type){
  return pickupSeconds[type]
}

const order=Object.keys(equipment)
function issue(id){
  const {capacity,reserve}=equipment[id]
  return {capacity,reserve,ammo:capacity}
}
export function playerState(){
  const inventory={pistol:issue('pistol'),knife:issue('knife'),scatter:null,carbine:null}
  return {
    health:100,inventory,...inventory.pistol,weapon:'pistol',reloading:false,
    aiming:false,crouching:false,running:false,grounded:true,moving:false,speed:0,
    flashlight:false,grabbed:false,kills:0,remaining:0,prompt:'',message:'',
    time:0,progress:0,zone:1,zoneName:'Hollow Creek',
    wave:1,waveDuration,waveTime:0,waveProgress:0,score:0
  }
}

const recordKey='afterfall.hollowCreek.v1'
export function records(){
  try{
    const {bestScore,bestWave}=JSON.parse(localStorage.getItem(recordKey))
    if([bestScore,bestWave].every(v=>Number.isSafeInteger(v)&&v>=0))return {bestScore,bestWave}
  }catch{/* Local storage may be unavailable in embeds. */}
  return {bestScore:0,bestWave:0}
}
export function keepRecords(state){
  const {bestScore,bestWave}=records()
  state.bestScore=Math.max(bestScore,state.bestScore,state.score)
  state.bestWave=Math.max(bestWave,state.bestWave,state.wave)
  try{
    localStorage.setItem(recordKey,JSON.stringify({bestScore:state.bestScore,bestWave:state.bestWave}))
  }catch{/* Retain this tab's records even when storage is blocked. */}
}

export function playerActions(ctx){
  const {state:s,input,emit}=ctx
  let reload=0,cooldown=0,contact=0,dry=false
  const mirror=()=>Object.assign(s,s.inventory[s.weapon])
  function equip(id){
    if(!s.inventory[id]||id===s.weapon||s.reloading||contact>0||s.grabbed)return
    s.weapon=id
    mirror()
    cooldown=.29
    s.aiming=false
    emit('weapon',{weapon:id})
  }
  function interrupt(shove=false){
    if(reload)emit('reloadCancel',{weapon:s.weapon})
    reload=contact=0
    s.aiming=s.reloading=false
    input.fire=input.aim=false
    if(shove)cooldown=.48
  }
  function collect({type,amount}){
    if(s.grabbed)return 0
    if(type==='health'){
      const gain=Math.min(100-s.health,amount??35)
      s.health+=gain
      return gain
    }
    if(type==='ammo'){
      let total=0
      for(const item of Object.values(s.inventory)){
        if(!item?.capacity)continue
        const gain=Math.min(item.capacity*8-item.reserve,amount??item.capacity*2)
        if(gain>0){item.reserve+=gain;total+=gain}
      }
      mirror()
      return total
    }
    if(type!=='scatter'&&type!=='carbine')return 0
    if(!s.inventory[type]){
      s.inventory[type]=issue(type)
      equip(type)
      return 1
    }
    const item=s.inventory[type]
    const gain=Math.min(item.capacity*8-item.reserve,item.capacity*2)
    if(gain>0)item.reserve+=gain
    mirror()
    return Math.max(0,gain)
  }
  function update(dt){
    const pressed=key=>input.pressed.has(key)
    cooldown=Math.max(0,cooldown-dt)
    if(pressed('KeyF')){
      s.flashlight=!s.flashlight
      emit('flashlight',{on:s.flashlight})
    }
    if(s.grabbed)return
    if(contact>0){
      contact-=dt
      if(contact<=0)ctx.survivors.attack('knife')
    }
    for(const [i,id] of order.entries())if(pressed('Digit'+(i+1)))equip(id)
    if(pressed('KeyQ')){
      const owned=order.filter(id=>s.inventory[id])
      equip(owned[(owned.indexOf(s.weapon)+1)%owned.length])
    }
    const weapon=s.weapon,stats=equipment[weapon],item=s.inventory[weapon]
    s.aiming=input.aim&&weapon!=='knife'&&!s.reloading
    if(reload>0){
      reload-=dt
      if(reload<=0){
        const amount=Math.min(item.capacity-item.ammo,item.reserve)
        item.reserve-=amount
        item.ammo+=amount
        mirror()
        s.reloading=false
        emit('reloadEnd',{weapon})
      }
      return
    }
    if(pressed('KeyR')&&item.reserve>0&&item.ammo<item.capacity){
      reload=stats.reload
      s.reloading=true
      s.aiming=false
      emit('reload',{weapon,duration:reload})
      return
    }
    if(!input.fire)dry=false
    if((input.fire||pressed('Mouse0'))&&cooldown<=0){
      if(weapon==='knife'){
        contact=.19
        cooldown=stats.cadence
        emit('swing',{weapon,duration:cooldown})
      }else if(item.ammo>0){
        item.ammo--
        mirror()
        cooldown=stats.cadence
        emit('shot',{weapon,duration:cooldown})
        ctx.survivors.attack(weapon)
      }else if(!dry){
        emit('empty',{weapon})
        dry=true
      }
    }
  }
  return {update,collect,equip,interrupt}
}

import {waveDuration} from './director.js'

export const equipment={
  pistol:{capacity:12,reserve:48,cadence:.165,reload:1.65,label:'Glock'},
  scatter:{capacity:6,reserve:18,cadence:.57,reload:2.1,label:'Shotgun'},
  carbine:{capacity:24,reserve:72,cadence:.084,reload:1.85,label:'M4A1'},
  ak:{capacity:20,reserve:60,cadence:.115,reload:1.85,label:'AK-47'},
  deagle:{capacity:6,reserve:24,cadence:.315,reload:1.96,label:'Desert Eagle'},
  knife:{capacity:0,reserve:0,cadence:.62,contact:.19,reach:1.93,label:'Knife'},
  sword:{capacity:0,reserve:0,cadence:.77,contact:.245,reach:2.26,label:'Sword'},
  sledge:{capacity:0,reserve:0,cadence:1.18,contact:.41,reach:2.06,label:'Sledgehammer'}
}
export const swapDuration=.28
export const isMelee=id=>equipment[id]?.contact>0

export function weaponDamage(id,samples=1,headshot=false,limb=false){
  const base=id==='knife'?45:id==='sword'?68:id==='sledge'?116:
    id==='scatter'?Math.min(142,19+samples*15+(headshot?24:0)):
    id==='ak'?(headshot?78:37):id==='deagle'?(headshot?115:58):
    id==='carbine'?(headshot?67:28):(headshot?79:35)
  return limb?Math.min(52,Math.ceil(base*.84)):base
}

// Resolve the full swing before applying reactions. The sword's sweep can
// reach a second enemy but an individual actor is struck at most once.
export function meleeContacts(actors,weapon,trace){
  const hits=[]
  for(const actor of actors){
    if(actor.hp<=0)continue
    const hit=trace(actor,equipment[weapon].reach)
    if(hit)hits.push([actor,hit])
  }
  hits.sort((a,b)=>a[1].distance-b[1].distance)
  return hits.slice(0,weapon==='sword'?2:1)
}

export function pickupCooldown(type){
  return type==='health'?36:type==='ammo'?22:42
}

export function pickupDestination(s,type){
  if(!equipment[type])return 0
  if(isMelee(type))return 3
  const owned=s.slots.indexOf(type)
  if(owned!==-1)return owned+1
  if(!s.slots[0])return 1
  if(!s.slots[1])return 2
  return s.selectedSlot===3?s.lastGunSlot:s.selectedSlot
}

export function pickupPrompt(s,type){
  if(type==='health')return 'E · Medical kit'
  if(isMelee(type)&&s.inventory[type])return ''
  return type==='ammo'||equipment[type]?'E · Interact':''
}

export function resetPickup(p){
  p.type=p.originType??p.type
  p.dropped=null
  p.readyAt=p.refillAt=0
}

export function syncPickup(p,time){
  if(p.refillAt&&time>=p.refillAt)resetPickup(p)
  return time>=(p.readyAt??0)
}

function issue(id){
  const {capacity,reserve}=equipment[id]
  return {capacity,reserve,ammo:capacity}
}
export function playerState(){
  const inventory={pistol:issue('pistol'),knife:issue('knife'),scatter:null,carbine:null,ak:null,deagle:null,sword:null,sledge:null}
  return {
    health:100,inventory,...inventory.pistol,weapon:'pistol',reloading:false,
    slots:[null,'pistol','knife'],selectedSlot:2,lastGunSlot:2,weaponAt:-100,
    aiming:false,crouching:false,running:false,grounded:true,moving:false,speed:0,
    flashlight:false,grabbed:false,kills:0,remaining:0,prompt:'',message:'',
    time:0,progress:0,zone:1,zoneName:'Hollow Creek',
    wave:1,waveDuration,waveTime:0,waveProgress:0,score:0
  }
}

export function playerActions(ctx){
  const {state:s,input,emit}=ctx
  let reload=0,cooldown=0,contact=0,swapping=0,dry=false
  // History contains only actual equips. Slot reservations are not switches.
  let history=[],tap=false,quick=false,held=false
  function clearPending(){
    tap=false
    quick=held=false
  }
  const mirror=()=>Object.assign(s,s.inventory[s.weapon])
  const busy=()=>s.grabbed||s.reloading||contact>0||swapping>0
  function select(slot){
    if(!Number.isInteger(slot)||slot<1||slot>3||busy())return false
    s.selectedSlot=slot
    if(slot<3)s.lastGunSlot=slot
    const id=s.slots[slot-1]
    if(!id||id===s.weapon)return true
    clearPending()
    history=[s.weapon,...history].filter(old=>old!==id&&s.inventory[old]&&s.slots.includes(old))
    s.weapon=id
    s.weaponAt=s.time
    mirror()
    swapping=swapDuration
    cooldown=Math.max(cooldown,swapping)
    dry=s.aiming=false
    emit('weapon',{weapon:id,duration:swapping})
    return true
  }
  function equip(id){
    return !!s.inventory[id]&&select(s.slots.indexOf(id)+1)
  }
  function cancelReload(){
    if(reload>0)emit('reloadCancel',{weapon:s.weapon})
    reload=0
    s.reloading=false
  }
  function interrupt(shove=false){
    clearPending()
    cancelReload()
    contact=0
    s.aiming=false
    input.fire=input.aim=false
    if(shove)cooldown=Math.max(cooldown,.48)
  }
  function collect(p){
    if(s.grabbed||!syncPickup(p,s.time))return 0
    const {type,amount,dropped}=p
    let gain=0,replaced,oldItem
    if(type==='health'){
      gain=Math.min(100-s.health,amount??35)
      s.health+=gain
    }else if(type==='ammo'){
      for(const item of Object.values(s.inventory)){
        if(!item?.capacity)continue
        const extra=Math.min(item.capacity*8-item.reserve,amount??item.capacity*2)
        if(extra>0){item.reserve+=extra;gain+=extra}
      }
      mirror()
    }else if(equipment[type]){
      const item=s.inventory[type]
      if(item){
        if(!item.capacity)return 0
        const available=dropped?dropped.ammo+dropped.reserve:item.capacity*2
        gain=Math.min(item.capacity*8-item.reserve,available)
        if(gain>0)item.reserve+=gain
        mirror()
      }else{
        if(busy())return 0
        const slot=pickupDestination(s,type)
        replaced=s.slots[slot-1]
        if(replaced){
          oldItem=s.inventory[replaced]
          s.inventory[replaced]=null
        }
        s.slots[slot-1]=type
        s.inventory[type]=dropped??issue(type)
        select(slot)
        gain=1
      }
    }
    if(gain<=0)return 0
    // A dropped item passes between players with its exact remaining stock.
    // Swapping again never refreshes the node's original replenishment clock.
    p.originType??=type
    if(!p.refillAt)p.refillAt=s.time+pickupCooldown(p.originType)
    p.dropped=oldItem??null
    p.type=replaced??p.originType
    p.readyAt=replaced?Math.min(p.refillAt,s.time+.5):p.refillAt
    return gain
  }
  function update(dt){
    const pressed=key=>input.pressed.has(key)
    // Retain only the fraction of the last frame that crossed a held
    // repeat deadline. Do not bank missed shots during stalls or idle time.
    const carry=held&&input.fire&&cooldown>0 ? Math.max(0,dt-cooldown) : 0
    held=false
    cooldown=Math.max(0,cooldown-dt)
    if(cooldown<1e-8)cooldown=0
    // Only a press inside the last 80 ms can be queued. Resolve on the
    // first frame crossing the deadline, even on a 12 Hz client.
    if(dt>.12)tap=quick=false
    swapping=Math.max(0,swapping-dt)
    if(swapping<1e-8)swapping=0
    if(pressed('KeyF')){
      s.flashlight=!s.flashlight
      emit('flashlight',{on:s.flashlight})
    }
    if(s.grabbed)return clearPending()
    if(contact>0){
      contact-=dt
      if(contact<=0)ctx.survivors.attack(s.weapon)
    }
    if(pressed('KeyQ')&&contact<=0&&swapping<=.09){
      quick=true
    }
    for(let slot=1;slot<=3;slot++){
      if(pressed('Digit'+slot)){
        quick=false
        select(slot)
        break
      }
    }
    if(quick&&swapping<=0){
      quick=false
      const previous=history.find(id=>s.inventory[id]&&s.slots.includes(id)&&id!==s.weapon)
      if(previous){
        // The old item keeps its exact stock. Only an uninterrupted
        // completion below transfers reserve and commits the visual swap.
        cancelReload()
        equip(previous)
      }
    }
    if(swapping>0)return
    const weapon=s.weapon,stats=equipment[weapon],item=s.inventory[weapon]
    s.aiming=input.aim&&!isMelee(weapon)&&!s.reloading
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
      clearPending()
      reload=stats.reload
      s.reloading=true
      s.aiming=false
      emit('reload',{weapon,duration:reload})
      return
    }
    if(!input.fire)dry=false
    held=input.fire
    // One fresh press can bridge the end of a cooldown. A long cooldown,
    // empty item or interrupted action cannot store an attack.
    if(pressed('Mouse0')&&item.ammo>0&&cooldown<=.08)tap=true
    if((input.fire||pressed('Mouse0')||tap)&&cooldown<=0){
      tap=false
      if(isMelee(weapon)){
        contact=stats.contact
        cooldown=stats.cadence
        emit('swing',{weapon,duration:cooldown})
      }else if(item.ammo>0){
        item.ammo--
        mirror()
        cooldown=stats.cadence-(dt<=stats.cadence?carry:0)
        // The next eligible frame may be earlier than a full interval
        // after quantization. Finish cosmetic lens motion before sampling.
        s.shotWindow=cooldown
        emit('shot',{weapon,duration:stats.cadence})
        ctx.survivors.attack(weapon)
      }else if(!dry){
        emit('empty',{weapon})
        dry=true
      }
    }
  }
  return {update,collect,equip,select,interrupt,clearPending}
}

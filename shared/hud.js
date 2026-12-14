import {shock} from './threats.js'

const shove = {status:'',verb:'Press',instruction:'once to shove'}
const escape = {status:'Pinned',verb:'Press',instruction:'once to break free'}
const release = {status:'Pinned',verb:'Release',instruction:'then tap once'}

export function waveLabel(wave) {
  if (wave===1) return 'Hollow Creek'
  if (wave===2) return 'Runners inbound'
  return wave%4===0 ? 'Boss wave' : 'More infected'
}

export function nextSlot(s) {
  for (let i=0;i<3;i++) {
    const index=(s.selectedSlot+i)%3
    if (s.slots[index]) return index+1
  }
  return s.selectedSlot
}

// The web game announces attacks as events. Spawn sends authoritative
// snapshots, which can arrive twice or start midway through a wave.
export function createReadout() {
  let warning=null
  let lastTime=-1, lastRunner=-100, bossId=null
  let pinned=false, releaseFirst=false

  function event(s,name,until) {
    if (warning && s.time>=warning.until) warning=null
    if (warning?.urgent && (warning.leap
      ? name==='leaperCancel' || name==='leaperLand'
      : name==='bossShock' || name==='bossCancel')) warning=null
    if (s.mode!=='playing' || s.grabbed) return
    if (name==='leaperPounce' && until>s.time) {
      warning={text:'Leaper · Dodge',urgent:true,leap:true,until}
    } else if (name==='bossWindup') {
      warning={text:'Shockwave · Move away',urgent:true,until:until??s.time+shock.contact}
    } else if (name==='bossArrival' && !warning?.urgent && s.waveTime>2) {
      warning={text:'Boss inbound',until:s.time+1.75}
    } else if (name==='runnerRush' && s.time-lastRunner>4 && !warning) {
      lastRunner=s.time
      warning={text:'Runner charging',until:s.time+1.12}
    }
  }

  function detect(s,enemies,fresh) {
    let windup=false, pounce=false
    for (const e of enemies) {
      if (e.hp<=0) continue
      if (e.role==='leaper' && e.action==='pounce' && s.id!=null && e.targetId===s.id && e.impact>s.time) {
        pounce=true
        if (!warning?.leap || warning.until!==e.impact) event(s,'leaperPounce',e.impact)
      }
      if (e.role==='runner' && !fresh && e.rushAt>lastTime && s.time-e.rushAt<.4 &&
        Math.hypot(e.x-s.x,e.z-s.z)<13) event(s,'runnerRush')
      if (e.role!=='boss') continue
      if (bossId!==e.id) {
        bossId=e.id
        if (!fresh) event(s,'bossArrival')
      }
      if (e.action==='lunge' && e.style==='shock' && e.impact>s.time && Math.hypot(e.x-s.x,e.z-s.z)<shock.radius+1.5) {
        windup=true
        event(s,'bossWindup',e.impact)
      }
    }
    if (warning?.urgent && !(warning.leap?pounce:windup)) warning=null
  }

  function update(s,enemies,jumpHeld=false) {
    const fresh=lastTime<0 || s.time<lastTime || s.mode!=='playing'
    if (fresh) {
      warning=null
      lastRunner=-100
      bossId=null
      pinned=false
    }
    if (s.mode!=='playing') { lastTime=-1; return }
    if (s.grabbed || (warning && s.time>=warning.until)) warning=null
    if (enemies) detect(s,enemies,fresh)
    lastTime=s.time

    // A jump already held on contact cannot escape a pin. Once released,
    // never ask again while the authority processes the fresh press.
    const pin=!!(s.grabbed && s.pinned)
    releaseFirst=pin && jumpHeld && (!pinned || releaseFirst)
    pinned=pin
    const escapeCue=!s.grabbed?null:!pin?shove:releaseFirst?release:escape

    return {warning,escapeCue}
  }
  return {event,update}
}

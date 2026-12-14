// Core 2 screen boxes. Keep each box for the life of this device and change
// only what it shows. Button labels follow the player's native bindings.
const paper = '#f3eedb', amber = '#efb553', ink = '#0d110f', red = '#ff8166'
const names = { pistol:'Pistol', knife:'Knife', scatter:'Scattergun', carbine:'Carbine' }
const plates = {}
const off = 'display:none;pointer-events:none;'
let frame = 0, previous = '', kit = false, sprint = false, crouch = false
let score = 0, scoreUntil = 0, ammoUntil = 0, healthUntil = 0, reserve = 0, health = 100
let classic = false, controlsOpen = false, gain = 0

function box(id, text, style, interactive = false) {
  let piece = plates[id]
  if (!piece) {
    const config = { style:off, text:'' }
    if (interactive) config.press = {}
    piece = plates[id] = { node:spawn(config), frame:0 }
  }
  piece.frame = frame
  piece.node.text = text
  piece.node.style = style + (interactive ? '' : 'pointer-events:none;')
  return piece.node.press
}

const two = n => String(Math.max(0,Math.floor(n))).padStart(2,'0')
const clock = seconds => Math.floor(seconds / 60) + ':' + two(seconds % 60)
const at = (x,y) => 'position:absolute;left:' + Math.round(x) + 'px;top:' + Math.round(y) + 'px;'
const size = (w,h) => 'width:' + Math.round(w) + 'px;height:' + Math.round(h) + 'px;'
const font = (px,color=paper) => 'font:700 ' + Math.max(14,Math.round(px)) + 'px sans-serif;color:' + color + ';'
const middle = 'display:flex;align-items:center;justify-content:center;'
const shadow = 'text-shadow:1px 2px 2px #050706;'
const backing = 'background:rgba(10,13,12,.86);'
const alignRight = 'display:flex;justify-content:flex-end;align-items:center;'
const fade = remaining => 'opacity:' + Math.min(1,Math.max(0,remaining/.42)).toFixed(2) + ';'
const actionStyle = 'background:' + amber + '; &:hover { background:' + paper + ' } &:active { background:#d59030 }'
const label = (buttons,name,fallback) => String(buttons[name]?.label || fallback).toUpperCase()

function screen(s,buttons,signals,touch,x,y,w,h) {
  const paused = s.mode === 'paused', dead = s.mode === 'dead'
  const action = paused ? 'pause' : 'start'
  const call = paused ? 'RESUME' : dead ? 'TRY AGAIN' : 'START RUN'
  const actionKey = label(buttons,action,paused?'P':'Enter')
  const left = x + Math.round(w * .07), available = w * .86
  const tiny = h < 440, narrow = w < 520
  const compact = h<315 && (paused || controlsOpen)
  const title = Math.min(112, h * (compact ? .08 : .115), available / 6.45)
  const large = Math.max(16,Math.min(25,h * .032,w * .043))
  const small = Math.max(14,Math.min(18,h * .022,w * .034))
  const control = Math.max(48,Math.round(large * 2.52))
  const name = paused ? 'PAUSED' : dead ? 'OVERRUN' : 'AFTERFALL'
  const records = s.bestScore > 0 || s.bestWave > 0
  const best = 'BEST  ' + s.bestScore + '    /    TOP WAVE  ' + two(s.bestWave)
  const lines = paused || dead
    ? ['WAVE ' + two(s.wave) + '    /    ' + clock(s.time),
        'SCORE  ' + s.score + '    /    ' + s.kills + ' KILLS']
    : ['ENDLESS SURVIVAL']
  if (!paused && records) lines.push(best)

  const tips = []
  if ((paused || controlsOpen) && !touch) {
    tips.push(label(buttons,'move','WASD') + '  MOVE   ·   ' + label(buttons,'sprint','Shift') + '  SPRINT')
    tips.push(label(buttons,'fire','LMB') + '  ATTACK   ·   ' + label(buttons,'aim','RMB') + '  AIM')
    tips.push(label(buttons,'jump','Space') + '  JUMP / SHOVE   ·   ' + label(buttons,'collect','E') + '  PICK UP')
    tips.push(label(buttons,'reload','R') + '  RELOAD   ·   ' + label(buttons,'cycle','Q') + '  SWITCH')
    tips.push(label(buttons,'light','F') + '  LIGHT   ·   ' + label(buttons,'pause','P') + '  PAUSE')
    tips.push(label(buttons,'crouch','C') + '  CROUCH   ·   HOLD ' + label(buttons,'status','H') + '  STATUS')
  } else if ((paused || controlsOpen) && touch) {
    tips.push('DRAG TO LOOK    /    HOLD FIRE')
    tips.push('OPEN KIT FOR STATUS AND PAUSE')
  }
  const gap = tiny ? 4 : 13, row = Math.ceil(small * (tiny ? 1.26 : 1.6))
  const extra = dead ? 0 : touch ? 48 : row + 12
  const location = compact ? 0 : row + gap
  const block = location + row * (lines.length + tips.length) + title * 1.25 + 3 * gap + control + extra
  let top = Math.round(y + Math.max(5,(h-block)*.5))

  box('shade','',at(0,0)+size(canvas.width,canvas.height)
    + 'background:' + (dead ? 'rgba(37,7,5,.58);' : 'rgba(4,10,9,.36);'))
  if (location) box('location','HOLLOW CREEK',at(left,top)+font(small,amber)+'letter-spacing:.22em;'+shadow)
  top += location
  box('title',name,at(left,top)+font(title,dead?red:paper)+'font-weight:900;'+shadow)
  top += Math.ceil(title * 1.25) + gap
  for (let i=0; i<lines.length; i++) {
    box('summary'+i,lines[i],at(left,top)+font(small,lines[i]===best?amber:paper)+shadow)
    top += row
  }
  top += gap
  const main = box('main',touch ? call : call + '     [ ' + actionKey + ' ]',
    at(left,top)+size(Math.min(available,narrow?254:325),control)+font(large,ink)+middle+actionStyle,true)
  if (main?.pressed) signals[action] = true
  top += control
  if (!dead) {
    const option = paused ? 'HUD  /  '+(classic?'CLASSIC':'IMMERSIVE') : controlsOpen?'HIDE CONTROLS':'CONTROLS'
    const key = touch ? '' : '   [ '+label(buttons,'status','H')+' ]'
    const toggle = box('preference',option+key,
      at(left,top)+size(Math.min(available,narrow?254:325),extra)+font(small)+middle+shadow
        +'&:hover { color:'+amber+' } &:active { background:#292821 }',true)
    if (toggle?.pressed || buttons.status?.pressed) {
      if (paused) classic=!classic
      else controlsOpen=!controlsOpen
    }
    top += extra
  }
  top += gap
  for (let i=0; i<tips.length; i++) {
    box('tip'+i,tips[i],at(left,top)+font(small)+shadow)
    top += row
  }
}

// Two rows stay out of the left stick and fit a short landscape viewport.
// The kit swaps the command set in place, never covering the viewfinder.
function touchpad(s,signals) {
  const take = s.prompt?.startsWith('E · ')
  const controls = kit
    ? [['back','BACK'],['light','LIGHT'],['pause','II'],['run','RUN'],['low','LOW'],['reload','LOAD']]
    : [['kit','KIT'],['aim','AIM'],take?['collect','TAKE']:['reload','LOAD'],
       ['cycle','SWAP'],['jump','JUMP'],['fire',s.weapon==='knife'?'CUT':'FIRE']]
  const positions = [108,56,0]
  for (let i=0; i<controls.length; i++) {
    const [action,caption] = controls[i]
    const big = action==='fire'
    const active = action==='run' && sprint || action==='low' && crouch || action==='collect'
    const right = positions[i%3] + 3, bottom = i<3 ? 66 : 5
    const style = 'position:absolute;right:calc(env(safe-area-inset-right) + '+right+'px);'
      + 'bottom:calc(env(safe-area-inset-bottom) + '+bottom+'px);'
      + size(i%3===2?52:48,i<3?48:56) + middle + font(14,big||active?ink:paper)
      + 'border:1px solid ' + (big||active?amber:paper) + ';'
      + (big||active?'background:'+amber+';':backing)
      + '&:active { background:'+paper+';color:'+ink+' }'
    const press = box('pad'+action,caption,style,true)
    if (press?.held && (action==='fire'||action==='aim')) signals.held[action] = true
    if (!press?.pressed) continue
    if (action==='kit'||action==='back') kit = action==='kit'
    else if (action==='run') { sprint=!sprint; crouch=false; kit=false }
    else if (action==='low') { crouch=!crouch; sprint=false; kit=false }
    else {
      signals[action]=true
      if (kit) kit=false
    }
  }
  if (sprint) signals.held.sprint = true
  if (crouch) signals.held.crouch = true
}

function gameplay(s,buttons,signals,touch,x,y,w,h) {
  const edge = Math.round(Math.max(12,Math.min(w,h)*.046))
  const top = y + edge, left = x + edge, right = x + w - edge
  const base = Math.max(14,Math.min(18,h*.021,w*.039))
  const meter = Math.round(base*1.75)
  const width = Math.min(Math.round(base*10),w*.43)
  const next = Math.ceil(Math.max(0,s.waveDuration - s.waveTime))
  const knife = s.weapon==='knife'
  if (score !== s.score) {
    gain=(s.time<scoreUntil-.65 ? gain : 0) + s.score-score
    score=s.score
    scoreUntil=s.time+1.1
  }
  if (health !== s.health) { health=s.health; healthUntil=s.time+2.2 }
  if (reserve !== s.reserve) { reserve=s.reserve; ammoUntil=s.time+1.6 }
  const status = !s.grabbed && (classic || buttons.status?.held || (touch && kit))
  if (status) {
    // The native text layout collapses whitespace. Give time and wave
    // different boxes so two adjacent numbers can never run together.
    const tint = next<=4 ? red : amber
    box('wave','WAVE '+two(s.wave),at(left,top)+font(base,paper)+shadow)
    box('timer',clock(next),at(left+width-50,top)+size(50,base*1.16)+alignRight+font(base,tint)+shadow)
    box('progress','',at(left,top+meter*.86)+size(Math.max(1,width*next/s.waveDuration),2)+'background:'+tint+';')
    box('alive',s.remaining+' INFECTED',at(left,top+meter+2)+font(14,paper)+shadow)
    box('score','SCORE  '+s.score,at(right-width,top)+size(width,base*1.16)+alignRight+font(base)+shadow)
    box('kills',s.kills+(s.kills===1?' KILL':' KILLS'),at(right-width,top+meter+2)+size(width,17)+alignRight+font(14,amber)+shadow)
    if (classic) box('dot','',at(x+w/2-1.5,y+h/2-1.5)+size(3,3)+'background:'+paper+';box-shadow:0 0 2px #000;')
  } else if (!s.grabbed) {
    if (s.waveTime<1.85) {
      const intro=at(x+(w-width)*.5,y+h*.12)+size(width,meter)+middle
      box('arrival','WAVE '+two(s.wave),intro+font(base*1.24)+shadow+fade(1.85-s.waveTime))
    }
    if (s.time<scoreUntil && gain>0) {
      box('gain','+'+gain,at(right-width,top)+size(width,meter)+alignRight+font(base,amber)+shadow+fade(scoreUntil-s.time))
    }
  }
  const hurt = s.time-s.hurtAt
  if (hurt>=0 && hurt<.4) {
    box('wound','',at(x,y)+size(w,h)+'box-shadow:inset 0 0 8vmin 1.5vmin rgba(160,32,14,.62);'+fade(.4-hurt))
  }
  const statusY = touch ? top+2*meter+4 : y+h-edge-meter
  if (s.time<healthUntil || status) {
    box('health','+ '+Math.ceil(s.health)+' HP',at(left,statusY)+font(base,s.health<=30?red:paper)+shadow
      +(status?'':fade(healthUntil-s.time)))
  }
  const ammoLeft = Math.max(ammoUntil-s.time,1.6-(s.time-s.weaponAt),
    !knife && s.ammo<=s.capacity*.25 ? 1.45-(s.time-s.shotAt) : 0)
  if (!s.grabbed && (status || (!knife && (s.reloading || ammoLeft>0)))) {
    const ammo = s.reloading?'RELOADING':knife?'KNIFE':s.ammo+' / '+s.reserve
    const compact = !status && !touch && !s.prompt
    const bw = compact ? base*(s.reloading?8:6) : width
    const position = compact ? at(x+w*.61-bw*.5,y+h*.81) : at(right-width,statusY)
    box('ammo',ammo,position+size(bw,meter)+(compact?middle+backing:alignRight+shadow)
      +font(base,amber)+(status||s.reloading?'':fade(ammoLeft)))
  }
  if (s.grabbed) {
    kit=false
    const key = label(buttons,'jump','Space')
    const message = touch?'TAP ONCE TO SHOVE':'PRESS  '+key+'  ONCE TO SHOVE'
    const bw = touch?151:Math.min(w-22,base*19)
    const pos = touch?'position:absolute;right:calc(env(safe-area-inset-right) + 5px);bottom:calc(env(safe-area-inset-bottom) + 18px);'
      :at(x+(w-bw)/2,y+h*.61)
    const shove = box('shove',message,pos+size(bw,touch?68:meter+15)+middle+
      font(touch?14:base,ink)+actionStyle,true)
    if (shove?.pressed) signals.jump=true
    return
  }
  if (touch) touchpad(s,signals)
  let message = ''
  if (s.prompt?.startsWith('E · ')) {
    message=(touch?'TAKE':label(buttons,'collect','E'))+'  /  '+s.prompt.slice(4).toUpperCase()
  } else if (!knife && s.ammo===0 && !s.reloading) {
    message=s.reserve ? (touch?'LOAD':label(buttons,'reload','R')+'  /  RELOAD')
      : (touch?'SWAP':label(buttons,'cycle','Q')+'  /  SWITCH')
  } else if (s.message) message=s.message.toUpperCase()
  else if (s.time-s.weaponAt<1.3 && !(status && knife)) message=names[s.weapon]?.toUpperCase() || ''
  if (message) {
    const bw=Math.min(w-24,base*Math.max(6,message.length*.7+1.6))
    box('prompt',message,at(x+(w-bw)/2,touch?top+3*meter+10:y+h*.72)+size(bw,meter)+middle+font(base,amber)+backing)
  }
}

export function hud(s,buttons) {
  const signals = {held:{}}
  const [x,y,w,h] = canvas.safeArea
  const touch = !!pointer.touch
  frame++
  if (s.mode!==previous) {
    previous=s.mode
    kit=sprint=crouch=controlsOpen=false
    if (s.mode==='playing') {
      score=s.score
      health=s.health
      reserve=s.reserve
      scoreUntil=healthUntil=ammoUntil=gain=0
    }
  }
  if (s.mode==='playing') gameplay(s,buttons,signals,touch,x,y,w,h)
  else screen(s,buttons,signals,touch,x,y,w,h)
  for (const id in plates) {
    const piece = plates[id]
    if (piece.frame===frame-1) piece.node.style = off
  }
  return signals
}

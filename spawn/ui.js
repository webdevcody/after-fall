import {createReadout, nextSlot, waveLabel} from '../shared/hud.js'

// Core 2 screen boxes. Keep each box for the life of this device and change
// only what it shows. Button labels follow the player's native bindings.
const paper = '#f3eedb', amber = '#efb553', ink = '#0d110f', red = '#ff8166'
const readout = createReadout()
const plates = {}
const off = 'display:none;pointer-events:none;'
let frame = 0, previous = '', kit = false, sprint = false, crouch = false
let score = 0, kills = 0, scoreUntil = 0, ammoUntil = 0, reserve = 0
let classic = false, controlsOpen = false, gain = 0

function box(id, text, style, interactive = false) {
  let piece = plates[id]
  if (!piece) {
    const config = { style:off, text:'' }
    if (interactive) { config.press = {}; config.hover = {} }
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

const teamColors = ['#86d7ff','#efa943','#c6e590','#ea9ab4']

// Follow the same seat codes and colors as the markers above teammates.
// Player-supplied names are text, never selectors or part of the box IDs.
function squad(s,left,top,width,row,showMenu=false) {
  let i=0
  for (const player of s.roster || []) {
    if (player.mode==='menu' && !showMenu) continue
    const seat = player.seat
    const id = 'seat'+seat, y = top+i*row
    const title = 'P'+(seat+1)
    const name = player.own?'YOU':String(player.name || '').replace(/\s+/g,' ').trim() || 'Survivor'
    const status = player.mode==='menu'?'LOBBY':player.mode==='dead'?
      (player.respawnIn>0?'BACK '+Math.ceil(player.respawnIn)+'s':'DOWN'):
      player.grabbed?(player.pinned?'PINNED':'GRABBED'):player.mode==='paused'?'OPTIONS':'ALIVE'
    const tint = player.grabbed || player.mode==='dead' ? red : paper
    const room = Math.floor((width-112)/13)
    const letters = Array.from(name)
    const short = letters.length>room?letters.slice(0,room-1).join('')+'…':name
    const text = title + (room>=3?'   '+short:'')
    box(id,text,at(left,y)+size(width-78,row)+font(14,teamColors[seat])+shadow
      +'display:flex;align-items:center;overflow:hidden;white-space:nowrap;')
    box(id+'state',status,at(left+width-78,y)+size(78,row)+alignRight+font(14,tint)+shadow)
    i++
  }
}

// Rasterized from the web's original SVG and Barlow location lockup.
// Core 2 paints an image and a named font directly on local screen boxes.
const wordmark = '@asset:spawn/interface/afterfall.png'
const display = '@asset:public/interface/barlow-condensed-600.woff2'
const cinema = 'background:linear-gradient(90deg,rgba(5,11,11,.93),rgba(7,14,14,.71) 24%,rgba(10,13,13,.11) 60%,transparent 85%);'
const face = (px,color) => 'font:600 '+Math.round(px)+'px "'+display+'",sans-serif;color:'+color+';letter-spacing:.09em;'
const mono = (px,color) => 'font:500 '+Math.round(px)+'px monospace;color:'+color+';'

function home(s,buttons,signals,touch,x,y,w,h) {
  const joining = s.teamWave>0 && s.teamActive>0
  const short = h<480, narrow = w<540
  const left = x + Math.round(w*.073)
  const width = Math.min(w*.854,Math.max(260,Math.min(475,h*.35)))
  const height = Math.round(Math.max(touch?48:short?32:38,Math.min(79,h*.0625)))
  const gap = short?3:Math.round(height*.09)
  const caption = Math.min(20,Math.max(14,h*.016))
  const body = Math.max(17,Math.min(39,h*.0293))
  const records = !short && (s.bestWave>0 || s.bestScore>0)
  const recordHeight = records ? Math.round(Math.max(34,h*.073)) : 0
  const before = short?5:Math.round(h*.021)
  const after = short?9:Math.round(h*.065)
  const block = before+Math.ceil(caption*1.2)+after+3*height+2*gap+recordHeight
  const logoWidth = Math.max(1,Math.floor(Math.min(w*(narrow ? .854 : .43),Math.max(230,h*.69),(h-block-16)*1491/450)))
  const logoHeight = Math.round(logoWidth*450/1491)
  let top = Math.round(y+(h-logoHeight-block)*.5)
  const frameStyle = at(0,0)+size(canvas.width,canvas.height)
  box('shade','',frameStyle+cinema)
  box('shadeEnds','',frameStyle+'background:linear-gradient(0deg,rgba(6,11,12,.72),transparent 29%,transparent 84%,rgba(8,16,15,.23));')
  box('wordmark','AFTERFALL',at(left,top)+size(logoWidth,logoHeight)
    +'color:transparent;background-image:url("'+wordmark+'");background-size:100% 100%;background-repeat:no-repeat;')
  top+=logoHeight+before
  const captionText = joining ? 'IN PROGRESS  ·  WAVE '+two(s.teamWave)+'  ·  '+s.teamActive+' ALIVE'
    : s.coop ? 'ENDLESS SURVIVAL  ·  1–4 PLAYERS' : 'ENDLESS SURVIVAL'
  box('tagline',captionText,at(left,top)+mono(caption,joining?amber:paper)+shadow+
    (narrow?'letter-spacing:0;':joining?'letter-spacing:.045em;':'letter-spacing:.17em;'))
  top+=Math.ceil(caption*1.2)+after

  const full = s.roster?.length>=s.maxPlayers
  const actions = ['start','status','pause','invite']
  const selected = !touch && actions.find(id=>plates['row'+id]?.node.hover?.on) || 'start'
  function item(action,title,key,index,indent=0,length=width) {
    const primary = selected===action
    const local = index<3, bw = Math.round(length)
    const px = local && !indent?body:Math.max(16,Math.min(body,21))
    const rowY = local?top+index*(height+gap):y+h-height-Math.round(h*.035)
    const rowX = left+indent
    const tint = primary?ink:local?paper:amber
    const padding = Math.round(Math.min(px*1.5,bw*.126))
    const plate = at(rowX,rowY)+size(bw,height)+face(px,tint)
      +'display:flex;align-items:center;padding-left:'+padding+'px;'
      +(primary?'background:'+amber+';':shadow)+'&:active { background:#bd8536 }'
    const press = box('row'+action,title,plate,true)
    if (primary) {
      box('arrow'+action,'▸',at(rowX+3,rowY)+size(padding-4,height)+middle+font(px,ink))
      const stripes = at(rowX+bw-height*.72,rowY+height*.18)+size(height*.5,height*.64)
      if (bw>200) box('stripes'+action,'',stripes+'background:repeating-linear-gradient(-61deg,rgba(18,21,15,.27) 0px 3px,transparent 3px 6px);')
    }
    if (!touch) {
      const hint = label(buttons,action,key)
      const hintRight = primary && bw>200 ? height*.94 : 13
      box('key'+action,hint,at(rowX+bw-78-hintRight,rowY)+size(78,height)+alignRight+mono(14,primary?ink:'#d8d8ca'))
    }
    return press?.pressed || buttons[action]?.pressed
  }
  if (item('start',joining?'JOIN RUN':'START RUN','Enter',0)) signals.start=true
  if (item('status','CONTROLS','H',1)) controlsOpen=true
  const split = short && s.coop
  if (item('pause','SETTINGS','P',2,0,split?width*.53:width)) signals.settings=true
  if (s.coop) {
    if (full) box('full','SQUAD FULL',at(left+(split?width*.56:0),split?top+2*(height+gap):y+h-height-Math.round(h*.035))
      +size(split?width*.44:width,height)+face(16,amber)+middle)
    else if (item('invite',split?'INVITE':'INVITE SQUAD','I',split?2:3,split?width*.56:0,split?width*.44:width)) signals.invite=true
  }
  top+=3*height+2*gap
  if (records) box('record','BEST  '+s.bestScore+'    /    TOP WAVE  '+two(s.bestWave),
    at(left,top+recordHeight*.42)+face(Math.max(16,body*.78),'#d4d5c5')+shadow)
  if (s.roster?.length>1 && w>=830) {
    const rw=Math.min(280,w*.27), rx=x+w-rw-Math.max(75,w*.08)
    const row=Math.max(22,Math.round(body*1.2)), ry=y+h*.5-(s.roster.length+1)*row*.5
    box('squad','SQUAD   /   '+s.teamActive+' ALIVE',at(rx,ry)+face(Math.max(17,body*.84),amber)+shadow)
    squad(s,rx,ry+row,rw,row,true)
  }
}

function screen(s,buttons,signals,touch,x,y,w,h) {
  const paused = s.mode === 'paused', dead = s.mode === 'dead'
  const shared = s.coop && s.teamSize>1
  const waiting = dead && s.respawnIn>0 && s.teamActive>0
  const joining = !paused && !waiting && s.teamWave>0 && s.teamActive>0
  const wipe = dead && !joining && !waiting && shared
  const action = paused ? 'pause' : 'start'
  const call = paused ? 'RESUME' : joining ? 'JOIN RUN' : wipe ? 'NEW RUN' : dead ? 'TRY AGAIN' : 'START RUN'
  const actionKey = label(buttons,action,paused?'P':'Enter')
  const left = x + Math.round(w * .07), available = w * .86
  const tiny = h<440, narrow = w<520
  const compact = h<340 && (paused || controlsOpen)
  const title = Math.min(112,h*(compact ? .073 : .115),available/6.6)
  const large = Math.max(16,Math.min(25,h*.032,w*.043))
  const small = Math.max(14,Math.min(18,h*.022,w*.034))
  const control = Math.max(48,Math.round(large*2.52))
  const name = paused ? (shared?'OPTIONS':'PAUSED') : waiting ? 'DOWN' : wipe ? 'SQUAD LOST' : dead ? 'OVERRUN' : 'CONTROLS'
  const lines = []
  if (paused && shared) lines.push(!s.grabbed?'MATCH LIVE  ·  YOU CAN BE HIT'
    :s.pinned?'PINNED  ·  RESUME TO BREAK FREE':'GRABBED  ·  RESUME TO SHOVE')
  if (waiting) lines.push('RESPAWN IN  '+Math.ceil(s.respawnIn)+'s','IF A TEAMMATE SURVIVES')
  if (joining) lines.push('IN PROGRESS  ·  WAVE '+two(s.teamWave)+'  ·  '+s.teamActive+' ALIVE')
  else if (paused || dead) {
    if (!compact) lines.push('WAVE ' + two(s.wave) + '    /    ' + clock(s.time))
    lines.push((shared?'TEAM ':'')+'SCORE  '+s.score+'    /    '+(shared?'YOU  ':'')+s.kills+' KILLS')
  } else lines.push(s.coop?'ENDLESS SURVIVAL  ·  1–4 PLAYERS':'ENDLESS SURVIVAL')
  if (!waiting && !joining && !paused && !compact && (s.bestScore>0 || s.bestWave>0))
    lines.push('BEST  '+s.bestScore+'    /    TOP WAVE  '+two(s.bestWave))

  const tips = []
  if ((paused || controlsOpen) && !touch) {
    tips.push(label(buttons,'move','WASD')+'  MOVE   ·   '+label(buttons,'sprint','Shift')+'  SPRINT   ·   '+label(buttons,'light','F')+'  LIGHT')
    tips.push(label(buttons,'fire','LMB')+'  ATTACK   ·   '+label(buttons,'reload','R')+'  RELOAD')
    tips.push(label(buttons,'aim','RMB')+' / OPTION / ALT / '+label(buttons,'alternate','Z')+'  AIM')
    tips.push(label(buttons,'jump','Space')+'  JUMP / ESCAPE   ·   '+label(buttons,'collect','E')+'  PICK UP')
    tips.push(label(buttons,'slot1','1')+' / '+label(buttons,'slot2','2')+'  RANGED   ·   '+label(buttons,'slot3','3')+'  MELEE')
    tips.push(label(buttons,'crouch','C')+'  CROUCH   ·   HOLD '+label(buttons,'status','H')+'  STATUS   ·   '+label(buttons,'pause','P')+'  MENU')
  } else if ((paused || controlsOpen) && touch) {
    tips.push('DRAG TO LOOK    /    HOLD FIRE')
    tips.push('OPEN KIT FOR STATUS AND MENU')
  }

  const gap = tiny ? 4 : 13, row = Math.ceil(small * (tiny ? 1.26 : 1.6))
  const extra = dead ? 0 : touch ? 48 : row + 12
  const location = compact ? 0 : row + gap
  const block = location + row * (lines.length + tips.length) + title * 1.25 + 3 * gap + (waiting ? 0 : control) + extra
  const roster = s.coop && (s.roster?.length||0)>1
  const stacked = roster && w<830 && block+(s.roster.length+1)*row+24<h
  const total = block+(stacked?(s.roster.length+1)*row:0)
  let top = Math.round(y + Math.max(5,(h-total)*.5))
  const center = top + block * .5
  const width = Math.min(available,narrow?288:350)

  box('shade','',at(0,0)+size(canvas.width,canvas.height)
    + 'background:' + (dead ? 'rgba(37,7,5,.58);' : 'rgba(4,10,9,.36);'))
  if (location) box('location','HOLLOW CREEK',at(left,top)+font(small,amber)+'letter-spacing:.22em;'+shadow)
  top += location
  box('title',name,at(left,top)+face(title,dead?red:paper)+shadow)
  top += Math.ceil(title * 1.25) + gap
  for (let i=0; i<lines.length; i++) {
    const highlight = lines[i].startsWith('BEST') || (i===0 && (waiting || joining))
    const color = paused && shared && i===0 ? red : highlight ? amber : paper
    box('summary'+i,lines[i],at(left,top)+font(small,color)+shadow)
    top += row
  }
  top += gap
  if (!waiting) {
    const main = box('main',touch ? call : call+'     [ '+actionKey+' ]',
      at(left,top)+size(width,control)+font(large,ink)+middle+actionStyle,true)
    if (main?.pressed) signals[action] = true
    top += control
  }
  if (!dead) {
    const option = paused ? (narrow?'':'HUD  /  ')+(classic?'CLASSIC':'IMMERSIVE') : controlsOpen?'BACK':'CONTROLS'
    const key = touch ? '' : '   [ '+label(buttons,'status','H')+' ]'
    const inviteWidth = s.coop ? Math.round(width*.4) : 0
    const secondary = font(Math.min(small,16))+middle+shadow+'&:hover { color:'+amber+' } &:active { background:#292821 }'
    const toggle = box('preference',option+key,at(left,top)+size(width-inviteWidth,extra)+secondary,true)
    if (toggle?.pressed || buttons.status?.pressed) {
      if (paused) classic=!classic
      else controlsOpen=!controlsOpen
    }
    if (s.coop) {
      const pos = at(left+width-inviteWidth,top)+size(inviteWidth,extra)
      if (s.roster?.length>=s.maxPlayers) box('full','FULL',pos+middle+font(small,amber)+shadow)
      else {
        const text = touch ? 'INVITE' : 'INVITE  [ '+label(buttons,'invite','I')+' ]'
        const invite = box('invite',text,pos+secondary,true)
        if (invite?.pressed || buttons.invite?.pressed) signals.invite=true
      }
    }
    top += extra
  }
  top += gap
  for (let i=0; i<tips.length; i++) {
    box('tip'+i,tips[i],at(left,top)+face(small+1,paper)+shadow)
    top += row
  }
  if (roster && (stacked || w>=830)) {
    const rosterWidth = stacked ? width : Math.min(300,w*.28)
    const rx = stacked ? left : x+w-rosterWidth-Math.max(75,w*.08)
    const ry = stacked ? top+gap : center-(s.roster.length+1)*row*.5
    box('squad','SQUAD   /   '+s.teamActive+' ALIVE',at(rx,ry)+font(small,amber)+shadow)
    squad(s,rx,ry+row,rosterWidth,row,true)
  }
}
// Two rows stay out of the left stick and fit a short landscape viewport.
// The kit swaps the command set in place, never covering the viewfinder.
function touchpad(s,signals,melee) {
  const take = s.prompt?.startsWith('E · ')
  const controls = kit
    ? [['back','BACK'],['light','LIGHT'],['pause','MENU'],['run','RUN'],['low','LOW'],['reload','LOAD']]
    : [['kit','KIT'],['aim','AIM'],take?['collect','TAKE']:['reload','LOAD'],
       ['slot'+nextSlot(s),'SWAP'],['jump','JUMP'],['fire',melee?'HIT':'FIRE']]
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

function gameplay(s,buttons,signals,touch,x,y,w,h,view) {
  const edge = Math.round(Math.max(12,Math.min(w,h)*.046))
  const top = y + edge, left = x + edge, right = x + w - edge
  const base = Math.max(14,Math.min(18,h*.021,w*.039))
  const meter = Math.round(base*1.75)
  const width = Math.min(Math.round(base*10),w*.43)
  const next = Math.ceil(Math.max(0,s.waveDuration - s.waveTime))
  const {melee,slots,warning,slotTime,escapeCue} = view
  const shared = s.teamSize>1
  if (score<s.score && (!shared || s.kills>kills)) {
    gain=(s.time<scoreUntil-.65 ? gain : 0) + s.score-score
    scoreUntil=s.time+1.1
  }
  score=s.score
  kills=s.kills
  if (reserve !== s.reserve) { reserve=s.reserve; ammoUntil=s.time+1.6 }
  const status = !s.grabbed && (classic || buttons.status?.held || (touch && kit))
  const showSquad = status && shared && s.roster?.length
  const squadWidth = Math.min(230,touch?(right-left)*.5-5:right-left-width-8)
  const compact = touch && h<300
  const squadY = top+2*meter+(compact?-6:4)
  const row = compact?17:Math.min(meter,Math.ceil(h*.018)+13)
  const boss = s.wave%4===0
  const notify = !warning?.leap && (warning || (!s.grabbed && s.waveTime<1.85 && (!status || s.wave===2 || boss)))
  const replaceScore = notify && status && w<800
  if (status) {
    // The native text layout collapses whitespace. Give time and wave
    // different boxes so two adjacent numbers can never run together.
    const tint = next<=4 ? red : amber
    box('wave','WAVE '+two(s.wave),at(left,top)+font(base,paper)+shadow)
    box('timer',clock(next),at(left+width-50,top)+size(50,base*1.16)+alignRight+font(base,tint)+shadow)
    box('progress','',at(left,top+meter*.86)+size(Math.max(1,width*next/s.waveDuration),2)+'background:'+tint+';')
    box('alive',s.remaining+' INFECTED',at(left,top+meter+2)+font(14,paper)+shadow)
    if (!replaceScore) {
      const tally = Math.min(225,right-left-width-5)
      const title = shared ? (w<480?'TEAM  ':'TEAM SCORE  ') : 'SCORE  '
      const count = s.kills+(s.kills===1?' KILL':' KILLS')+(shared?'  /  TEAM '+s.teamKills:'')
      box('score',title+s.score,at(right-tally,top)+size(tally,base*1.16)+alignRight+font(base)+shadow)
      box('kills',count,at(right-tally,top+meter+2)+size(tally,17)+alignRight+font(14,amber)+shadow)
    }
    if (showSquad) squad(s,left,squadY,squadWidth,row)
    if (classic) box('dot','',at(x+w/2-1.5,y+h/2-1.5)+size(3,3)+'background:'+paper+';box-shadow:0 0 2px #000;')
  } else if (!s.grabbed) {
    if (!warning && s.waveTime>=1.85 && shared && s.teamActive===1) {
      let backup=Infinity
      for (const ally of s.roster || [])
        if (!ally.own && ally.respawnIn>0) backup=Math.min(backup,ally.respawnIn)
      if (backup<Infinity) {
        const warning='LAST ALIVE  /  ALLY BACK IN '+Math.ceil(backup)+'s'
        box('backup',warning,at(left,y+h*.12)+size(right-left,meter)+middle+font(base,amber)+shadow)
      }
    }
    if (s.time<scoreUntil && gain>0) {
      box('gain','+'+gain,at(right-width,top)+size(width,meter)+alignRight+font(base,amber)+shadow+fade(scoreUntil-s.time))
    }
  }
  if (notify) {
    const attack = warning?.urgent
    const intro = 'WAVE '+two(s.wave)+((s.wave===2 || boss)?'  /  '+waveLabel(s.wave).toUpperCase():'')
    const title = warning ? warning.text.toUpperCase() : status ? waveLabel(s.wave).toUpperCase() : intro
    // At phone widths, temporarily use the score area so urgent cues never
    // cover the squad, pickup instructions or touch controls.
    const bw = Math.min(right-left-(replaceScore?width+5:0),Math.max(118,Math.round(base*(title.length*.68+1))))
    const pos = replaceScore ? at(right-bw,top) : at(x+(w-bw)*.5,y+h*.12)
    const banner = pos+size(bw,replaceScore?meter*1.55:meter)+middle+'text-align:center;'
    const style = face(base*(replaceScore?1:1.24),attack?red:warning || boss || s.wave===2?amber:paper)
    box('arrival',title,banner+style+(warning?backing:shadow)+fade(attack?1:warning?warning.until-s.time:1.85-s.waveTime))
  }
  const statusY = touch ? top+2*meter+4 : y+h-edge-meter
  const ammoLeft = Math.max(ammoUntil-s.time,1.6-(s.time-s.weaponAt),
    !melee && s.ammo<=s.capacity*.25 ? 1.45-(s.time-s.shotAt) : 0)
  const showAmmo = !s.grabbed && !melee && (status || s.reloading || ammoLeft>0)
  const picking = !warning?.leap && s.prompt?.includes('→')
  const showSlots = !s.grabbed && (status || slotTime>0 || picking)
  if (showAmmo) {
    const ammo = s.reloading?'RELOADING':s.ammo+' / '+s.reserve
    const glance = !status && !touch && !s.prompt && !showSlots && !warning?.leap
    const bw = glance ? base*(s.reloading?8:6) : width
    const position = glance ? at(x+w*.61-bw*.5,y+h*.81) : at(right-width,compact?squadY:statusY)
    box('ammo',ammo,position+size(bw,compact?row:meter)+(glance?middle+backing:alignRight+shadow)
      +font(base,amber)+(status||s.reloading?'':fade(ammoLeft)))
  }
  const slotRow = compact ? 17 : Math.round(base*1.58)
  const slotTop = (compact?squadY:statusY)+(showAmmo?(compact?row:meter):0)
  if (showSlots) {
    const stacked = touch || w<775
    const bw = stacked ? Math.min(174,(w-2*edge)/2-3) : Math.min(base*10.5,(w-width*2-2*edge-24)/3)
    const sx = touch ? right-bw : stacked ? left : x+w*.5-bw*1.5-4
    const sy = touch ? slotTop : y+h-edge-(stacked ? 3*slotRow : meter)
    const opacity = status || picking ? '' : fade(slotTime)
    for (const item of slots) {
      const n = item.number, key = touch ? n : label(buttons,'slot'+n,n)
      const pos = at(sx+(stacked?0:(n-1)*(bw+4)),sy+(stacked?(n-1)*slotRow:0))
      const tint = item.selected || item.held ? amber : item.id ? paper : '#c4c3b8'
      const name = key+'   '+item.label.toUpperCase()
      const style = size(bw,slotRow-1)+face(base,tint)+middle+backing+opacity
      const line = item.held ? 'solid' : 'dashed'
      box('slot'+n,name,pos+style+(item.held||item.selected?'border-left:3px '+line+' '+amber+';':''))
    }
  }
  if (escapeCue) {
    kit=false
    const key = label(buttons,'jump','Space')
    const pinned = !!escapeCue.status
    const prefix = pinned ? 'PINNED  /  ' : ''
    const instruction = touch ? (pinned?'TAP ONCE TO BREAK FREE':'TAP ONCE TO SHOVE')
      : escapeCue.verb.toUpperCase()+'  '+key+'  '+escapeCue.instruction.toUpperCase()
    const bw = touch?151:Math.min(w-22,base*(pinned?24:19))
    const pos = touch?'position:absolute;right:calc(env(safe-area-inset-right) + 5px);bottom:calc(env(safe-area-inset-bottom) + 18px);'
      :at(x+(w-bw)/2,y+h*(pinned ? .68 : .61))
    const lettering = pinned ? face(touch?16:w<380?14:base+2,ink) : font(touch?14:base,ink)
    const shove = box('shove',prefix+instruction,pos+size(bw,touch?68:meter+(pinned?21:15))+middle+
      lettering+'text-align:center;'+actionStyle,true)
    if (shove?.pressed) signals.jump=true
    return
  }
  if (touch) touchpad(s,signals,melee)
  let message = ''
  if (warning?.leap) {
    message=warning.text.toUpperCase()
  } else if (s.prompt?.startsWith('E · ')) {
    message=(touch?'TAKE':label(buttons,'collect','E'))+'  /  '+s.prompt.slice(4).toUpperCase()
  } else if (!melee && s.ammo===0 && !s.reloading) {
    message=s.reserve ? (touch?'LOAD':label(buttons,'reload','R')+'  /  RELOAD')
      : (touch?'SWAP':label(buttons,'slot3','3')+'  /  MELEE')
  } else if (s.message) message=s.message.toUpperCase()
  else if (s.time-s.pickupAt<1.3) {
    if (s.pickupType==='health') message='MEDICAL KIT USED'
    if (s.pickupType==='ammo') message='AMMO COLLECTED'
  }
  if (message) {
    const bw=Math.min(w-24,base*Math.max(6,message.length*.58+1.6))
    let px=x+(w-bw)/2, py=Math.min(y+h*.72,y+h-edge-3*slotRow-meter-4)
    if (touch && warning?.leap) {
      // Keep the approach visible above the reticle, clear of the thumb pad.
      py=y+h*.68
      if (py+meter>y+h-120) px=Math.min(px,x+w-bw-166)
    } else if (touch) {
      py=Math.max(showSquad?squadY+4*row:0,showSlots?slotTop+3*slotRow:top+3*meter)+5
    }
    box('prompt',message,at(px,py)+size(bw,meter)+middle+face(base+1,warning?.leap?red:amber)+backing)
  }
}

export function hud(s,buttons,enemies) {
  const signals = {held:{}}
  const [x,y,w,h] = canvas.safeArea
  const touch = !!pointer.touch
  const view = readout.update(s,enemies,buttons.jump?.held)
  frame++
  if (s.mode!==previous) {
    previous=s.mode
    kit=sprint=crouch=controlsOpen=false
    if (s.mode==='playing') {
      score=s.score
      kills=s.kills
      reserve=s.reserve
      scoreUntil=ammoUntil=gain=0
    }
  }
  if (s.mode==='playing') gameplay(s,buttons,signals,touch,x,y,w,h,view)
  else if (s.mode==='menu' && !controlsOpen) home(s,buttons,signals,touch,x,y,w,h)
  else screen(s,buttons,signals,touch,x,y,w,h)
  for (const id in plates) {
    const piece = plates[id]
    if (piece.frame===frame-1) piece.node.style = off
  }
  return signals
}

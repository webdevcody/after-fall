import {carriage,collapse,focusPitch,cameraEye} from '../shared/motion.js'
import * as T from 'three'

export function controls(ctx){
  const {input,state,camera,renderer,action,emit}=ctx
  const {keys,pressed}=input
  const canvas=renderer.domElement
  const motion=new T.Vector3()
  const up=new T.Vector3(0,1,0)
  const down=key=>Number(keys.has(key))
  const playing=()=>state.mode==='playing'

  const aimKeys=new Set(['AltLeft','AltRight','KeyZ','Mouse2'])
  function syncAim(){
    input.aim=keys.has('AltLeft')||keys.has('AltRight')||keys.has('KeyZ')||keys.has('Mouse2')
  }

  let pendingClick=false,drag=0,hold=0
  function cancelPointer(){
    pendingClick=input.fire=false
    pressed.delete('Mouse0')
    keys.delete('Mouse2')
    syncAim()
    ctx.clearPending?.()
  }
  function clear(){
    cancelPointer()
    pressed.clear()
    keys.clear()
    input.dx=input.dy=0
    input.fire=input.aim=false
  }
  function lock(){
    if(document.pointerLockElement===canvas)return
    try{canvas.requestPointerLock?.()?.catch(()=>{})}catch{/* drag fallback */}
  }
  function look(dx,dy){
    if(state.grabbed)return
    const sensitivity=.00215*state.sensitivity*(state.aiming?.65:1)
    camera.rotation.y-=dx*sensitivity
    // Clamp only the player's angle. Temporary camera offsets can extend
    // above or below it without altering the next manual input.
    camera.rotation.x=T.MathUtils.clamp(camera.rotation.x-addedPitch-dy*sensitivity,-1.48,1.48)+addedPitch
    input.dx+=dx
    input.dy+=dy
  }
  function unlock(){emit('unlock')}
  addEventListener('pointerdown',unlock,true)
  addEventListener('keydown',unlock,true)
  addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.metaKey)return
    if(playing()&&aimKeys.has(e.code)){
      e.preventDefault()
      if(!e.repeat)keys.add(e.code)
      syncAim()
      return
    }
    // Keep browser and OS shortcuts available outside the active game.
    if(e.altKey&&!keys.has('AltLeft')&&!keys.has('AltRight'))return
    if(e.code==='Escape'&&!e.repeat){
      if(playing())action('pause')
      else if(state.mode==='paused')action('resume')
      return
    }
    if(!playing())return
    if(e.code==='KeyM'&&!e.repeat)action('mute')
    if(e.altKey||e.code==='Space'||e.code.startsWith('Arrow')||e.ctrlKey)e.preventDefault()
    if(!e.repeat&&!keys.has(e.code))pressed.add(e.code)
    keys.add(e.code)
  })
  addEventListener('keyup',e=>{
    if(keys.delete(e.code)&&aimKeys.has(e.code)){
      if(playing())e.preventDefault()
      syncAim()
    }
  })
  canvas.addEventListener('contextmenu',e=>e.preventDefault())
  canvas.addEventListener('mousedown',e=>{
    if(!playing())return
    if(e.button===0&&!state.grabbed){
      if(document.pointerLockElement===canvas){
        pressed.add('Mouse0')
        input.fire=true
      }else{
        // Embedded browsers may deny pointer lock. Dragging to look must
        // remain possible without spending ammunition.
        pendingClick=true
        drag=hold=0
      }
    }
    if(e.button===2){keys.add('Mouse2');syncAim()}
  })
  // Chrome can keep delivering captured moves with negative coordinates
  // and report HTML as the mouseout target when leaving the viewport.
  const outside=e=>e.clientX<0||e.clientY<0||e.clientX>=globalThis.innerWidth||e.clientY>=globalThis.innerHeight
  addEventListener('pointercancel',cancelPointer)
  addEventListener('mouseout',e=>{
    if(document.pointerLockElement!==canvas&&(!e.relatedTarget||outside(e)))cancelPointer()
  })
  addEventListener('mouseup',e=>{
    if(e.button===0){
      if(pendingClick&&drag<5&&playing()&&!state.grabbed)pressed.add('Mouse0')
      pendingClick=false
      input.fire=false
    }
    if(e.button===2){keys.delete('Mouse2');syncAim()}
  })
  addEventListener('mousemove',e=>{
    if(!playing())return
    if(document.pointerLockElement!==canvas&&outside(e))return cancelPointer()
    if(pendingClick)drag+=Math.hypot(e.movementX,e.movementY)
    if(document.pointerLockElement===canvas||e.buttons)look(e.movementX,e.movementY)
  })
  let wasLocked=false
  document.addEventListener('pointerlockchange',()=>{
    const locked=document.pointerLockElement===canvas
    if(wasLocked&&!locked&&playing())action('pause')
    wasLocked=locked
  })
  addEventListener('blur',()=>{
    clear()
    if(playing())action('pause')
  })

  let rig=carriage(),track=focusPitch(),addedPitch=0,lastYaw=0,fallen
  let feet=0,vy=0,eye=1.57,distance=0
  function spawn([x,z,yaw],pitch=-.08){
    clear()
    feet=ctx.level.height(x,z)
    eye=1.57
    vy=distance=0
    camera.position.set(x,feet+eye,z)
    camera.rotation.set(pitch,yaw,0,'YXZ')
    state.grounded=true
    camera.fov=82
    rig=carriage()
    track=focusPitch()
    fallen=null
    addedPitch=0
    lastYaw=yaw
    state.strideWeight=state.stridePhase=state.shotLift=0
    state.roll=state.deathElapsed=state.breathPhase=state.exertion=0
    camera.updateProjectionMatrix()
  }
  function update(dt){
    // Without lock, an early drag owns this gesture. A stationary hold
    // begins continuous fire and consumes the click before mouseup.
    if(state.grabbed)pendingClick=false
    if(pendingClick&&drag<5&&(hold+=dt)>=.15){
      pendingClick=false
      input.fire=true
      pressed.add('Mouse0')
    }
    syncAim()
    const pos=camera.position
    camera.rotation.x-=addedPitch
    addedPitch=0
    look((down('ArrowRight')-down('ArrowLeft'))*dt*670,(down('ArrowDown')-down('ArrowUp'))*dt*670)
    state.crouching=keys.has('KeyC')||keys.has('ControlLeft')||keys.has('ControlRight')
    state.running=!state.crouching&&!state.aiming&&(keys.has('ShiftLeft')||keys.has('ShiftRight'))
    const wet=false
    const speed=(state.crouching?1.55:state.aiming?1.9:state.running?5.1:2.85)
    motion.set(down('KeyD')-down('KeyA'),0,down('KeyS')-down('KeyW')).normalize().applyAxisAngle(up,camera.rotation.y)
    if(state.grabbed){
      motion.set(0,0,0)
      state.crouching=state.running=false
      const source=ctx.survivors.grabber()
      if(source){
        const focus=ctx.survivors.grabFocus?.()??source
        const dx=focus.x-pos.x,dz=focus.z-pos.z
        const turn=Math.atan2(-dx,-dz)-camera.rotation.y
        camera.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-14*dt))
        const y=focus===source?source.y+(state.lowGrab?.37:1.46):focus.y
        camera.rotation.x=track(camera.rotation.x,dt,state.lowGrab||state.pinned,y-pos.y,Math.hypot(dx,dz))
      }
      if(pressed.delete('Space'))ctx.survivors.shove()
    }else{
      const manual=input.dy!==0||input.fire||input.aim||pressed.has('Mouse0')
      camera.rotation.x=track(camera.rotation.x,dt,false,null,0,manual)
    }
    const x=pos.x,z=pos.z
    ctx.move(pos,motion.x*dt*speed,motion.z*dt*speed,.22)
    ctx.survivors?.blockPlayer(pos,.22)
    ctx.move(pos,0,0,.22)
    const travel=Math.hypot(pos.x-x,pos.z-z)
    state.speed=travel/Math.max(dt,.001)
    state.moving=state.speed>.08
    state.running&&=state.moving
    const ground=ctx.level.height(pos.x,pos.z)
    if(pressed.has('Space')&&state.grounded&&!state.crouching){
      vy=5.45
      state.grounded=false
      emit('jump')
    }
    if(state.grounded){
      feet=T.MathUtils.damp(feet,ground,24,dt)
      distance+=travel
      if(distance>=(state.running?1.22:.9)){
        emit('step',{position:pos.clone(),running:state.running,crouching:state.crouching,wet})
        distance%=state.running?1.22:.9
      }
    }else{
      vy-=15.8*dt
      feet+=vy*dt
      if(feet<=ground&&vy<0){
        feet=ground
        state.grounded=true
        vy=0
        emit('land')
      }
    }
    eye=cameraEye(eye,state,dt)
    const turn=(camera.rotation.y-lastYaw)/Math.max(.001,dt)
    lastYaw=camera.rotation.y
    const shift=rig.update(state,dt,turn,down('KeyD')-down('KeyA'))
    pos.y=feet+eye+shift.height
    addedPitch=shift.pitch
    camera.rotation.x+=addedPitch
    camera.rotation.z=state.roll
    const target=state.aiming?56:state.running&&!state.reducedMotion?85:82
    if(Math.abs(camera.fov-target)>.01){
      camera.fov=T.MathUtils.damp(camera.fov,target,14,dt)
      camera.updateProjectionMatrix()
    }
    camera.updateMatrixWorld()
  }
  function death(dt){
    const pos=camera.position
    fallen??={y:pos.y,roll:camera.rotation.z,pitch:camera.rotation.x}
    state.deathElapsed+=dt
    const pose=collapse(fallen,ctx.level.height(pos.x,pos.z),state.deathElapsed,state.reducedMotion)
    pos.y=pose.y
    camera.rotation.z=state.roll=pose.roll
    camera.rotation.x=pose.pitch
    camera.updateMatrixWorld()
  }
  return {lock,spawn,clear,update,death,event:name=>rig.event(name)}
}

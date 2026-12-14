import * as T from 'three'
import { inventoryMaterials, glove, sleeve, sidearm, blade, surveyDial, seededRandom } from './firstperson-models.js'
import { arenaModel } from './arena-models.js'

const { sin, cos, exp, PI } = Math
const { clamp, lerp, damp, smoothstep } = T.MathUtils
const scale = .01
const wristMatrix = new T.Matrix4(), up = new T.Vector3(0,1,0)

// Local coordinates of the long painted shell and its two colored details
// in firstperson-models.js. The details sit at slightly different heights.
const shellY = 6.89
const markerSlope = (9.14 - 8.98) / (3.56 + 14.3)
const markerOffset = (8.98 + 3.56*markerSlope - shellY) / Math.hypot(1, markerSlope)
const localZ = new T.Vector3(0,0,1), scratch = new T.Vector3()

// In perspective, an offset silhouette points through the center whenever
// its projected endpoints lie on the same radial line. Recompute from the
// animated pivot, including sway, instead of guessing a fixed yaw and pitch.
// At full zoom the two colored details overlap the center dot exactly.
function frameSidearm(rig,aim,roll,extra) {
  const p = rig.position
  const convergence = lerp(1/112,extra?0:-markerSlope/markerOffset,aim)
  const axis = scratch.set(p.x*convergence,p.y*convergence,1).normalize()
  rig.quaternion.setFromUnitVectors(localZ,axis)
  rig.rotateZ(roll)
  p.sub(scratch.set(0,shellY,0).applyQuaternion(rig.quaternion))
}

// Low-frequency sky, treetops and a narrow reflected strip light for close
// brushed surfaces. Three prefilters the panorama according to roughness.
function reflections(zone) {
  const canvas = document.createElement('canvas')
  canvas.width=256
  canvas.height=128
  const c = canvas.getContext('2d')
  const grad = c.createLinearGradient(0,0,0,128)
  grad.addColorStop(0,['#b9d7e2','#aeaebc','#74818a'][zone])
  grad.addColorStop(.42,['#dbe4d6','#f4c5a3','#bdc9ce'][zone])
  grad.addColorStop(.52,'#36382e')
  grad.addColorStop(1,'#171714')
  c.fillStyle=grad
  c.fillRect(0,0,256,128)
  const random=seededRandom(49)
  for (let x=0;x<256;x+=1+random()*7) {
    c.fillStyle=random()>.4?'#282b29':'#41423c'
    c.fillRect(x,25+random()*28,1+random()*4,42)
  }
  c.fillStyle='#ffffff'
  c.fillRect(36,17,78,6)
  c.fillRect(124,38,4,21)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace=T.SRGBColorSpace
  tex.mapping=T.EquirectangularReflectionMapping
  return tex
}

function burstSprite(cool=false) {
  const random = seededRandom(423)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const c = canvas.getContext('2d')
  c.translate(128,128)
  const radial = c.createRadialGradient(0,0,1,0,0,128)
  radial.addColorStop(0,cool?'#edffff':'#fff9d1')
  radial.addColorStop(.12,cool?'#8ffbff':'#ffcd6b')
  radial.addColorStop(.36,cool?'#25cdff2e':'#ff75252e')
  radial.addColorStop(1,cool?'#0065ed00':'#ed490000')
  c.fillStyle=radial
  c.fillRect(-128,-128,256,256)
  c.globalCompositeOperation='lighter'
  for (let i=0;i<17;i++) {
    c.rotate(.47+random()*.24)
    const length = 28+random()**2*88
    c.fillStyle=cool?(i%2?'#5ceeff4d':'#8bfbff61'):(i%2?'#ff92324d':'#ffc66b61')
    c.beginPath()
    c.moveTo(-12,0)
    c.bezierCurveTo(11,-length*.24,-9,-length*.48,random()*4,-length)
    c.quadraticCurveTo(random()*10,-length*.34,13,0)
    c.fill()
    if(length>43) c.fillRect(4,-length-6,1+random(),5)
  }
  c.resetTransform()
  c.filter='blur(7px)'
  c.drawImage(canvas,0,0)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
}

// A brief, soft remnant stays where the flash was as the camera turns.
function smokeSprite() {
  const random = seededRandom(16)
  const canvas = document.createElement('canvas')
  canvas.width=canvas.height=128
  const c=canvas.getContext('2d')
  for (let i=0;i<48;i++) {
    const a=random()*Math.PI*2,r=random()*37
    const x=64+sin(a)*r,y=64+cos(a)*r
    const puff=c.createRadialGradient(x,y,0,x,y,6+random()*22)
    puff.addColorStop(0,'#e1d9c362')
    puff.addColorStop(1,'#b7b7a300')
    c.fillStyle=puff
    c.fillRect(0,0,128,128)
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  return new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false}))
}

function lights(ctx,scene,rig) {
  const ambient = new T.HemisphereLight(0xbacbcc,0x70604d,1.22)
  const key = new T.DirectionalLight(0xe8efe6,1.52)
  const fill = new T.DirectionalLight(0xecc896,.6)
  const hot = new T.PointLight(0xff9c42,0,55*scale,1.7)
  const world = new T.PointLight(0xffae64,0,8,1.75)
  const glint = new T.DirectionalLight(0xcdd7e8,1.37)
  const sun = ctx.scene.children.find(l=>l.isDirectionalLight)
  const sky = ctx.scene.children.find(l=>l.isHemisphereLight)
  const practicals = []
  ctx.scene.traverse(o => { if(o.isPointLight) practicals.push(o) })
  key.position.set(-.57,1,.44)
  hot.position.set(0,9,-20)
  rig.add(hot)
  scene.add(ambient,key,fill,glint)
  ctx.scene.add(world)
  scene.environment = reflections(ctx.zone)

  const delta = new T.Vector3()
  const bounced = new T.Color()
  const fillTint = new T.Color(0xffe5be)
  return {
    update(dt,flash,flareZ,cool) {
      const camera = ctx.camera
      fill.position.set(-.84,.51,1).applyQuaternion(camera.quaternion)
      glint.position.set(.54,.64,-.92).applyQuaternion(camera.quaternion)
      if (sun) {
        key.color.copy(sun.color)
        key.position.copy(sun.position).normalize()
        key.position.y=Math.max(.2,key.position.y)
      }
      key.intensity=.41+.81*(sun?.intensity??1.6)
      if (sky) ambient.color.copy(sky.color)
      ambient.intensity=.61+.84*(sky?.intensity??1.2)
      scene.environmentIntensity=.18+.31*ambient.intensity
      // Match nearby practical lights and add a little reflected torch spill.
      let best=.0, nearest=null
      for (const light of practicals) {
        const d = light.getWorldPosition(delta).distanceTo(camera.position)
        if (light.distance && d>light.distance) continue
        const score = light.intensity/(1+d*d)
        if (score>best) {best=score; nearest=light}
      }
      const beam=ctx.state.flashlight ? .68 : 0
      bounced.copy(fillTint)
      if(nearest) bounced.lerp(nearest.color,clamp(best,0,.82))
      fill.color.lerp(bounced,1-exp(-8*dt))
      fill.intensity=damp(fill.intensity,.42+beam+Math.min(1.76,best),12,dt)
      glint.intensity=.68+.49*ambient.intensity+beam*.41
      hot.position.z=flareZ+1.7
      hot.color.setHex(cool?0x66e9ff:0xff9c42)
      world.color.setHex(cool?0x87ecff:0xffae64)
      hot.intensity=2300*scale**1.7*flash
      world.intensity=68*flash
      world.position.set(.19,-.11,-.33).applyQuaternion(camera.quaternion).add(camera.position)
    },
    dispose() {
      world.removeFromParent()
      scene.environment.dispose()
    }
  }
}

// Animate the hand independently of the shoulder, then orient each sleeve
// back toward an off-screen elbow so the cuffs stay on the wrist.
function followWrist(arm,hand,elbow,rig) {
  hand.updateMatrix()
  const p=arm.position.set(3,-.47,7.16).applyMatrix4(hand.matrix)
  if (rig) p.applyMatrix4(rig.matrix)
  arm.quaternion.setFromRotationMatrix(wristMatrix.lookAt(elbow,p,up))
  arm.scale.z=Math.max(1,p.distanceTo(elbow)/55)
}

export function createViewmodel(ctx) {
  const {state,renderer,camera} = ctx
  const scene = new T.Scene()
  // The overlay has its own projection and depth buffer. World transforms
  // still match the player so the town, forest and bunker light probes can
  // illuminate the gloves and equipment at their true positions.
  const eye = new T.PerspectiveCamera(58,1,.6*scale,170*scale)
  const hands = new T.Group()
  hands.scale.setScalar(scale)
  scene.add(eye)
  eye.add(hands)
  const m = inventoryMaterials()
  const rig = new T.Group()
  const {gun,power,warning} = sidearm(m)
  gun.name='First-person sidearm'
  const extras={scatter:arenaModel('scatter',m),carbine:arenaModel('carbine',m)}
  const {knife,smear} = blade(m)
  knife.name='First-person knife'
  const right = glove(m), support = glove(m,true), free = glove(m,true,true)
  const palmR=glove(m,false,true,true),palmL=palmR.clone()
  palmL.scale.x=-1
  palmR.name='Shove right'
  palmL.name='Shove left'
  const forearmR = sleeve(m,1), forearmL = sleeve(m,-1)
  const needle=surveyDial(m,forearmL)
  const elbowR = new T.Vector3(24,-29,4), elbowL = new T.Vector3(-25,-31,4)
  const flash = burstSprite(), arc=burstSprite(true), smoke=smokeSprite()
  const smokeOrigin = new T.Vector3()
  scene.add(smoke)
  rig.add(gun,knife,right,support,flash,arc,extras.scatter.model,extras.carbine.model)
  hands.add(rig,forearmR,forearmL,free,palmL,palmR)
  const bindLight = ctx.level?.lightActor ?? ctx.scene.userData.lightActor
  bindLight?.(hands)
  const lighting = lights(ctx,scene,rig)
  const random = seededRandom(81)
  let equip=state.weapon, holster=1, phase=0, sprint=0, moving=0, aim=0, duck=0
  let kick=1, shotSign=1, stumble=1, landing=1, reload=1, reloadTime=1.65
  let swing=1, swingTime=.62, reverse=false, lastSlash=-10, actualTime=0
  let blood=0, contact=false, smokeAge=1
  let guard=0, shove=1
  let yaw=camera.rotation.y, pitch=camera.rotation.x, lagX=0, lagY=0

  function event(name,data={}) {
    switch(name) {
      case 'hit':
        if(state.weapon==='knife') {
          blood=1
          contact=true
        }
        break
      case 'shot':
        equip=data.weapon||state.weapon
        holster=1
        kick=-1
        smokeAge=0
        shotSign=(random()-.5)*2
        flash.material.rotation=arc.material.rotation=random()*6.28
        break
      case 'empty':
        kick=.14
        break
      case 'reload':
        reload=-1
        reloadTime=data.duration||1.65
        break
      case 'reloadEnd':
      case 'reloadCancel':
        reload=1
        break
      case 'grab':
        contact=false
        reload=swing=kick=shove=1
        break
      case 'shove':
        shove=0
        break
      case 'weapon':
        holster=0
        kick=1
        reload=swing=1
        break
      case 'swing':
        equip='knife'
        holster=1
        swing=-1
        swingTime=data.duration||.62
        reverse=actualTime-lastSlash<1.33 && !reverse
        lastSlash=actualTime
        break
      case 'hurt': stumble=0; break
      case 'land': landing=0; break
      case 'start':
        equip=state.weapon
        guard=blood=0
        reload=swing=kick=shove=1
        contact=false
        holster=.5
        break
      case 'zone':
        holster=.5
        break
    }
  }

  function update(dt) {
    if (dt<=0) return
    actualTime+=dt
    shove+=dt
    guard=clamp(guard+dt*(state.grabbed||shove<.268?8.9:-5.42),0,1)
    const palms=guard>.45
    kick=kick<0 ? 0 : kick+dt
    landing+=dt
    stumble+=dt
    // Show the contact frame even when a long frame straddles it.
    if (contact) {
      swing=.19/swingTime
      contact=false
    } else swing=swing<0 ? 0 : Math.min(1,swing+dt/swingTime)
    reload=reload<0 ? 0 : Math.min(1,reload+dt/reloadTime)
    holster=Math.min(1,holster+dt/.28)
    if(holster>=.44) equip=state.weapon
    const melee=equip==='knife',wide=equip==='scatter',quick=equip==='carbine'
    const extra=extras[equip]
    const t=actualTime
    blood=Math.max(0,blood-dt*.053)
    smear.visible=blood>0
    smear.material.opacity=smoothstep(blood,0,.91)
    const exposure=state.grabbed?1:.12+.55*(state.waveProgress||0)+.25*(1-(state.health??100)/100)
    needle.rotation.y=damp(needle.rotation.y,2.08-4.08*exposure+.032*sin(t*37),7,dt)
    const tighten=state.aiming && !melee && !guard && reload===1 && !state.running
    aim=damp(aim,tighten?1:0,18,dt)
    const active = swing<1 || reload<1 || kick<.22
    sprint=damp(sprint,state.running && state.moving && !active?1:0,12,dt)
    duck=damp(duck,state.crouching?1:0,11,dt)
    moving=damp(moving,state.moving && state.grounded?1:0,10,dt)
    phase+=dt*(5.9+sprint*3.42-duck*1.71)*moving

    // Inertial lag from the actual view rotation also follows keyboard look.
    lagX=damp(clamp(lagX+(camera.rotation.y-yaw)*9,-1.6,1.6),0,10,dt)
    lagY=damp(clamp(lagY-(camera.rotation.x-pitch)*9,-1.35,1.35),0,11,dt)
    yaw=camera.rotation.y
    pitch=camera.rotation.x
    const bob=moving*(.53+.74*sprint-.16*duck)
    const sway=1-aim
    const dx=(sin(phase)*bob+sin(t*1.43)*.15+lagX)*sway
    const dy=(cos(phase*2)*bob*.61+sin(t*2.32)*.19+lagY)*sway
    const drop=Math.max(sin(holster*Math.PI)**2,smoothstep(guard,0,.45))
    // Clear the full silhouette before exchanging models, even in portrait.
    const lower=drop*(38+44*clamp(1.22-camera.aspect,0,.8))
    const hit=sin(stumble*17)*exp(-stumble*9)
    const dip=sin(landing*25)*exp(-landing*10)
    const air=state.grounded ? 0:1
    const impulse=kick*(wide?.64:quick?2.12:1)
    const recoil=impulse<.23 ? sin(impulse*22)*exp(-impulse*14)*2.27*(1-smoothstep(impulse,.11,.23))*(wide?1.25:quick?.41:1) : 0
    const flareZ=extra?.flareZ??-20.5
    const flare=1-smoothstep(kick,.021,quick?.054:.077)
    const flashStrength=melee||palms?0:flare*(wide?1.42:quick?.73:1)
    flash.visible=flashStrength>0&&!quick
    arc.visible=flashStrength>0&&quick
    if(flashStrength){
      const sprite=quick?arc:flash
      sprite.position.set(0,shellY,flareZ)
      sprite.material.opacity=Math.min(1,flashStrength)
      sprite.scale.setScalar((wide?35:quick?19:17)+kick*118)
    }
    lighting.update(dt,flashStrength,flareZ,quick)

    gun.visible=equip==='pistol'&&!palms
    extras.scatter.model.visible=wide&&!palms
    extras.carbine.model.visible=quick&&!palms
    knife.visible=free.visible=melee&&!palms
    support.visible=!melee&&!palms
    right.visible=!palms
    palmL.visible=palmR.visible=palms
    if (!melee) {
      warning.material.color.setHex(!state.ammo ? 0xef3e23 : state.ammo<=3 ? 0xed8d32 : 0x99cd9a)
      const u=reload
      const tilt=smoothstep(u,0,.235)-smoothstep(u,.79,1)
      const loose=smoothstep(u,.11,.36)-smoothstep(u,.48,.619)
      const tuck=sin(Math.PI*smoothstep(u,.13,.676))
      const reach=loose*sin(9.4*u-.75)
      const seat=Math.exp(-((u-.632)**2)*1250)
      const flick=sin((u-.76)*29)*sin(Math.PI*smoothstep(u,.76,.97))
      const offset=extra?extra.markerHeight-shellY:markerOffset
      rig.position.set(
        ((extra?15.7:12.76)-sprint*2.6-hit*2)*sway+dx,
        lerp(extra?-12.51:-9.26,-offset,aim)+dy-(sprint*2.5+dip*3.18+air*.88+hit*5)*sway,
        lerp(extra?-46.9:-49.9,extra?-45.8:-42.6,aim)+sprint*5.5+dip*1.19+air*.72+hit*2)
      rig.rotation.order='YXZ'
      frameSidearm(rig,aim,(-.071+hit*.21-.22*sprint)*sway+dx*.025,extra)
      // Play deliberate departures from the resting pose after alignment.
      rig.position.x+=recoil*shotSign*.66-tilt*(extra?6.24:3.94)-tuck*1.12
      rig.position.y+=tilt*(extra?6.44:9.25)-tuck*.76-lower+seat*.85+flick*.91
      rig.position.z+=recoil*(extra?5.12:3.1)+tilt*(extra?4.86:8.7)+tuck*.78
      rig.rotation.set(
        rig.rotation.x+recoil*(extra?.17:.24)-drop*.58+seat*.072-flick*(extra?.083:.19),
        rig.rotation.y+tilt*(extra?.41:.66)+recoil*.068*shotSign-tuck*.098,
        rig.rotation.z+tilt*(wide?.59:quick?-.53:.76)+flick*.12+.11*drop-tuck*.14,'YXZ')
      // Three animation beats share timing with the audio.
      const release=smoothstep(u,.05,.17)-smoothstep(u,.68,.83)
      if(extra){
        const sweep=smoothstep(u,.16,.39)-smoothstep(u,.44,.62)
        const swell=sin(PI*smoothstep(u,.54,.85))
        const pulse=kick<.46?sin(PI*smoothstep(kick,0,wide?.46:.112)):0
        const slots=state.capacity||0
        const charge=Math.min(slots,state.ammo+(state.reserve||0))
        extra.display(u<1?Math.round(lerp(state.ammo,charge,smoothstep(u,.61,.93))):state.ammo)
        extra.power.position.set(0,wide?1.1*sweep+.44*pulse:0,
          wide?sweep*3.11+3.26*pulse:-sweep*4.11-1.32*pulse)
        extra.power.rotation.z=(wide?.19:-.12)*swell
        // Trace the glowing tiles with the supporting hand. The broad
        // amber plates draw inward, the cyan ones sweep away and return.
        support.position.set(-2.92-4.24*release-1.56*sweep,
          -.88+5.85*release+1.94*swell+1.84*sweep,
          -19.51+(wide?8.72:-9.82)*sweep+(wide?2.7:-.37)*pulse)
        support.rotation.set(-.12+.43*sweep,-.16-.18*release,.09+.58*release,'ZXY')
      }else{
        power.position.set(-reach*3,-loose*26,loose*3.1)
        power.rotation.set(.12*loose,.48*reach,.06*loose)
        support.position.set(-1.55+release*.84,-1.13-release*7.9,-1.19+release*1.37).add(power.position)
        support.rotation.set(.04+release*.19,-.07+reach*.51,-.07+release*.11,'XYZ')
      }
    } else {
      // Alternating arcs meet the screen center at the gameplay impact beat.
      const u=swing
      const prep=smoothstep(u,0,.175)-smoothstep(u,.175,.43)
      const cut=smoothstep(u,.182,.457)-smoothstep(u,.492,.97)
      const settle=sin(Math.PI*smoothstep(u,.49,1))
      const sense=reverse?-1:1
      rig.position.set(18.72+dx+8*prep-20*cut-1.9*settle-3*sprint,
        -17.32+dy+6*prep*sense-3.3*cut*sense-3*settle-lower-2*sprint-3*dip-hit*5,
        -48.7+7.9*prep-10*cut+3*settle+4*sprint)
      rig.rotation.set(-.81+.27*prep+.24*cut-.2*settle-.1*sprint-.1*air,
        -.06+.22*prep-.1*cut+.12*settle-.021*dx+hit*.24,
        .74+prep*(reverse?.63:-.51)+cut*(reverse?-.62:.69)+.22*settle+.4*drop+.38*sprint,'ZXY')
      free.position.set(-14.66+dx*.45-cut*4,-20.45+dy-.95*prep-3.2*cut-lower-dip*2,-42.3+2.5*sprint)
      free.rotation.set(.12,-.36,-.38-cut*.08,'YXZ')
    }
    rig.updateMatrix()
    if (smokeAge===0) {
      smokeOrigin.set(0,shellY,flareZ).applyMatrix4(rig.matrix).multiplyScalar(scale)
        .applyQuaternion(camera.quaternion).add(camera.position)
    }
    smokeAge+=dt
    smoke.visible=smokeAge<.36 && smokeOrigin.distanceToSquared(camera.position)>.13
    if (smoke.visible) {
      const age=smokeAge/.36
      smoke.position.copy(smokeOrigin)
      smoke.position.y+=age*.135
      smoke.position.x+=age*.036*shotSign
      smoke.scale.setScalar(.134+age*.31)
      smoke.material.rotation=shotSign*.62+age*.3
      smoke.material.opacity=.28*sin(age**.53*Math.PI)
    }
    if(palms) {
      // Guard, extend, recoil, recover. Delay the left palm slightly to
      // break the symmetry while keeping the impact at the audio cue.
      const lift=smoothstep(guard,.45,1)
      for(const side of [-1,1]){
        const hand=side>0?palmR:palmL
        const age=shove-(side<0?.018:0)
        const push=smoothstep(age,.014,.145)-smoothstep(age,.19,.348)
        const pull=sin(PI*smoothstep(age,.01,.087))
        const shake=sin(t*17+side*1.57)*.57*(1-push)
        hand.position.set(side*(12.18-3.11*push+shake)+dx*.21,
          -8.93+6.7*push-37*(1-lift)+side*1.33+shake-1.81*pull,
          -36.37-24.62*push+2.2*pull-side*1.38)
        hand.rotation.set(1.23+.38*push+shake*.093,-side*(1.21+.29*push),side*(.04-.11*push),'YXZ')
        followWrist(side>0?forearmR:forearmL,hand,side>0?elbowR:elbowL)
      }
    }else{
      followWrist(forearmR,right,elbowR,rig)
      followWrist(forearmL,melee?free:support,elbowL,melee?null:rig)
    }
  }

  function render() {
    eye.position.copy(camera.position)
    eye.quaternion.copy(camera.quaternion)
    if (eye.aspect!==camera.aspect) {
      eye.aspect=camera.aspect
      eye.fov=58+clamp(1.22-eye.aspect,0,.8)*34
      eye.updateProjectionMatrix()
    }
    const autoClear=renderer.autoClear
    renderer.autoClear=false
    try {
      renderer.clearDepth()
      renderer.render(scene,eye)
    } finally {
      renderer.autoClear=autoClear
    }
  }

  function dispose() {
    lighting.dispose()
    const materials = new Set(), textures = new Set(), geometries = new Set()
    scene.traverse(node => {
      if (node.isMesh) geometries.add(node.geometry)
      if (node.material) materials.add(node.material)
    })
    for (const geometry of geometries) geometry.dispose()
    for (const material of materials) {
      if (material.map) textures.add(material.map)
      if (material.bumpMap) textures.add(material.bumpMap)
      material.dispose()
    }
    for (const tex of textures) tex.dispose()
  }
  return {update,render,event,dispose,ready:renderer.compileAsync(scene,eye)}
}

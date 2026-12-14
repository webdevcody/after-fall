import * as T from 'three'
import { inventoryMaterials, glove, cradleGlove, sleeve, sidearm, blade, surveyDial, seededRandom } from '../shared/models/firstperson-models.js'
import { exchange, reloadCues } from '../shared/reload-motion.js'
import { arenaModel, insertModel } from '../shared/models/arena-models.js'
import { bracePose, supportingPose, cradleWrist, sleeveDirection } from '../shared/hold-motion.js'
import { handMotion } from '../shared/hand-motion.js'
import { heavyModel } from '../shared/models/rescue-kit.js'
import { equipment, isMelee, swapDuration } from '../shared/campaign.js'
import { meleePose, swordTime } from '../shared/knife-motion.js'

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
function frameSidearm(rig,aim,roll,extra,low) {
  const p = rig.position
  const convergence = lerp(lerp(1/112,-1/118,low),extra?0:-markerSlope/markerOffset,aim)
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

function burstSprite(halo=false) {
  const random = seededRandom(423)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const c = canvas.getContext('2d')
  c.translate(128,128)
  const radial = c.createRadialGradient(0,0,1,0,0,128)
  radial.addColorStop(0,'#fffef7')
  radial.addColorStop(.12,halo?'#ffa65478':'#ffefb8')
  radial.addColorStop(.36,halo?'#ff742229':'#ff7d2e84')
  radial.addColorStop(1,'#ed490000')
  c.fillStyle=radial
  c.fillRect(-128,-128,256,256)
  c.globalCompositeOperation='lighter'
  for (let i=0;!halo&&i<17;i++) {
    c.rotate(.47+random()*.24)
    const length = 28+random()**2*88
    c.fillStyle=i%2?'#ff992ec3':'#ffde84ed'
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
  return new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthTest:!halo,depthWrite:false,blending:T.AdditiveBlending}))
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

// Keep vapor in the world while the camera and hands turn away. Recycle
// three inexpensive puffs, including when the rapid pickup is held down.
function wake(scene,random) {
  const seed=smokeSprite()
  const clouds=Array.from({length:3},(_,i)=>{
    const sprite=i===0?seed:new T.Sprite(seed.material.clone())
    scene.add(sprite)
    sprite.visible=false
    return {sprite,origin:new T.Vector3(),drift:new T.Vector3(),age:1}
  })
  const count=15
  const lines=new T.BufferGeometry()
  const coordinates=new T.BufferAttribute(new Float32Array(count*6),3)
  coordinates.setUsage(T.DynamicDrawUsage)
  lines.setAttribute('position',coordinates)
  const sparks=new T.LineSegments(lines,new T.LineBasicMaterial({
    color:0xffba63,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }))
  sparks.frustumCulled=false
  sparks.visible=false
  const velocity=Array.from({length:count},()=>new T.Vector3())
  const origin=new T.Vector3()
  scene.add(sparks)
  let head=0,age=1
  function burst(rig,camera,flareZ,strength) {
    origin.set(0,shellY,flareZ).applyMatrix4(rig.matrix).multiplyScalar(scale)
      .applyQuaternion(camera.quaternion).add(camera.position)
    const puff=clouds[head]
    head=(head+1)%clouds.length
    puff.origin.copy(origin)
    puff.drift.set((random()-.5)*.14,.11+random()*.09,-.11).applyQuaternion(camera.quaternion)
    puff.strength=strength
    puff.age=age=0
    for(const v of velocity){
      const a=random()*PI*2,speed=(1.13+random()*1.98)*strength
      v.set(cos(a)*speed,.57+sin(a)*speed,-.32-random()*3.6).applyQuaternion(camera.quaternion)
    }
  }
  function update(dt,camera,reduced) {
    for(const puff of clouds){
      const {sprite}=puff
      const t=puff.age/.405
      puff.age+=dt
      sprite.visible=t<1&&puff.origin.distanceToSquared(camera.position)>.105
      if(!sprite.visible)continue
      sprite.position.copy(puff.origin).addScaledVector(puff.drift,t)
      sprite.scale.setScalar((.13+.41*t)*puff.strength)
      sprite.material.rotation=puff.drift.x*9+t*.46
      sprite.material.opacity=(.28+.1*puff.strength)*sin(PI*t**.53)
      sprite.material.color.setRGB(1,.88+.12*t,.68+.32*t)
    }
    sparks.visible=age<.18&&!reduced
    if(sparks.visible){
      const t=Math.max(.019,age)
      for(let i=0;i<count;i++){
        const v=velocity[i]
        const h=t*(1-.12*(i%4))
        const l=h-.012*(1-t/.18)
        coordinates.setXYZ(i*2,origin.x+v.x*h,origin.y+v.y*h-3.5*h*h,origin.z+v.z*h)
        coordinates.setXYZ(i*2+1,origin.x+v.x*l,origin.y+v.y*l-3.5*l*l,origin.z+v.z*l)
      }
      coordinates.needsUpdate=true
      sparks.material.opacity=.84*(1-t/.18)**2
    }
    age+=dt
  }
  return {burst,update}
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
    update(dt,flash,flareZ) {
      const camera = ctx.camera
      fill.position.set(-.84,.51,1).applyQuaternion(camera.quaternion)
      glint.position.set(.54,.64,-.92).applyQuaternion(camera.quaternion)
      if (sun) {
        key.color.copy(sun.color)
        key.position.copy(sun.position).normalize()
        key.position.y=Math.max(.2,key.position.y)
      }
      key.intensity=.14+.75*(sun?.intensity??1.6)
      if (sky) ambient.color.copy(sky.color)
      ambient.intensity=.24+.63*(sky?.intensity??1.2)
      scene.environmentIntensity=.10+.21*ambient.intensity
      // Match nearby practical lights and add a little reflected torch spill.
      let best=.0, nearest=null
      for (const light of practicals) {
        const d = light.getWorldPosition(delta).distanceTo(camera.position)
        if (light.distance && d>light.distance) continue
        const score = light.intensity/(1+d*d)
        if (score>best) {best=score; nearest=light}
      }
      const beam=ctx.state.flashlight ? .56 : 0
      bounced.copy(fillTint)
      if(nearest) bounced.lerp(nearest.color,clamp(best,0,.82))
      fill.color.lerp(bounced,1-exp(-8*dt))
      fill.intensity=damp(fill.intensity,.17+beam+Math.min(1.61,best),12,dt)
      glint.intensity=.42+.43*ambient.intensity+beam*.41
      hot.position.set(-4,10,flareZ*.57)
      hot.intensity=3650*scale**1.7*flash
      world.intensity=156*flash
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
function followWrist(arm,hand,elbow,rig,reach=55,fit) {
  hand.updateMatrix()
  const p=arm.position
  if(hand.userData.wrist)p.fromArray(hand.userData.wrist)
  else p.set(3,-.47,7.16)
  p.applyMatrix4(hand.matrix)
  if (rig) p.applyMatrix4(rig.matrix)
  if(fit){
    const d=fit.delta.copy(elbow).sub(p).applyQuaternion(fit.undo.copy(rig.quaternion).invert())
    sleeveDirection(d.x,d.y,d.z,d)
    elbow=d.multiplyScalar(38).applyQuaternion(rig.quaternion).add(p)
  }
  arm.quaternion.setFromRotationMatrix(wristMatrix.lookAt(elbow,p,up))
  arm.scale.z=Math.max(1,p.distanceTo(elbow)/reach)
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
  const gun=sidearm(m),deagle=sidearm(m,true)
  deagle.name='First-person deagle'
  gun.name='First-person sidearm'
  const extras={scatter:arenaModel('scatter',m),carbine:arenaModel('carbine',m),ak:arenaModel('ak',m)}
  const {knife,smear} = blade(m)
  knife.name='First-person knife'
  const handTools={knife:{model:knife,smear},sword:heavyModel('sword',m),sledge:heavyModel('sledge',m)}
  const right = glove(m), support = glove(m,true), free = glove(m,true,true)
  const cradle=cradleGlove(m),resting={}
  const fitted=glove(m,false,false,false,true)
  fitted.name='Fitted hand'
  fitted.rotation.set(-.155,0,-.058)
  // The fitted hand rotates about the same cuff pivot as the relaxed one.
  fitted.position.set(-3,.47,-7.16).applyQuaternion(fitted.quaternion)
  fitted.position.x+=3
  fitted.position.y-=.47
  fitted.position.z+=7.16
  cradle.userData.wrist=cradleWrist
  const palmR=glove(m,false,true,true),palmL=palmR.clone()
  palmL.scale.x=-1
  palmR.name='Shove right'
  palmL.name='Shove left'
  const forearmR = sleeve(m,1), forearmL = sleeve(m,-1)
  forearmR.name='Right sleeve'
  forearmL.name='Left sleeve'
  right.name='Grip hand'
  support.name='Support glove'
  free.name='Counterbalance hand'
  const actionPose={right:[],left:[]}
  const leadElbow=new T.Vector3(),trailElbow=new T.Vector3()
  const fittedArm={delta:new T.Vector3(),undo:new T.Quaternion()}
  state.swingSway=state.swingDrive=state.swingImpact=0
  const needle=surveyDial(m,forearmL)
  const elbowR = new T.Vector3(24,-29,4), elbowL = new T.Vector3(-25,-31,4)
  const flash=burstSprite(),halo=burstSprite(true)
  const smoke=wake(scene,seededRandom(718))
  const motion=handMotion(ctx)
  const inserts={},selected={},swap={},tilt=new T.Quaternion(),angles=new T.Euler()
  let changing=null
  for(const id of Object.keys(reloadCues)){
    const pair=inserts[id]=[insertModel(id),insertModel(id,true)]
    selected[id]=0
    rig.add(...pair)
  }
  function showInsert(node,point,visible){
    node.visible=visible&&point.visible
    if(!node.visible)return
    node.position.set(point.x,point.y,point.z)
    node.rotation.set(point.pitch,point.yaw,point.roll,'ZXY')
  }
  const items={pistol:gun,deagle}
  for(const [id,item] of Object.entries({...handTools,...extras}))items[id]=item.model
  rig.add(right,support,cradle,fitted,flash,halo,...Object.values(items))
  hands.add(rig,forearmR,forearmL,free,palmL,palmR)
  const bindLight = ctx.level?.lightActor ?? ctx.scene.userData.lightActor
  bindLight?.(hands)
  const lighting = lights(ctx,scene,rig)
  const random = seededRandom(81)
  let equip=state.weapon, holster=1, phase=0, sprint=0, moving=0, aim=0, duck=0
  let kick=1, shotSign=1, stumble=1, landing=1, reload=1, reloadTime=1.65
  let swing=1, swingTime=.62, combo=0, lastSlash=-10, actualTime=0, landed=false
  const swordClock={}
  let swordAge=0,swordStart=0
  let contact=false
  let guard=0, shove=1, pinned=false, pinAge=0
  let pickup=1

  function event(name,data={}) {
    motion.event(name,data)
    switch(name) {
      case 'hit':
        if(isMelee(state.weapon)&&swing<1&&!landed) {
          handTools[state.weapon].blood=1
          contact=landed=true
        }
        break
      case 'shot': {
        equip=data.weapon||state.weapon
        holster=1
        kick=-1
        shotSign=(random()-.5)*2
        flash.material.rotation=random()*6.28
        break
      }
      case 'pickup': pickup=0;break
      case 'empty':
        kick=.14
        break
      case 'reload':
        changing=data.weapon||state.weapon
        reload=-1
        reloadTime=data.duration||1.65
        break
      case 'reloadEnd':
        if(changing&&changing===state.weapon)selected[changing]^=1
        changing=null
        reload=1
        break
      case 'reloadCancel':
        changing=null
        reload=1
        break
      case 'grab':
        changing=null
        pinned=!!state.pinned
        pinAge=0
        contact=false
        if(equip!=='sword')landed=false
        lastSlash=-10
        reload=kick=shove=1
        if(equip!=='sword')swing=1
        break
      case 'shove':
        shove=0
        break
      case 'weapon':
        changing=null
        lastSlash=-10
        contact=false
        if(equip!=='sword')landed=false
        holster=0
        kick=1
        reload=1
        if(equip!=='sword')swing=1
        break
      case 'swing':
        equip=data.weapon||state.weapon
        holster=1
        swing=-1
        swordAge=0
        swordStart=actualTime
        swingTime=data.duration||equipment[equip].cadence
        combo=actualTime-lastSlash<swingTime+.57?(combo+1)%3:0
        landed=contact=false
        lastSlash=actualTime
        break
      case 'hurt': stumble=0; break
      case 'land': landing=0; break
      case 'start':
        changing=null
        for(const id in selected)selected[id]=0
        equip=state.weapon
        guard=0
        for(const item of Object.values(handTools))item.blood=0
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
    pickup+=dt
    const inertia=motion.update(dt)
    shove+=dt
    guard=clamp(guard+dt*(state.grabbed||shove<.268?8.9:-5.42),0,1)
    const palms=guard>.45
    if(state.pinned&&!pinned){pinned=true;pinAge=0}
    if(!state.pinned&&guard===0)pinned=false
    pinAge+=dt
    kick=kick<0 ? 0 : kick+dt
    landing+=dt
    stumble+=dt
    // Show the contact frame even when a long frame straddles it.
    if(equip==='sword'&&swing<1){
      if(swing>=0)swordAge+=dt
      swing=swordTime(swordClock,swordStart,swordAge,dt,landed)/swingTime
      contact=false
    }else if (contact) {
      swing=equipment[equip].contact/swingTime
      contact=false
    } else swing=swing<0 ? 0 : Math.min(1,swing+dt/swingTime)
    reload=reload<0 ? 0 : Math.min(1,reload+dt/reloadTime)
    holster=Math.min(1,holster+dt/swapDuration)
    if(holster>=.44){
      if(equip==='sword'&&state.weapon!==equip)swing=1
      equip=state.weapon
    }
    const melee=isMelee(equip),wide=equip==='scatter',quick=equip==='carbine',wood=equip==='ak'
    const broad=equip==='deagle'
    const heavy=equip==='sledge',long=equip==='sword'
    const extra=extras[equip]
    const t=actualTime
    elbowL.x=extra?-34:-25
    for(const id in handTools){
      const item=handTools[id]
      item.blood=Math.max(0,(item.blood||0)-dt*.053)
      item.smear.visible=item.blood>0
      item.smear.material.opacity=smoothstep(item.blood,0,.91)
    }
    const exposure=state.grabbed?1:.12+.55*(state.waveProgress||0)+.25*(1-(state.health??100)/100)
    needle.rotation.y=damp(needle.rotation.y,2.08-4.08*exposure+.032*sin(t*37),7,dt)
    const tighten=state.aiming && !melee && !guard && reload===1 && !state.running
    aim=damp(aim,tighten?1:0,tighten?22:16,dt)
    const active = swing<1 || reload<1 || kick<.22
    sprint=damp(sprint,state.running && state.moving && !active?1:0,12,dt)
    duck=damp(duck,state.crouching?1:0,11,dt)
    moving=damp(moving,state.moving && state.grounded?1:0,10,dt)
    phase+=dt*(5.9+sprint*3.42-duck*1.71)*moving

    // Body-mounted framing: the equipment drifts down while exploring,
    // then tracks a visible threat. Keep the steady part of zoom still.
    const sway=1-aim
    const bob=moving*(.47+1.03*sprint-.13*duck)*inertia.activity
    const dx=(sin(phase)*bob+inertia.x)*sway
    const dy=(cos(phase*2)*bob*.64+inertia.y)*sway
    const low=inertia.low*sway
    state.fpvRaised=1-low
    const collect=sin(PI*smoothstep(pickup,0,.43))*inertia.activity*sway
    const portrait=clamp(1.22-camera.aspect,0,.8)
    const carry=low*(1+portrait*.73)
    const drop=Math.max(sin(holster*Math.PI)**2,smoothstep(guard,0,.45))
    // Clear the full silhouette before exchanging models, even in portrait.
    const lower=drop*((long?94:heavy?81:59)+54*portrait)
    const hit=sin(stumble*17)*exp(-stumble*9)
    const dip=sin(landing*25)*exp(-landing*10)
    const air=state.grounded ? 0:1
    const impulse=kick*(wide?.64:broad?.78:wood?1.66:quick?2.12:1)
    const recoil=impulse<.23 ? sin(impulse*22)*exp(-impulse*14)*2.27*(1-smoothstep(impulse,.11,.23))*(wide?1.25:broad?1.32:wood?.63:quick?.41:1) : 0
    const flareZ=extra?.flareZ??(broad?-24.6:-20.5)
    const flare=1-smoothstep(kick,.016,quick?.054:.079)
    const flashStrength=melee||palms?0:flare*(wide?1.38:broad?1.23:quick?.74:1)*(state.reducedMotion?.43:1)
    flash.visible=halo.visible=flashStrength>0
    if(flashStrength){
      flash.position.set(0,shellY,flareZ)
      halo.position.copy(flash.position)
      flash.material.opacity=Math.min(1,flashStrength*1.21)
      halo.material.opacity=.44*flashStrength
      const size=(wide?44:broad?34:wood?32:quick?27:22)+kick*152
      flash.scale.setScalar(size)
      halo.scale.setScalar(size*2.84)
    }
    lighting.update(dt,flashStrength,flareZ)
    m.glow.color.setScalar(.55+.23*aim+.13*flashStrength)

    for(const id in items)items[id].visible=id===equip&&!palms
    for(const id in inserts)if(id!==equip)inserts[id][0].visible=inserts[id][1].visible=false
    free.visible=melee&&!heavy&&!palms
    support.visible=(!melee||heavy)&&!extra&&!palms
    cradle.visible=!!extra&&!palms
    fitted.visible=cradle.visible
    right.visible=!extra&&!palms
    palmL.visible=palmR.visible=palms
    if (!melee) {
      state.swingSway=state.swingDrive=state.swingImpact=0
      right.rotation.y=0
      const exchanging=changing===equip
      const pose=exchange(equip,exchanging?reload:0,swap)
      const body=pose.body
      const pair=inserts[equip],index=selected[equip]
      showInsert(pair[index],pose.old,!palms)
      showInsert(pair[1-index],pose.fresh,!palms)
      const offset=extra?extra.markerHeight-shellY:markerOffset
      const baseX=(extra?14.34:9.38)-inertia.alert*2.7
      const baseY=extra?-11.57:-9.48
      rig.position.set(
        (baseX+low*8.63+sprint*1.62-hit*2)*sway+dx,
        lerp(baseY,-offset,aim)+dy-(sprint*4.27+dip*2.32+air*.88+hit*5)*sway
          -carry*(extra?29.87:29.18)-collect*4.62,
        lerp(extra?-47.4:-50.13,extra?-45.8:-42.6,aim)+(sprint*2.8+dip*1.19+air*.72+hit*2+inertia.z)*sway
          +low*5.2+collect*.81)
      rig.rotation.order='YXZ'
      const restRoll=extra?0:-.074
      frameSidearm(rig,aim,(restRoll+hit*.21-.18*sprint-.34*low+inertia.roll)*sway+dx*.009,extra,low)
      rig.position.x+=recoil*shotSign*.66
      rig.position.y-=lower
      rig.position.z+=recoil*(extra?5.12:3.1)
      rig.rotation.set(rig.rotation.x+recoil*(extra?.17:.24)-drop*.58,
        rig.rotation.y+recoil*.068*shotSign,rig.rotation.z+.11*drop,'YXZ')
      // Rotate about the same visible pivot as the baked native pose.
      // The insert, palm and glove share the full moving transform.
      if(exchanging){
        rig.position.add(scratch.set(0,shellY,0).applyQuaternion(rig.quaternion))
        rig.quaternion.premultiply(tilt.setFromEuler(angles.set(body.pitch,body.yaw,body.roll,'YXZ')))
        rig.position.sub(scratch.set(0,shellY,0).applyQuaternion(rig.quaternion))
        rig.position.add(scratch.set(body.x,body.y,body.z))
      }
      const grip=supportingPose(equip,pose.hand,resting)
      const hand=extra?cradle:support
      hand.position.set(grip.x,grip.y,grip.z)
      hand.rotation.set(grip.pitch,grip.yaw,grip.roll,extra?'ZXY':'XYZ')
    } else {
      const pose=meleePose(equip,swing*equipment[equip].cadence,combo,landed,actionPose)
      const {right:r,left:l,drive,impact}=pose
      const settle=1-pose.travel
      state.swingSway=pose.sway
      state.swingDrive=drive
      state.swingImpact=impact
      if(long&&(guard||equip!==state.weapon))state.swingSway=state.swingDrive=state.swingImpact=0
      // Shoulder leads. During the center pass the view can move freely,
      // but gait and inertia no longer drag the held object off the cue.
      rig.position.set(
        r[0]+(dx-3*sprint+3*low)*settle,
        r[1]-lower-((long?73:heavy?65:42)*carry+collect*4.62)+(dy-2*sprint-3*dip-hit*5)*settle,
        r[2]+(4*sprint+inertia.z)*settle)
      rig.rotation.set(
        r[3]-(.1*sprint+.1*air+(long||heavy?.39*low:0))*settle,
        r[4]+(-.021*dx+hit*.24)*settle,
        r[5]+.4*drop+(.38*sprint+inertia.roll-.43*low)*settle,'ZXY')
      right.rotation.y=long?0:.11*pose.sway-.035*impact
      if(heavy){
        support.position.set(0,pose.grip,0)
        support.rotation.set(.014,pose.gripTurn,.07,'ZXY')
      }
      free.position.set(l[0]+dx*.49,l[1]+dy*.61-lower-dip*2-24*carry,l[2]+2.5*sprint+inertia.z*.71)
      free.rotation.set(l[3],l[4],l[5]-inertia.roll*.36,'YXZ')
      if(long)leadElbow.set(pose.elbowX,pose.elbowY,pose.elbowZ)
      else leadElbow.set(27+6.7*pose.sway,-29+5.5*drive-3*impact,3-6*drive)
      trailElbow.set(-26+3*pose.sway,-30-3*drive,5)
    }
    rig.updateMatrix()
    if(kick===0&&flashStrength)smoke.burst(rig,camera,flareZ,wide?1.28:quick?.86:1)
    smoke.update(dt,camera,state.reducedMotion)
    if(palms) {
      // Guard, extend, recoil, recover. Delay the left palm slightly to
      // break the symmetry while keeping the impact at the audio cue.
      const lift=smoothstep(guard,.45,1)
      for(const side of [-1,1]){
        const hand=side>0?palmR:palmL
        const age=shove-(side<0?.018:0)
        const push=smoothstep(age,.014,.145)-smoothstep(age,.19,.348)
        const pull=sin(PI*smoothstep(age,.01,.087))
        const shake=sin(t*17+side*1.57)*.57*(1-push)*inertia.activity
        const pin=pinned?bracePose(pinAge,push,state.reducedMotion):0
        hand.position.set(side*(13.88-4.56*push+shake+1.91*pin)+dx*.21,
          -10.18+7.7*push-47*(1-lift)+side*1.33+shake-1.81*pull-pin*(2.69-side*1.8),
          -36.37-24.62*push+2.2*pull-side*1.38+pin*2.44)
        hand.rotation.set(1.23+.38*push+shake*.093,-side*(1.21+.29*push),side*(.04-.11*push)+pin*.18,'YXZ')
        followWrist(side>0?forearmR:forearmL,hand,side>0?elbowR:elbowL)
      }
    }else if(melee){
      followWrist(forearmR,right,leadElbow,rig,41)
      if(heavy)followWrist(forearmL,support,trailElbow,rig,41)
      else followWrist(forearmL,free,trailElbow,null,41)
    }else{
      followWrist(forearmR,extra?fitted:right,elbowR,rig,55,extra&&fittedArm)
      followWrist(forearmL,extra?cradle:support,elbowL,rig)
    }
  }

  function render() {
    eye.position.copy(camera.position)
    eye.quaternion.copy(camera.quaternion)
    const fov=lerp(66.5,58,aim)+clamp(1.22-camera.aspect,0,.8)*34
    if (eye.aspect!==camera.aspect||Math.abs(eye.fov-fov)>.001) {
      eye.aspect=camera.aspect
      eye.fov=fov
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
      if (node.isMesh||node.isLine) geometries.add(node.geometry)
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

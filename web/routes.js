import * as T from 'three'
import {createPickupModel} from '../shared/models/arena-models.js'
import {equipment,pickupCooldown} from '../shared/campaign.js'

const pickupColor={health:0xff5f53,ammo:0xd2dfaf,scatter:0xffac34,carbine:0x52def1}
const labels={health:'Medical kit',ammo:'Ammo',scatter:'Scattergun',carbine:'Carbine'}

export function createPickups(scene,level){
  const materials={
    health:new T.MeshStandardMaterial({color:0x782827,roughness:.53}),
    ammo:new T.MeshStandardMaterial({color:0x445337,roughness:.48}),
    dark:new T.MeshStandardMaterial({color:0x232224}),
    white:new T.MeshStandardMaterial({color:0xe3dfc1,emissive:0x494332}),
    yellow:new T.MeshStandardMaterial({color:0xd29b4d,emissive:0x866323})
  }
  const cube=new T.BoxGeometry()
  const halo=new T.RingGeometry(.37,.389,48).rotateX(-Math.PI/2)
  return level.pickups.map(item=>{
    const o=new T.Group(),model=new T.Group()
    o.position.set(item.x,item.y??level.height(item.x,item.z),item.z)
    scene.add(o)
    o.add(model)
    const special=!!equipment[item.type],health=item.type==='health'
    const glow=new T.MeshBasicMaterial({color:pickupColor[item.type]})
    glow.color.multiplyScalar(1.9)
    const ring=new T.Mesh(halo,glow)
    ring.position.y=.024
    if(special)ring.scale.setScalar(1.55)
    o.add(ring)
    function block(material,x,y,z,w,h,d){
      const part=new T.Mesh(cube,materials[material])
      part.position.set(x,y,z)
      part.scale.set(w,h,d)
      part.receiveShadow=true
      model.add(part)
    }
    if(special){
      const display=createPickupModel(item.type)
      display.scale.setScalar(1.7)
      model.add(display)
    }else{
      block(item.type,0,0,0,.48,.26,.31)
      block('dark',0,.12,0,.49,.027,.32)
      block(item.type,0,.154,0,.49,.054,.32)
      block('dark',0,.205,0,.16,.045,.035)
      if(health){
        for(const z of [-.16,.16]){
          block('white',0,0,z,.138,.047,.013)
          block('white',0,0,z,.047,.138,.013)
        }
        block('white',0,.183,.054,.14,.008,.043)
        block('white',0,.183,.054,.043,.008,.14)
      }else for(const x of [-.125,-.062,0,.062,.125]){
        block('yellow',x,0,.16,.03,.123,.015)
        block('yellow',x,.184,.06,.03,.008,.094)
      }
    }
    return {...item,special,mesh:o,model,ring,readyAt:0}
  })
}

export function supplies(ctx,actions,items){
  const {state:s,input,camera,emit}=ctx
  s.prompt=s.grabbed?'SPACE · Shove':''
  let nearest=null,distance=2
  for(const p of items){
    p.mesh.visible=s.time>=p.readyAt
    if(!p.mesh.visible)continue
    const phase=s.time*2.35+p.z
    p.model.position.y=p.special?.73+.068*Math.sin(phase):.195+.028*Math.sin(phase)
    p.model.rotation.y=p.special?s.time*.83+p.x:-.22
    if(s.grabbed)continue
    const d=Math.hypot(camera.position.x-p.x,camera.position.z-p.z)
    if(d>=distance||!ctx.visible(camera.position,p.mesh.position))continue
    if(p.type==='health'&&s.health===100)continue
    nearest=p
    distance=d
  }
  if(nearest){
    const type=nearest.type
    const refill=!!s.inventory[type]
    const label=labels[type]+(refill?' ammo':'')
    s.prompt='E · '+label
    if(input.pressed.has('KeyE')){
      const amount=actions.collect(nearest)
      if(amount>0){
        nearest.mesh.visible=false
        nearest.readyAt=s.time+pickupCooldown(type)
        emit('pickup',{type,amount})
        s.prompt=''
        if(type==='health')return 'Medical kit used'
        return label+(nearest.special&&!refill?' acquired':' +'+amount)
      }
      return 'Supplies full'
    }
  }
  if(!s.prompt&&s.weapon!=='knife'&&!s.ammo&&!s.reloading)
    s.prompt=s.reserve?'R · Reload':'Q · Switch weapon'
}

import * as T from 'three'

// A single bounded batch for flying scraps, settled pieces and chips.
// There are no independent shadow maps or transient scene nodes per hit.
export const fragmentLimit=128
export function fragments(parent,level,eye,land) {
  // A smooth shell folds into a rag or strip, or lobes into a soft clump.
  // The per-instance bend keeps changing until the piece touches down.
  const geometry=new T.SphereGeometry(1,9,6)
  const shape=new T.InstancedBufferAttribute(new Float32Array(fragmentLimit*2),2)
  geometry.setAttribute('debrisShape',shape.setUsage(T.DynamicDrawUsage))
  const material=new T.MeshStandardMaterial({roughness:1,emissive:0x100102})
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec2 debrisShape;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      vec3 transformed=position;
      float phase=debrisShape.y;
      float wave=sin(position.y*4.2+phase);
      if(debrisShape.x>1.5){
        // Flatten and ripple a torn edge without separate transparent planes.
        transformed.x *= .65+.32*wave+.23*sin(13.*position.y+phase);
        transformed.z = .10*position.z+.31*wave;
        transformed.x += (.42+.42*cos(phase))*position.y*position.y;
        transformed.y += .12*sin(position.x*7.+phase);
      }else if(debrisShape.x>.5){
        transformed *= .84+.18*wave+.14*cos(position.x*6.-phase)*sin(position.z*4.);
        transformed.x += .22*position.y;
        transformed.y += .19*sin(4.*position.x+phase);
      }
    `)
  }
  const batch=new T.InstancedMesh(geometry,material,fragmentLimit)
  batch.name='Infected fragments'
  batch.frustumCulled=false
  batch.count=0
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
  parent.add(batch)
  const slots=Array.from({length:fragmentLimit},()=>({
    life:0,p:new T.Vector3(),v:new T.Vector3(),color:new T.Color()
  }))
  const item=new T.Object3D()
  let index=0,awake=false
  const random=Math.random
  const cloth=[0x171416,0x483329,0x3f2822,0x442014,0x694337]
  const dark=[0x370409,0x53070b,0x64140e,0x2f0707,0x411011]
  function burst(at,path,impact,across) {
    awake=true
    const {power,side,pieces,mask}=impact
    const head=impact.zone==='head',wide=impact.zone==='waist'||impact.zone==='chest'
    for(let i=0;i<pieces;i++){
      const f=slots[index++%fragmentLimit]
      const theta=random()*Math.PI*2, radius=(.7+random()*2.9)*power
      f.p.copy(at)
      f.v.set(radius*Math.cos(theta),(.36+random()*2.28)*power,radius*Math.sin(theta))
      f.v.addScaledVector(path,(random()*3.1-1.15)*power)
      if(side)f.v.addScaledVector(across,-side*(.34+random())*power)
      if(head) {
        f.v.x*=.63;f.v.z*=.63
        f.v.y+=power*random()*2.3
      }else if(wide) {
        f.v.addScaledVector(across||path,Math.cos(theta)*power*(side?.78:1.21))
        f.v.y*=impact.zone==='waist'?.6:.8
      }
      // Keep a few readable silhouettes amidst a fine spray.
      const fleck=i%5===1, ribbon=i%7===3
      f.type=fleck||ribbon ? 2 : i%2===0||i<4 ? 1 : 0
      f.size=(.009+random()**2*.021+(mask&&i<4?.026:0))*Math.min(1.2,power)
      if(head)f.size*=.78
      if(!f.type)f.size*=.45
      f.width=fleck?1.21:ribbon?.47:f.type?.62+random()*.44:.46
      f.height=ribbon?2.57:fleck?1.15:1.18+random()*.81
      f.spin=(random()-.5)*(f.type===2?26:34)
      f.angle=theta
      f.rest=false
      f.bounced=false
      f.life=.95+random()*1.7
      const colors=f.type===2?cloth:dark
      f.color.setHex(f.type?colors[Math.floor(random()*colors.length)]:0x850c13)
    }
  }
  function update(dt){
    if(!awake)return
    let n=0
    awake=false
    for(const f of slots){
      if(f.life<=0)continue
      f.life-=dt
      if(f.life<=0)continue
      awake=true
      const {v,p,size}=f
      if(!f.rest){
        const x=p.x,z=p.z
        v.y-=10.8*dt
        p.addScaledVector(v,dt)
        f.angle+=f.spin*dt
        for(const wall of level.walls||[]){
          if(p.x<wall[0]||p.x>wall[2]||p.z<wall[1]||p.z>wall[3]||p.y>wall[4])continue
          p.x=x;p.z=z
          v.x*=-.19;v.z*=-.19
          break
        }
        const ground=level.height(p.x,p.z)+size*.42
        if(p.y<=ground){
          p.y=ground
          if(!f.bounced&&size>.033){
            f.bounced=true
            v.multiplyScalar(.29)
            v.y=Math.abs(v.y)*.63
            f.spin*=.46
            land(p,v,size)
          }else f.rest=true
        }
      }
      const k=size*T.MathUtils.smoothstep(f.life,0,.35)*T.MathUtils.smoothstep(p.distanceTo(eye),.22,.77)
      if(!k)continue
      item.position.copy(p)
      item.scale.set(k*f.width,k*(f.rest?.39:f.height),k*.69)
      shape.setXY(n,f.type,f.angle)
      item.rotation.set(f.rest?0:f.angle,f.angle*1.4,f.rest?0:f.angle*.72)
      item.updateMatrix()
      batch.setMatrixAt(n,item.matrix)
      batch.setColorAt(n++,f.color)
    }
    batch.count=n
    if(n){shape.needsUpdate=true;batch.instanceMatrix.needsUpdate=true;batch.instanceColor.needsUpdate=true}
  }
  return {burst,update}
}

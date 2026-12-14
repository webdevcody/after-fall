// Run under Vite. Bake the same poses and geometry as the browser overlay
// into camera attachments for clients which cannot run the procedural rig.
import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {mergeGeometries, mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {createViewmodel} from '../../web/viewmodel.js'
import {createPickupModel} from '../../shared/models/arena-models.js'
import {playerState,equipment} from '../../shared/campaign.js'

// The procedural source tiles have linear samples. GLB color textures are
// sRGB. Pack roughness into G with white B so the metal factor is preserved.
function tile(texture,albedo){
  const {width,height,data}=texture.image
  const pixels=new Uint8Array(data.length)
  const srgb=value=>Math.round(255*T.ColorManagement.fromWorkingColorSpace(
    new T.Color(value/255,value/255,value/255),T.SRGBColorSpace).r)
  const table=Uint8Array.from({length:256},(_,i)=>srgb(i))
  for(let i=0;i<data.length;i+=4){
    pixels[i]=albedo?table[data[i]]:255
    pixels[i+1]=albedo?table[data[i+1]]:data[i+1]
    pixels[i+2]=albedo?table[data[i+2]]:255
    pixels[i+3]=255
  }
  const map=new T.DataTexture(pixels,width,height)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.colorSpace=albedo?T.SRGBColorSpace:T.NoColorSpace
  return map
}

// Convert the same height samples as the procedural renderer into tangent
// space normals. Portable models do not depend on a runtime bump shader.
function surfaceNormal(height,scale){
  const {width,height:h,data}=height.image
  const pixels=new Uint8Array(data.length)
  function read(x,y){return data[4*(((y+h)%h)*width+(x+width)%width)]/255}
  for(let y=0;y<h;y++)for(let x=0;x<width;x++){
    const dx=(read(x-1,y)-read(x+1,y))*scale*32
    const dy=(read(x,y-1)-read(x,y+1))*scale*32
    const k=127/Math.hypot(dx,dy,1),i=4*(y*width+x)
    pixels[i]=128+k*dx
    pixels[i+1]=128+k*dy
    pixels[i+2]=128+k
    pixels[i+3]=255
  }
  const texture=new T.DataTexture(pixels,width,h)
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  return texture
}

// A baked display should never show a false ammunition count. Replace the
// live digits with the same color-coded status pattern on native models.
function staticIndicator(map){
  const canvas=document.createElement('canvas')
  canvas.width=map.image.width
  canvas.height=map.image.height
  const c=canvas.getContext('2d')
  c.drawImage(map.image,0,0)
  const wide=canvas.height===256
  const cy=canvas.height/2
  c.fillStyle=wide?'#281e17':'#0a1b1c'
  c.fillRect(60,cy-58,136,wide?116:96)
  c.fillStyle=wide?'#ffba6a':'#85e8df'
  for(let i=-2;i<=2;i++){
    const h=76-21*Math.abs(i)
    c.fillRect(122+i*25,cy-h/2-(wide?0:8),12,h)
  }
  const out=new T.CanvasTexture(canvas)
  out.colorSpace=T.SRGBColorSpace
  return out
}

function bake(source){
  source.updateMatrixWorld(true)
  const buckets=new Map(),textures=new Map()
  const group=new T.Group()
  source.traverseVisible(o=>{
    if(!o.isMesh)return
    const g=o.geometry.clone().applyMatrix4(o.matrixWorld)
    if(!g.index)g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i))
    // Mirrored glove geometry needs its winding reversed once its negative
    // scale is no longer carried by a scene node.
    if(o.matrixWorld.determinant()<0){
      const indices=g.index.array
      for(let i=0;i<indices.length;i+=3){
        const first=indices[i]
        indices[i]=indices[i+1]
        indices[i+1]=first
      }
    }
    const colors=g.attributes.color
    if(colors){
      const packed=new Uint8Array(colors.count*4)
      for(let j=0;j<colors.count;j++){
        for(let k=0;k<3;k++)packed[j*4+k]=Math.round(255*Math.min(1,colors.array[j*3+k]))
        packed[j*4+3]=255
      }
      g.setAttribute('color',new T.BufferAttribute(packed,4,true))
    }
    if(!buckets.has(o.material)){
      const material=o.material.clone()
      for(const field of ['map','roughnessMap']){
        const tex=material[field]
        if(!tex?.isDataTexture)continue
        if(!textures.has(tex))textures.set(tex,tile(tex,field==='map'))
        material[field]=textures.get(tex)
      }
      if(material.bumpMap){
        material.normalMap=surfaceNormal(material.bumpMap,material.bumpScale)
        material.bumpMap=null
      }
      if(material.roughnessMap)material.metalnessMap=material.roughnessMap
      if(o.name==='Charge display')material.map=staticIndicator(material.map)
      buckets.set(o.material,{material,geometries:[]})
    }
    buckets.get(o.material).geometries.push(g)
  })
  for(const {geometries,material} of buckets.values()){
    const g=mergeVertices(mergeGeometries(geometries),.000001)
    group.add(new T.Mesh(g,material))
  }
  return group
}

export async function exportArms(){
  const camera=new T.PerspectiveCamera(68,16/9,.045,110)
  const state=playerState()
  let overlay,eye
  const renderer={compileAsync(){},clearDepth(){},render(scene,cam){overlay=scene;eye=cam}}
  const vm=createViewmodel({scene:new T.Scene(),camera,renderer,state,zone:1})
  const poses={},files={}
  const exporter=new GLTFExporter()
  const save=async(id,model)=>{
    const bounds=new T.Box3().setFromObject(model)
    const center=bounds.getCenter(new T.Vector3())
    const size=bounds.getSize(new T.Vector3())
    const feet=new T.Vector3(center.x,bounds.min.y,center.z)
    poses[id]={x:feet.x,y:feet.y,depth:-feet.z,fov:eye.fov,width:size.x,height:size.y}
    // Retain the baked palm transform so the native animation can rotate
    // around the same point as the Three overlay, despite a feet pivot.
    if(equipment[id]||id==='free'){
      const name=id==='free'?'Counterbalance hand':'First-person '+(id==='pistol'?'sidearm':id)
      const rig=overlay.getObjectByName(name)
      const center=rig.localToWorld(new T.Vector3(0,id==='knife'||id==='free'?0:6.89,0))
      poses[id].pivot=center.toArray()
      poses[id].orientation=rig.getWorldQuaternion(new T.Quaternion()).toArray()
    }
    for(const mesh of model.children)mesh.geometry.translate(-feet.x,-feet.y,-feet.z)
    model.name=id
    files[id+'.glb']=await exporter.parseAsync(model,{binary:true})
  }
  try{
    for(const [id,stats] of Object.entries(equipment)){
      Object.assign(state,{weapon:id,ammo:stats.capacity,capacity:stats.capacity,reserve:stats.reserve})
      vm.event('weapon',{weapon:id})
      vm.update(.5)
      vm.render()
      const right=overlay.getObjectByName('Right sleeve')
      const left=overlay.getObjectByName('Left sleeve')
      const open=overlay.getObjectByName('Counterbalance hand')
      const support=overlay.getObjectByName('Support glove')
      if(id==='pistol'){
        // Sleeves have separate camera nodes so they can track a moving
        // wrist without dragging either elbow across the screen.
        for(const [label,part] of [['left',left],['right',right],['support',support]]){
          const local=part.clone()
          local.position.set(0,0,0)
          local.quaternion.identity()
          local.scale.set(label==='support'?-.01:.01,.01,.01)
          const object=bake(local)
          if(label!=='support')for(const mesh of object.children){
            const p=mesh.geometry.attributes.position
            for(let i=0;i<p.count;i++){
              const z=p.getZ(i)
              if(z>.075)p.setZ(i,.075+(z-.075)*1.58)
            }
            mesh.geometry.computeVertexNormals()
          }
          await save(label,object)
        }
      }
      left.visible=right.visible=support.visible=open.visible=false
      await save(id,bake(overlay))
      if(id==='knife'){
        open.visible=true
        await save('free',bake(open))
      }
      left.visible=right.visible=true
      if(id==='scatter'||id==='carbine')await save(id+'-world',bake(createPickupModel(id)))
    }
    state.grabbed=true
    vm.event('grab')
    vm.update(.22)
    state.grabbed=false
    vm.event('shove')
    vm.update(.157)
    vm.render()
    await save('shove',bake(overlay))
  }finally{
    vm.dispose()
  }
  return {files,poses}
}

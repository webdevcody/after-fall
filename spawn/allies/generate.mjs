// node spawn/allies/generate.mjs
// Generate one self-contained, skinned local asset. No canvas, GPU or network.
import {writeFileSync} from 'node:fs'
import {deflateSync, crc32} from 'node:zlib'
import {inventoryMaterials} from '../../shared/models/firstperson-models.js'
import {outfit} from './outfit.mjs'
import {joints, clips} from './motion.mjs'

function word(n) {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}

function png({data, width, height},tones,grid) {
  function chunk(name, content) {
    const bytes = Buffer.concat([Buffer.from(name),content])
    return Buffer.concat([word(content.length), bytes, word(crc32(bytes))])
  }
  const page = Buffer.alloc(height * (1 + 3 * width))
  for (let y=0; y<height; y++) {
    for (let x=0; x<width; x++) {
      for (let k=0; k<3; k++) {
        const tile=Math.floor(y*grid/height)*grid+Math.floor(x*grid/width)
        const linear=data[(y*width+x)*4+k]/255*(tones[tile]?.[k]??.04)
        page[y*(1+width*3)+x*3+1+k]=Math.round(255*Math.pow(linear,1/2.2))
      }
    }
  }
  return Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]),
    chunk('IHDR', Buffer.concat([word(width),word(height),Buffer.from([8,2,0,0,0])])),
    chunk('IDAT', deflateSync(page)), chunk('IEND',Buffer.alloc(0))
  ])
}

function pad(bytes,n=0) {
  return Buffer.concat([bytes,Buffer.alloc((4-bytes.length%4)%4,n)])
}

const model=outfit()
const doc={
  asset:{version:'2.0',generator:'Afterfall responder'},
  scene:0,scenes:[{nodes:[0,1]}],nodes:[{name:'Responder',mesh:0,skin:0}],
  skins:[],materials:[],meshes:[],animations:[],textures:[],images:[],accessors:[],bufferViews:[]
}
const parts=[]
let offset=0
function view(data,target) {
  const bytes=Buffer.from(data.buffer,data.byteOffset,data.byteLength)
  const id=doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length,target})-1
  const segment=pad(bytes)
  parts.push(segment)
  offset+=segment.length
  return id
}
function accessor(data,type,properties={},target) {
  const componentType=data instanceof Float32Array?5126:data instanceof Uint16Array?5123:5121
  const n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[type]
  return doc.accessors.push({bufferView:view(data,target),componentType,count:data.length/n,type,...properties})-1
}

const materials=inventoryMaterials()
for (const texture of [materials.fabric.map,materials.rubber.map]) {
  const index=doc.images.push({bufferView:view(png(texture.image,model.palettes[doc.images.length],model.tileCount)),mimeType:'image/png'})-1
  doc.textures.push({source:index})
}
const slots=[
  ['Canvas',0,.84], ['Team jacket',0,.76], ['Reflective trim',1,.36],
  ['Webbing and boots',1,.66], ['Visor',1,.19], ['Number',null,.47], ['Beacon',1,.25]
]
for(const [name,map,roughnessFactor] of slots) {
  const pbrMetallicRoughness={roughnessFactor,metallicFactor:name==='Visor'?.42:.03}
  if(map!==null)pbrMetallicRoughness.baseColorTexture={index:map}
  doc.materials.push({name,pbrMetallicRoughness})
}

const inverse=[]
for (const {name,at,parent,origin} of joints) {
  const node={name,translation:at}
  doc.nodes.push(node)
  if(parent!==null)(doc.nodes[parent+1].children??=[]).push(doc.nodes.length-1)
  inverse.push(1,0,0,0,0,1,0,0,0,0,1,0,-origin[0],-origin[1],-origin[2],1)
}
doc.skins.push({
  name:'Response unit',skeleton:1,joints:joints.map((_,i)=>i+1),
  inverseBindMatrices:accessor(Float32Array.from(inverse),'MAT4')
})

const attributes={}
const {position,normal,uv,color,skinIndex,skinWeight}=model
if(position.length/3>65535)throw Error('Responder exceeds index budget')
const axes=[0,1,2].map(k=>position.filter((v,i)=>i%3===k).map(Math.fround))
const bounds={min:axes.map(a=>Math.min(...a)),max:axes.map(a=>Math.max(...a))}
attributes.POSITION=accessor(Float32Array.from(position),'VEC3',bounds,34962)
attributes.NORMAL=accessor(Float32Array.from(normal),'VEC3',{},34962)
attributes.TEXCOORD_0=accessor(Float32Array.from(uv),'VEC2',{},34962)
attributes.COLOR_0=accessor(Uint8Array.from(color),'VEC4',{normalized:true},34962)
attributes.JOINTS_0=accessor(Uint8Array.from(skinIndex),'VEC4',{},34962)
attributes.WEIGHTS_0=accessor(Uint8Array.from(skinWeight),'VEC4',{normalized:true},34962)
const primitives=model.surfaces.map((indices,material)=>({
  attributes,material,indices:accessor(Uint16Array.from(indices),'SCALAR',{},34963)
}))
doc.meshes.push({name:'Station responder',primitives})

for (const {name,tracks,times} of clips()) {
  const input=accessor(times,'SCALAR',{min:[0],max:[times.at(-1)]})
  const channels=[],samplers=[]
  for(const {joint,path,frames} of tracks){
    const output=accessor(frames,path==='translation'?'VEC3':'VEC4')
    const sampler=samplers.push({input,output})-1
    channels.push({sampler,target:{node:joint+1,path}})
  }
  doc.animations.push({name,channels,samplers})
}
doc.buffers=[{byteLength:offset}]
const json=pad(Buffer.from(JSON.stringify(doc)),32)
const header=new Uint32Array([0x46546c67,2,28+json.length+offset,json.length,0x4e4f534a])
const payload=Buffer.concat([
  Buffer.from(header.buffer),json,Buffer.from(new Uint32Array([offset,0x004e4942]).buffer),...parts
])
if(payload.length>4_400_000)throw Error('Responder exceeds upload budget')
writeFileSync(new URL('responder.glb',import.meta.url),payload)
console.log('Responder',position.length/3,'vertices',model.surfaces.flat().length/3,'triangles',
  joints.length,'joints',doc.animations.length,'clips',payload.length,'bytes')

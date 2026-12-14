// Preserve the authored body, animation and severance accessors.
import { crc32,deflateSync } from 'node:zlib'
import { Color } from 'three'
import { wardrobeGeometry } from '../../shared/actors/wardrobe.js'

const { min,max } = Math
const blend=(x,y,f)=>x+(y-x)*f
const names=['Worker','Linesman','Storm coat','Orderly','Fuel stop','Foreman','Respirator','Rail crew','Mantle']

export function rgbPNG(width,height,pixels) {
  function chunk(name,bytes) {
    const packet=Buffer.alloc(12+bytes.length)
    packet.writeUInt32BE(bytes.length,0)
    packet.write(name,4)
    bytes.copy(packet,8)
    packet.writeUInt32BE(crc32(packet.subarray(4,-4)),packet.length-4)
    return packet
  }
  const header=Buffer.alloc(13)
  header.writeUInt32BE(width,0)
  header.writeUInt32BE(height,4)
  header[8]=8
  header[9]=2
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),
    chunk('IHDR',header),chunk('IDAT',deflateSync(pixels,{level:9})),chunk('IEND',Buffer.alloc(0))])
}

// Spawn paints model textures but does not multiply in COLOR_0. Preserve the
// hand-dyed vertices by packing each cloth panel into the same small RGB map.
// Padding and half-texel gutters stop adjacent hair and fabric from bleeding.
function atlas(outfits,doc,append) {
  // Reserve the right half for headwear. The GPU can hide a hat with its
  // owner without a second skinned primitive for every clothing style.
  const size=512,width=size*2,pad=3
  const rig=doc.skins[0].joints.map(i=>doc.nodes[i].name)
  function headwear(g,base,count) {
    const {skinIndex,skinWeight}=g.attributes
    let weight=0
    for(let i=base;i<base+count;i++)for(let j=0;j<4;j++){
      const joint=rig[skinIndex.getComponent(i,j)]
      if(joint==='Head'||joint==='Jaw'||joint==='Neck')weight+=skinWeight.getComponent(i,j)
    }
    return weight > count*.5
  }
  const patches=outfits.flatMap(g=>g.userData.panels.map(({base,nx,ny})=>({
    g,base,nx,ny,w:nx*2+1,h:ny*2+1
  }))).sort((a,b)=>b.h-a.h||b.w-a.w)
  const pixels=Buffer.alloc((width*3+1)*size)
  let left=0,top=0,bottom=0
  const curve=new Color()
  for(const {g,base,nx,ny,w,h} of patches) {
    if(left+w+2*pad>size){left=0;top=bottom}
    bottom=max(bottom,top+h+2*pad)
    if(bottom>size)throw Error('Cloth atlas overflow '+bottom)
    const x=left+pad+(headwear(g,base,(nx+1)*(ny+1))?size:0),y=top+pad
    const {uv,color}=g.attributes
    for(let i=base;i<base+(nx+1)*(ny+1);i++){
      uv.setXY(i,(x+.5+(w-1)*uv.getX(i))/width,(y+.5+(h-1)*uv.getY(i))/size)
    }
    for(let j=-pad;j<h+pad;j++)for(let i=-pad;i<w+pad;i++){
      const u=min(w-1,max(0,i))*.5,v=min(h-1,max(0,j))*.5
      const col=min(nx-1,Math.floor(u)),row=min(ny-1,Math.floor(v))
      const a=base+row*(nx+1)+col,b=a+nx+1
      const channel=k=>blend(
        blend(color.getComponent(a,k),color.getComponent(a+1,k),u-col),
        blend(color.getComponent(b,k),color.getComponent(b+1,k),u-col),v-row)
      curve.setRGB(channel(0),channel(1),channel(2)).convertLinearToSRGB()
      const offset=(width*3+1)*(y+j)+1+3*(x+i)
      pixels[offset]=Math.round(curve.r*255)
      pixels[offset+1]=Math.round(curve.g*255)
      pixels[offset+2]=Math.round(curve.b*255)
    }
    left+=w+2*pad
  }
  const png=rgbPNG(width,size,pixels)
  append(png,'SCALAR',1)
  const {bufferView}=doc.accessors.pop()
  const source=doc.images.push({mimeType:'image/png',bufferView})-1
  return doc.textures.push({source})-1
}

export function variants(doc,source,append,mutant) {
  if(mutant)return
  const rig=doc.skins[0].joints.map(i=>doc.nodes[i].name)
  if(!source.scene.getObjectByName('Head'))throw Error('Expected the worker head joint')
  const body=source.scene.getObjectByProperty('isSkinnedMesh',true).geometry
  const outfits=[1,2,3,4,5,6,7,9].map(style=>wardrobeGeometry(style,rig,body))
  const index=atlas(outfits,doc,append)
  for(let style=1;style<=outfits.length;style++){
    const g=outfits[style-1],attributes={}
    for(const [slot,name] of Object.entries({POSITION:'position',NORMAL:'normal',TEXCOORD_0:'uv',JOINTS_0:'skinIndex',WEIGHTS_0:'skinWeight'})) {
      const field=g.attributes[name]
      const id=append(field.array,'VEC'+field.itemSize,field.itemSize)
      const a=doc.accessors[id]
      doc.bufferViews[a.bufferView].target=34962
      if(field.normalized)a.normalized=true
      if(slot==='POSITION'){
        a.min=g.boundingBox.min.toArray()
        a.max=g.boundingBox.max.toArray()
      }
      attributes[slot]=id
    }
    const indices=append(g.index.array,'SCALAR',1)
    doc.bufferViews[doc.accessors[indices].bufferView].target=34963
    const material=doc.materials.push({name:names[style],doubleSided:true,
      pbrMetallicRoughness:{baseColorTexture:{index},roughnessFactor:.739+.008*style,metallicFactor:0}})-1
    doc.meshes[0].primitives.push({attributes,indices,material})
  }
}

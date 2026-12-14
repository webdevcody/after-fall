import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {equipment,isMelee} from '../../shared/campaign.js'
import {createPickupModel} from '../../shared/models/arena-models.js'

const poses=JSON.parse(readFileSync(new URL('./poses.json',import.meta.url)))
const types={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}

// The arm exporter writes tightly packed, embedded binary views. Use the
// glTF references since PNGs need not finish encoding in material order.
function pickup(id){
  const data=readFileSync(new URL('./'+id+'.glb',import.meta.url))
  const end=20+data.readUInt32LE(12)
  const gltf=JSON.parse(data.toString('utf8',20,end))
  const block=i=>end+8+(gltf.bufferViews[i].byteOffset??0)
  function values(i){
    const a=gltf.accessors[i],n={SCALAR:1,VEC2:2,VEC3:3}[a.type]
    const stride=gltf.bufferViews[a.bufferView].byteStride
    assert.ok(n&&(!stride||stride===n*types[a.componentType].BYTES_PER_ELEMENT))
    const ArrayType=types[a.componentType]
    return new ArrayType(data.buffer,data.byteOffset+block(a.bufferView)+(a.byteOffset??0),a.count*n)
  }
  return {gltf,data,block,values}
}

for(const id of Object.keys(equipment).filter(id=>!isMelee(id))){
  test(id+' pickup matches its web geometry and each face samples one baked color',()=>{
    const key=id+'-world'
    const {gltf,data,block,values}=pickup(key)
    const surfaces=gltf.meshes.flatMap(mesh=>mesh.primitives)
    const parts=createPickupModel(id).children
    const pose=poses[key],origin=[pose.x,pose.y,-pose.depth]
    assert.equal(surfaces.length,2)
    for(const [i,surface] of surfaces.entries()){
      const pbr=gltf.materials[surface.material].pbrMetallicRoughness
      assert.equal(pbr.roughnessFactor,parts[i].material.roughness)
      assert.equal(pbr.metallicFactor,parts[i].material.metalness)
      const map=pbr.baseColorTexture
      assert.ok(map,'color must survive renderers that skip vertex tint')
      const image=gltf.images[gltf.textures[map.index].source]
      assert.equal(image.mimeType,'image/png')
      const offset=block(image.bufferView)
      assert.equal(data.toString('hex',offset,offset+8),'89504e470d0a1a0a')
      const edge=data.readUInt32BE(offset+16)/4
      assert.equal(data.readUInt32BE(offset+20),edge*4)
      const indices=values(surface.indices)
      const pos=values(surface.attributes.POSITION)
      const uv=values(surface.attributes.TEXCOORD_0)
      const source=parts[i].geometry.attributes.position.array
      assert.equal(indices.length*3,source.length)
      const cells=new Set()
      for(let j=0;j<indices.length;j++){
        const k=indices[j],first=indices[j-j%3]
        for(let d=0;d<3;d++)assert.ok(Math.abs(pos[k*3+d]+origin[d]-source[j*3+d])<1e-5)
        for(let d=0;d<2;d++){
          const t=uv[k*2+d]
          assert.equal(t,uv[first*2+d])
          assert.ok(t>0&&t<1&&t*edge%1===.5)
        }
        cells.add(uv[k*2]+uv[k*2+1]*edge)
      }
      if(i===0)assert.ok(cells.size>1,'the primary paint should retain tonal variation')
    }
  })
}

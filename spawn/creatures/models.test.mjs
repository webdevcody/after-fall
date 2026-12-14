import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { panel, size } from './weathering.mjs'
import { AnimationMixer, LoopOnce, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { modelHeight } from '../native/injury.js'
import { leapClips } from '../../shared/actors/leaper-motion.js'

function glb(path) {
  const bytes = readFileSync(new URL(path, import.meta.url))
  const length = bytes.readUInt32LE(12)
  return { bytes, doc: JSON.parse(bytes.subarray(20, 20 + length)), bin: bytes.subarray(28 + length) }
}

test('nearest level-zero samples on both skins follow bind-space patches without mirrored shoulders', () => {
  const png = readFileSync(new URL('weathering.png', import.meta.url))
  assert.equal(png.readUInt32BE(16), size)
  assert.equal(png.readUInt32BE(20), size*2)
  assert.ok(png.length < 80000)
  // Our encoder writes a single IDAT, RGB8 and unfiltered scan lines.
  const data = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)))
  assert.equal(data.length, (size*3 + 1) * size * 2)
  for (const [row, file] of ['walker.glb','mutant.glb'].entries()) {
    const {doc,bin} = glb(file)
    const part = doc.meshes[0].primitives[0]
    function read(index, Type, components) {
      const a = doc.accessors[index], v = doc.bufferViews[a.bufferView]
      return new Type(bin.buffer,bin.byteOffset+v.byteOffset+(a.byteOffset||0),a.count*components)
    }
    const positions = read(part.attributes.POSITION,Float32Array,3)
    const uv = read(part.attributes.TEXCOORD_0,Float32Array,2)
    const indices = read(part.indices,Uint16Array,1)
    const counts = new Uint32Array(7)
    let disagreement = 0
    for(let i=0;i<indices.length;i+=3) {
      const a = indices[i], b = indices[i+1], c = indices[i+2]
      const mean = (p,dim,k) => (p[a*dim+k]+p[b*dim+k]+p[c*dim+k])/3
      const x = mean(positions,3,0), y = mean(positions,3,1), z = mean(positions,3,2)
      const pixel = k => Math.min(size-1, Math.floor(mean(uv,2,k)*size))
      const p = 1+3*pixel(0)+(row*size+pixel(1))*(3*size+1)
      const id = Number(data[p]>127) | (Number(data[p+1]>127)<<1) | (Number(data[p+2]>127)<<2)
      counts[id]++
      if (panel(x,y,z) !== id) disagreement++
      if (id === 3 || id === 5) assert.ok(x > -.015, 'mirrored left')
      if (id === 4 || id === 6) assert.ok(x < .015, 'mirrored right')
      if (id === 1) assert.ok(y > 1.39, 'stray head pixels')
      if (y > 1.58) assert.equal(id,1,'orphaned head pixels')
    }
    assert.ok(counts.every(n => n > 200))
    assert.ok(disagreement/(indices.length/3)<.008)
  }
})

test('leaper rooftop motions preserve continuous bends, ledge contacts and the crouched struggle',async()=>{
  const {bytes}=glb('walker.glb')
  const loader=new GLTFLoader().register(()=>({name:'SkipImages',loadTexture:async()=>null}))
  const model=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
  const mixer=new AnimationMixer(model.scene)
  const point=key=>model.scene.getObjectByName(key).getWorldPosition(new Vector3())
  for(const [key,duration] of Object.entries(leapClips)){
    const name=key==='shove'?'repel':key
    const clip=model.animations.find(a=>a.name===name)
    assert.ok(clip&&Math.abs(clip.duration-duration)<.001,name)
    for(const track of clip.tracks){
      const n=track.getValueSize(),v=track.values
      assert.ok(v.every(Number.isFinite),name+' finite '+track.name)
      if(key==='pin'||key==='watch'){
        for(let j=0;j<n;j++)assert.ok(Math.abs(v[j]-v.at(j-n))<1e-5,name+' loop '+track.name)
      }
      if(n===4)for(let j=4;j<v.length;j+=4){
        let dot=0
        for(let i=0;i<4;i++)dot+=v[j+i-4]*v[j+i]
        assert.ok(dot>.951,name+' joint flip '+track.name+' at '+j/4)
      }
    }
    const a=mixer.clipAction(clip).setLoop(LoopOnce,1).play()
    a.clampWhenFinished=true
    if(key==='watch'||key==='pin'){
      for(let j=0;j<34;j++){
        mixer.setTime(duration*j/34)
        const h=point('Head')
        if(key==='watch'){
          assert.ok(h.y>.87&&h.y<1.07&&h.z>.15)
          for(const side of ['L','R'])assert.ok(Math.abs(point('Foot'+side).y-.104)<.009)
        } else {
          assert.ok(h.y>.55&&h.y<.79&&h.z>.32&&h.z<.52)
          for(const side of ['L','R'])assert.ok(point('Hand'+side).z>.415)
        }
      }
    } else if(key==='climb'){
      mixer.setTime(.65*duration)
      for(const side of ['L','R']){
        const hand=point('Hand'+side)
        assert.ok(hand.y>1.30&&hand.z>.29,'hook ledge')
      }
    } else if(key==='pounce'){
      mixer.setTime(.57)
      assert.ok(point('Head').y<.87)
      mixer.setTime(1.18)
      assert.ok(point('Head').y>1)
      for(const side of ['L','R'])assert.ok(point('Hand'+side).z>.55)
    } else {
      mixer.setTime(duration-.001)
      assert.ok(point('Head').y>1.4)
      for(const side of ['L','R'])assert.ok(Math.abs(point('Foot'+side).y-.104)<.016)
    }
    a.stop()
  }
})

test('all seven outer garments follow the waist and leave separate shoulders',()=>{
  const {doc,bin}=glb('walker.glb')
  for(const part of doc.meshes[0].primitives.slice(9,16)){
    const attr=doc.accessors[part.attributes.POSITION]
    const offset=doc.bufferViews[attr.bufferView].byteOffset
    let halfWidth=0,maxZ=-1,minZ=1,waist=0
    for(let i=0;i<attr.count;i++){
      const k=offset+12*i,x=bin.readFloatLE(k),y=bin.readFloatLE(k+4),z=bin.readFloatLE(k+8)
      if(y>1.065&&y<1.125){
        halfWidth=Math.max(halfWidth,Math.abs(x))
        minZ=Math.min(minZ,z)
        maxZ=Math.max(maxZ,z)
        waist++
      }
      if(y>1.25&&y<1.45)assert.ok(Math.abs(x)<.232,'armhole at '+i)
    }
    assert.ok(waist>36)
    assert.ok(halfWidth>.18&&halfWidth<.241,'no inflated or collapsed waist')
    assert.ok(maxZ-minZ>.28&&maxZ-minZ<.389,'natural depth')
  }
})

for (const name of ['walker', 'mutant']) {
  const native = glb(name + '.glb')
  const source = glb('../../public/creatures/' + name + '.glb')
  test(name + ' keeps the Tripo provenance, original skin and binary payload', () => {
    assert.equal(JSON.parse(native.doc.asset.extras.AIGC).Label, '1')
    assert.deepEqual(native.doc.asset, source.doc.asset)
    assert.deepEqual(native.doc.skins, source.doc.skins)
    assert.deepEqual(native.doc.images.slice(0, source.doc.images.length), source.doc.images)
    assert.deepEqual(native.doc.textures.slice(0, source.doc.textures.length), source.doc.textures)
    assert.deepEqual(native.doc.animations.slice(0, source.doc.animations.length), source.doc.animations)
    assert.deepEqual(native.bin.subarray(0, source.bin.length), source.bin)
    assert.ok(native.bytes.length < 4400000)
  })

  test(name + ' partitions every indexed surface once and supplies a skinned cap for each limb', () => {
    const parts = native.doc.meshes[0].primitives
    const original = source.doc.meshes[0].primitives
    const boxes = parts.map(p => native.doc.accessors[p.attributes.POSITION])
    const extent = Math.max(...boxes.map(b => b.max[1])) - Math.min(...boxes.map(b => b.min[1]))
    assert.ok(Math.abs(modelHeight({ mutant: name === 'mutant' }) - extent) < .001)
    assert.equal(parts.length, name === 'mutant' ? 12 : 17)
    for (const [slot, part] of parts.entries()) assert.equal(part.material, slot)
    for (const [index, surface] of original.entries()) {
      const visible = index ? parts.slice(9, 11) : parts.slice(0, 5)
      const count = visible.reduce((n, part) => n + native.doc.accessors[part.indices].count, 0)
      assert.equal(count, source.doc.accessors[surface.indices].count)
      for (const part of visible) {
        if(!index)assert.deepEqual(part.attributes,surface.attributes)
        else {
          // Growths inherit every original skin and color attribute. Spawn
          // also needs a projected UV channel for the shared patina shader.
          const {TEXCOORD_0,...originalAttributes}=part.attributes
          assert.deepEqual(originalAttributes,surface.attributes)
          assert.equal(TEXCOORD_0,visible[0].attributes.TEXCOORD_0)
          const uv=native.doc.accessors[TEXCOORD_0]
          assert.equal(uv.type,'VEC2')
          assert.equal(uv.componentType,5126)
          assert.equal(uv.count,source.doc.accessors[surface.attributes.POSITION].count)
          const view=native.doc.bufferViews[uv.bufferView]
          assert.equal(view.target,34962)
          for(let k=0;k<2;k++){
            const axis=Array.from({length:uv.count},(_,i)=>native.bin.readFloatLE(view.byteOffset+(2*i+k)*4))
            assert.ok(axis.every(Number.isFinite))
            assert.ok(Math.max(...axis)-Math.min(...axis)>.42)
          }
        }
      }
    }
    for (const cap of parts.slice(5, 9)) {
      const a = cap.attributes
      assert.equal(native.doc.accessors[a.WEIGHTS_0].count, native.doc.accessors[a.POSITION].count)
      assert.equal(native.doc.accessors[a.JOINTS_0].count, native.doc.accessors[a.POSITION].count)
      assert.ok(native.doc.materials[cap.material].doubleSided)
    }
    if (name === 'mutant') {
      const crest=parts[11]
      assert.equal(native.doc.materials[crest.material].name,'Crest')
      assert.ok(native.doc.accessors[crest.attributes.POSITION].max[1]>1.9)
      assert.equal(native.doc.accessors[crest.attributes.JOINTS_0].count,
        native.doc.accessors[crest.attributes.WEIGHTS_0].count)
    } else {
      const styles = new Set()
      const atlases = new Set()
      for (const outfit of parts.slice(9)) {
        const { POSITION, WEIGHTS_0, JOINTS_0, TEXCOORD_0 } = outfit.attributes
        assert.equal(native.doc.accessors[POSITION].count, native.doc.accessors[WEIGHTS_0].count)
        assert.equal(native.doc.accessors[POSITION].count, native.doc.accessors[JOINTS_0].count)
        assert.equal(native.doc.accessors[POSITION].count, native.doc.accessors[TEXCOORD_0].count)
        // No triangle may straddle the headwear/body atlas boundary.
        const tex = native.doc.accessors[TEXCOORD_0], faces = native.doc.accessors[outfit.indices]
        const first = native.doc.bufferViews[faces.bufferView].byteOffset
        const base = native.doc.bufferViews[tex.bufferView].byteOffset
        const headwear = i => native.bin.readFloatLE(base+8*native.bin.readUInt16LE(first+2*i)) >= .5
        let hats = 0
        for (let i=0; i<faces.count; i+=3) {
          const hat = headwear(i)
          assert.equal(hat,headwear(i+1))
          assert.equal(hat,headwear(i+2))
          if (hat) hats++
        }
        assert.ok(hats > 0 && hats < faces.count/3)
        const panel = native.doc.materials[outfit.material]
        styles.add(panel.name)
        // Spawn's painted(c) ignores COLOR_0 on stored models. Keep the
        // wardrobe in one embedded map so weathering never starts on white.
        atlases.add(panel.pbrMetallicRoughness.baseColorTexture.index)
      }
      assert.equal(styles.size, 8)
      assert.equal(native.doc.materials[parts[16].material].name,'Mantle')
      assert.equal(atlases.size, 1)
      const [index] = atlases
      const texture = native.doc.textures[index]
      assert.ok(texture.source >= source.doc.images.length)
      const image = native.doc.images[texture.source]
      assert.equal(image.mimeType, 'image/png')
      const start = native.doc.bufferViews[image.bufferView].byteOffset
      assert.equal(native.bin.subarray(start + 1, start + 4).toString(), 'PNG')
    }
  })

  test(name + ' contacts, holds, retreats and comes to rest on the native clock', async () => {
    const loader = new GLTFLoader().register(() => ({ name: 'SkipImages', loadTexture: async () => null }))
    const { bytes } = native
    const model = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
    const mixer = new AnimationMixer(model.scene)
    const position = key => model.scene.getObjectByName(key).getWorldPosition(new Vector3())
    const durations = {
      reach: 1.15, grab: 1.15, shove: .97, collapse: 2.3, buckle: .87,
      crawl: name === 'mutant' ? 1.08 : 1.43, snatch: 1.15, struggle: 1.15, retreat: .97, sprawl: 2.3
    }
    for (const [action, duration] of Object.entries(durations)) {
      for (const variant of ['', '2']) {
        const clip = model.animations.find(a => a.name === action + variant)
        assert.ok(clip && Math.abs(clip.duration - duration) < .001)
        const a = mixer.clipAction(clip)
        a.loop = LoopOnce
        a.clampWhenFinished = true
        a.reset().play()
        if (['grab', 'crawl', 'struggle'].includes(action)) {
          for (const track of clip.tracks) {
            const n = track.getValueSize(), values = track.values
            for (let i = 0; i < n; i++) assert.ok(Math.abs(values[i] - values.at(i - n)) < 1e-5)
          }
        }
        if (action === 'crawl') {
          for (let frame = 0; frame <= 32; frame++) {
            mixer.setTime(duration * frame / 32)
            const head = position('Head')
            assert.ok(head.y > .19 && head.y < .65 && head.z > .25)
            assert.ok(position('Pelvis').y < .25)
          }
        }
        if (action === 'grab') {
          for (let frame = 0; frame <= 32; frame++) {
            mixer.setTime(duration * frame / 32)
            for (const side of ['L', 'R']) {
              assert.ok(Math.abs(position('Foot' + side).y - .104) < .014)
              assert.ok(position('Hand' + side).z > .56)
            }
          }
        }
        if (action === 'collapse' || action === 'sprawl') {
          const terminal = (action === 'collapse' ? 'rest' : 'prone') + variant
          const hold = model.animations.find(c => c.name === terminal)
          assert.equal(hold.tracks.length, clip.tracks.length)
          for (const track of clip.tracks) {
            const last = track.values.slice(-track.getValueSize())
            const fixed = hold.tracks.find(t => t.name === track.name)
            assert.deepEqual(fixed.values.slice(0, last.length), last)
            assert.deepEqual(fixed.values.slice(last.length), last)
          }
        }
        if (action === 'collapse') {
          mixer.setTime(2)
          const rest = position('Head')
          mixer.setTime(2.3)
          assert.ok(rest.y > .04 && rest.y < .5)
          assert.ok(position('Head').distanceTo(rest) < .02)
        }
        a.stop()
      }
    }
    const specials=name==='mutant'?{shock:2}:{jog:.7,sprint:.4}
    for(const [key,seconds] of Object.entries(specials)) {
      const clip=model.animations.find(a=>a.name===key)
      assert.ok(clip && Math.abs(clip.duration-seconds)<.001)
      for(const track of clip.tracks) {
        const n=track.getValueSize(),values=track.values
        if(key!=='shock') {
          for(let i=0;i<n;i++)assert.ok(Math.abs(values[i]-values.at(i-n))<1e-5)
        }
        if(n===4)for(let i=4;i<values.length;i+=4) {
          let dot=0
          for(let j=0;j<4;j++)dot+=values[i+j-4]*values[i+j]
          assert.ok(Math.abs(dot)>.91,key+' unstable joint '+track.name)
        }
      }
      const animation=mixer.clipAction(clip).play()
      if(key==='shock') {
        mixer.setTime(.58)
        assert.ok(position('HandL').y>position('Head').y+.25)
        mixer.setTime(.92)
        assert.ok(position('FingersL').y<.145)
        for(const side of ['L','R'])assert.ok(Math.abs(position('Foot'+side).y-.104)<.014)
      } else {
        mixer.setTime(.1*seconds)
        const old=position('FootL')
        mixer.setTime(.4*seconds)
        const current=position('FootL')
        const stride=1.082*(key==='sprint'?1.47:1.31)
        assert.ok(Math.abs(old.z-current.z-.3*stride)<.023)
      }
      animation.stop()
    }
  })
}

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AnimationMixer, LoopOnce, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { modelHeight } from '../native/injury.js'

function glb(path) {
  const bytes = readFileSync(new URL(path, import.meta.url))
  const length = bytes.readUInt32LE(12)
  return { bytes, doc: JSON.parse(bytes.subarray(20, 20 + length)), bin: bytes.subarray(28 + length) }
}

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
    assert.equal(parts.length, name === 'mutant' ? 12 : 16)
    for (const [slot, part] of parts.entries()) assert.equal(part.material, slot)
    for (const [index, surface] of original.entries()) {
      const visible = index ? parts.slice(9, 11) : parts.slice(0, 5)
      const count = visible.reduce((n, part) => n + native.doc.accessors[part.indices].count, 0)
      assert.equal(count, source.doc.accessors[surface.indices].count)
      for (const part of visible) assert.deepEqual(part.attributes, surface.attributes)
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
        const panel = native.doc.materials[outfit.material]
        styles.add(panel.name)
        // Spawn's painted(c) ignores COLOR_0 on stored models. Keep the
        // wardrobe in one embedded map so weathering never starts on white.
        atlases.add(panel.pbrMetallicRoughness.baseColorTexture.index)
      }
      assert.equal(styles.size, 7)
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

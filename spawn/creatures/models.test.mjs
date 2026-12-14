import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AnimationMixer, LoopOnce, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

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
    assert.deepEqual(native.doc.images, source.doc.images)
    assert.deepEqual(native.doc.animations.slice(0, source.doc.animations.length), source.doc.animations)
    assert.deepEqual(native.bin.subarray(0, source.bin.length), source.bin)
    assert.ok(native.bytes.length < 4000000)
  })

  test(name + ' partitions every indexed surface once and supplies a skinned cap for each limb', () => {
    const parts = native.doc.meshes[0].primitives
    const original = source.doc.meshes[0].primitives
    assert.equal(parts.length, name === 'mutant' ? 11 : 9)
    for (const [slot, part] of parts.entries()) assert.equal(part.material, slot)
    for (const [index, surface] of original.entries()) {
      const visible = index ? parts.slice(9) : parts.slice(0, 5)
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
  })
}

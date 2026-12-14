import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AnimationMixer, Group, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { createSeverance, pieceLimit } from './severance.js'
import { createBodyPhysics } from '../shared/actors/body-physics.js'
import { limbBits, splitInfected } from '../shared/actors/infected-segments.js'
import { rupture } from '../shared/rupture.js'
import { contactZone } from './infected-contact.js'

const loader = new GLTFLoader().register(() => ({ name: 'SkipImages', loadTexture: async () => null }))
const level = { height: () => 0, walls: [[-2, -1.7, 2, -1.45, 1.5]], bounds: [-5, -5, 5, 5] }
const impulse = new Vector3(.25, -.035, -1).normalize()
const detached = scene => scene.children.filter(c => c.name.startsWith('Detached '))

async function fixture(name) {
  const bytes = readFileSync(new URL('../public/creatures/' + name + '.glb', import.meta.url))
  const model = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  return (scene = new Group()) => {
    const root = new Group(), bones = {}, meshes = []
    const mutant = name === 'mutant', scale = mutant ? 1.116 : 1
    root.add(clone(model.scene))
    scene.add(root)
    root.position.set(.17, 0, .3)
    root.rotation.y = .46
    root.scale.set(scale * 1.033, scale, scale)
    root.traverse(o => {
      if (o.isBone) bones[o.name] = o
      if (o.isSkinnedMesh) meshes.push(o)
    })
    const actor = { root, mutant, scale, lost: 0, id: 3 }
    const mixer = new AnimationMixer(root)
    mixer.clipAction(model.animations.find(c => c.name === 'walk')).play()
    mixer.setTime(.375)
    scene.updateMatrixWorld(true)
    const sever = createSeverance(actor, bones, level, scene)
    const body = createBodyPhysics(actor, bones, level)
    return { scene, actor, bones, meshes, mixer, sever, body }
  }
}

function vertex(mesh, index) {
  const p = new Vector3().fromBufferAttribute(mesh.geometry.attributes.position, index)
  return mesh.applyBoneTransform(index, p).applyMatrix4(mesh.matrixWorld)
}

for (const name of ['walker', 'mutant']) {
  const make = await fixture(name)
  test(name + ' splits only the selected geometry, preserving both cut edges in the current pose', () => {
    const { scene, actor, meshes, mixer, sever } = make()
    const surface = meshes[0], original = surface.geometry
    const { groups, caps } = splitInfected(surface)
    assert.equal([...groups.values()].reduce((sum, g) => sum + g.length, 0), original.index.count)
    for (const [limb, bit] of Object.entries(limbBits)) {
      const piece = groups.get(bit)
      const ids = [piece[0], piece[Math.floor(piece.length / 2)], piece.at(-1)]
      const initial = ids.map(i => vertex(surface, i))
      assert.ok(caps.get(bit).index.count > 300)
      assert.equal(sever.sever(limb, impulse), true)
      assert.equal(sever.sever(limb, impulse), false)
      assert.equal(detached(scene).length, 1)
      const fragment = detached(scene)[0]
      scene.updateMatrixWorld(true)
      const cut = fragment.children[0]
      assert.equal(cut.geometry.index.count + surface.geometry.index.count, original.index.count)
      assert.equal(cut.geometry.index.count, piece.length)
      assert.equal(actor.root.getObjectByName('Wound ' + limb).geometry, fragment.children[1].geometry)
      assert.notEqual(cut.skeleton, surface.skeleton)
      for (const [i, id] of ids.entries()) assert.ok(vertex(cut, id).distanceTo(initial[i]) < 1e-5)
      mixer.update(.13)
      scene.updateMatrixWorld(true)
      for (const [i, id] of ids.entries()) assert.ok(vertex(cut, id).distanceTo(initial[i]) < 1e-5)
      sever.reset()
      assert.equal(surface.geometry, original)
      assert.equal(detached(scene).length, 0)
      assert.equal(actor.root.getObjectByName('Wound ' + limb), undefined)
    }
    sever.dispose()
  })

  test(name + ' keeps multiple losses through a physical fall, then restores the pooled rig', () => {
    const { scene, actor, bones, meshes, sever, body } = make()
    const geometry = meshes[0].geometry
    for (const [limb, bit] of Object.entries(limbBits)) {
      actor.lost |= bit
      sever.sever(limb, impulse)
    }
    assert.equal(detached(scene).length, 4)
    const reduced = meshes[0].geometry
    body.impact(bones.Chest.getWorldPosition(new Vector3()), impulse, 1.25, true, 'Chest')
    let settled = false
    for (let i = 0; i < 180; i++) {
      settled = body.update(1 / 60)
      sever.update(1 / 60)
    }
    assert.ok(settled)
    assert.ok(bones.Head.getWorldPosition(new Vector3()).y < .6)
    for (const b of Object.values(bones)) assert.ok(Math.abs(b.quaternion.length() - 1) < .001)
    for (const f of detached(scene)) {
      assert.ok(f.position.y > 0 && f.position.y < .44)
      assert.ok(f.position.z > -1.66)
      assert.ok(f.quaternion.angleTo(actor.root.quaternion) > .1)
    }
    for (let i = 0; i < 120; i++) sever.update(1 / 60)
    for (const f of detached(scene)) assert.ok(f.children[0].material.opacity < .6)
    for (let i = 0; i < 60; i++) sever.update(1 / 60)
    assert.equal(detached(scene).length, 0)
    assert.equal(meshes[0].geometry, reduced)
    body.reset()
    sever.reset()
    assert.equal(meshes[0].geometry, geometry)
    sever.dispose()
    sever.dispose()
  })

  test(name + ' shares geometry across the crowd while bounding independent fragments', () => {
    const scene = new Group()
    const actors = Array.from({ length: 5 }, () => make(scene))
    for (const { sever } of actors) for (const limb of Object.keys(limbBits)) sever.sever(limb, impulse)
    assert.equal(detached(scene).length, pieceLimit)
    assert.equal(actors[0].meshes[0].geometry, actors[3].meshes[0].geometry)
    for (const a of actors) a.sever.dispose()
    assert.equal(detached(scene).length, 0)
  })
}


for(const species of ['walker','mutant']){
  const make=await fixture(species)
  test(species+' keeps asymmetric contact tied to a rotated rig including a crawl',()=>{
    const {actor,bones,scene,sever,body}=make()
    for(const yaw of [0,1.57,3.14,-2.34])for(const pitch of [0,1.4]){
      actor.root.rotation.set(pitch,yaw,0)
      scene.updateMatrixWorld(true)
      const at=k=>bones[k].getWorldPosition(new Vector3())
      const across=at('UpperArmL').sub(at('UpperArmR')).normalize()
      for(const side of [-1,0,1])for(const [h,region] of [[.4,'waist'],[1.19,'chest']]){
        const p=at('Pelvis').lerp(at('Chest'),h).addScaledVector(across,-.13*side)
        const zone=contactZone(bones,p,false)
        assert.equal(zone.side,side)
        assert.equal(zone.region,region)
      }
    }
    body.dispose?.()
    sever.dispose()
  })

  test(species+' fatal cuts survive ragdoll, preserve missing limbs, and reset pooled geometry',()=>{
    const {actor,scene,meshes,bones,sever,body}=make()
    const original=meshes.map(o=>o.geometry)
    for(const region of ['head','chest','waist'])for(const side of (region==='head'?[0]:[-1,0,1])){
      actor.lost=4
      sever.sever('legL',impulse,1,true)
      const old=meshes[0].geometry.index.count
      const effect=rupture({weapon:'scatter',killed:true,region,side})
      sever.breakAt(effect)
      const cap=actor.root.getObjectByName('Torn '+region)
      assert.ok(cap?.geometry.index.count>0)
      const baked=meshes[0].geometry
      assert.ok(baked.index.count<old)
      const p=baked.attributes.position
      if(side){
        let same=0,other=0
        for(const i of baked.index.array){
          const x=-side*p.getX(i)
          if(x>.48)same++
          if(x<-.48)other++
        }
        assert.equal(same,0)
        assert.ok(other>0)
      }else if(region==='waist'){
        for(const i of baked.index.array)assert.ok(p.getY(i)<1.21)
      }
      sever.breakAt(effect)
      assert.equal(meshes[0].geometry,baked)
      assert.equal(detached(scene).length,0)
      body.impact(bones.Chest.getWorldPosition(new Vector3()),impulse,1,true,'Chest')
      for(let i=0;i<120;i++)body.update(1/60)
      scene.updateMatrixWorld(true)
      const pos=vertex(cap,0)
      assert.ok(Number.isFinite(pos.length())&&pos.y<1)
      sever.reset()
      body.reset()
      assert.ok(!actor.root.getObjectByName('Torn '+region))
      meshes.forEach((o,i)=>assert.equal(o.geometry,original[i]))
    }
    sever.dispose()
  })
}

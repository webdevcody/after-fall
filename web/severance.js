import {
  Bone, BufferGeometry, DetachedBindMode, DoubleSide, Group, MeshStandardMaterial,
  Quaternion, Skeleton, SkinnedMesh, Vector3
} from 'three'
import { fracture } from './fracture.js'
import { bodyContacts } from '../shared/actors/body-contact.js'
import { limbBits, splitInfected } from '../shared/actors/infected-segments.js'

const V = Vector3
const templates = new WeakMap(), flying = new WeakMap()
export const pieceLimit = 14

// The usual, uninjured actor still uses the original single draw. The small
// number of visible index combinations is shared between all identical rigs.
function template(mesh) {
  const original = mesh.geometry
  let data = templates.get(original)
  if (data) {
    data.users++
    return data
  }
  const { groups, caps } = splitInfected(mesh), subsets = new Map()
  const surface = new MeshStandardMaterial({
    vertexColors: true, roughness: .39, side: DoubleSide, emissive: 0x170200
  })
  const mask = [...groups].reduce((value, [bit, list]) => list.length ? value | bit : value, 0)
  function geometry(lost, part = 0) {
    if (part && !(mask & part)) return null
    if (!part && !(mask & lost)) return original
    const key = part ? -part : mask & lost
    if (!subsets.has(key)) {
      const subset = new BufferGeometry()
      for (const [name, attribute] of Object.entries(original.attributes)) subset.setAttribute(name, attribute)
      const list = part ? groups.get(part) : [...groups].filter(([bit]) => !(bit & lost)).flatMap(([, ids]) => ids)
      subset.setIndex(list)
      subsets.set(key, subset)
    }
    return subsets.get(key)
  }
  function release() {
    if (--data.users) return
    for (const g of [...subsets.values(), ...caps.values()]) g.dispose()
    surface.dispose()
    templates.delete(original)
  }
  data = { users: 1, original, caps, surface, geometry, release }
  templates.set(original, data)
  return data
}

// Capture the full deformed pose, including the fingers and mutant growths.
// The copy retains the same fabric UVs, grading and skin weights as the live
// actor. Its bone matrices stay fixed relative to a separate rigid body.
function snapshot(source, center) {
  const fixed = source.bones.map(bone => {
    const boneCopy = new Bone()
    boneCopy.matrixWorld.copy(bone.matrixWorld)
    const m = boneCopy.matrixWorld.elements
    m[12] -= center.x
    m[13] -= center.y
    m[14] -= center.z
    return boneCopy
  })
  return new Skeleton(fixed, source.boneInverses)
}

function chunk(actor, bones, level, sources, bit, direction, force) {
  const left = bit === 1 || bit === 4, side = left ? 'L' : 'R', arm = bit < 4
  const scale = actor.scale ?? 1
  const joint = key => new V().setFromMatrixPosition(bones[key + side].matrixWorld)
  const cut = joint(arm ? 'UpperArm' : 'Thigh')
  const pivot = joint(arm ? 'LowerArm' : 'Shin')
  cut.lerp(pivot, arm ? .64 : .69)
  const end = joint(arm ? 'Hand' : 'Foot')
  const tip = arm ? joint('Fingers') : new V(0, -.035, .155).applyMatrix4(bones['Foot' + side].matrixWorld)
  const center = cut.clone().lerp(end, .57)
  const root = new Group()
  root.name = 'Detached ' + (arm ? 'arm' : 'leg') + side
  root.position.copy(center)
  const frozen = snapshot(sources[0].mesh.skeleton, center)
  function add(g, original) {
    if (!g) return
    const material = original.clone()
    material.onBeforeCompile = original.onBeforeCompile
    material.customProgramCacheKey = original.customProgramCacheKey
    material.alphaHash = true
    const mesh = new SkinnedMesh(g, material)
    mesh.frustumCulled = false
    mesh.bindMode = DetachedBindMode
    mesh.bind(frozen, sources[0].mesh.bindMatrix)
    mesh.castShadow = sources[0].mesh.castShadow
    mesh.receiveShadow = true
    root.add(mesh)
  }
  for (const { data, mesh } of sources) {
    add(data.geometry(0, bit), mesh.material)
    add(data.caps.get(bit), data.surface)
  }
  const large = actor.mutant && bit === 1
  const contact = bodyContacts(level)
  contact.prepare(center.x, center.z)
  const points = [cut, pivot, end, tip].map((p, i) => ({
    x: p.clone(), old: p.clone(), local: p.sub(center), lever: new V(),
    r: scale * (large ? [.118, .119, .106, .093] : arm ? [.078, .071, .064, .077] : [.096, .095, .109, .073])[i]
  }))
  const sideway = new V(left ? 1 : -1, 0, 0).applyQuaternion(actor.root.quaternion)
  const velocity = direction.clone().normalize().multiplyScalar((arm ? 2.05 : 1.57) * force)
  velocity.addScaledVector(sideway, .63)
  velocity.y = Math.max(.39, Math.min(2.4, velocity.y + (arm ? 1.23 : 1.05)))
  const spin = new V().crossVectors(sideway, velocity).normalize().multiplyScalar(arm ? 6.4 : 5.3)
  spin.x += left ? 4.4 : -4.4
  const offset = new V(), axis = new V(), turn = new Quaternion(), at = new V(), normal = new V()
  let elapsed = 0, carry = 0, resting = false
  const step = 1 / 90
  function advance() {
    velocity.y -= step * 9.81
    root.position.addScaledVector(velocity, step)
    const speed = spin.length()
    if (speed > .0001) {
      turn.setFromAxisAngle(axis.copy(spin).normalize(), speed * step)
      root.quaternion.premultiply(turn).normalize()
    }
    let contacts = 0
    for (const point of points) {
      const { x, old, local, lever } = point
      old.copy(x)
      lever.copy(local).applyQuaternion(root.quaternion)
      x.addVectors(root.position, lever)
      point.wall = point.grounded = false
      contact.solve(point)
      if (!point.wall && !point.grounded) continue
      offset.subVectors(x, root.position).sub(lever)
      root.position.add(offset)
      normal.copy(offset).normalize()
      const rate = at.crossVectors(spin, lever).add(velocity).dot(normal)
      if (rate < 0) {
        axis.crossVectors(lever, normal)
        const inertia = 19 / (scale * scale)
        const impulse = -rate * (rate < -.94 ? 1.24 : 1) / (1 + inertia * axis.lengthSq())
        velocity.addScaledVector(normal, impulse)
        spin.addScaledVector(axis, impulse * inertia)
      }
      contacts++
    }
    if (contacts) {
      velocity.x *= .922
      velocity.z *= .922
      spin.multiplyScalar(.927)
      if (elapsed > .61 && contacts >= 2 && velocity.lengthSq() < .018 && spin.lengthSq() < .16) resting = true
    }
  }
  function update(dt) {
    elapsed += dt
    carry += Math.min(.1, dt)
    while (!resting && carry >= step) { advance(); carry -= step }
    if (elapsed > 4.55) for (const child of root.children) child.material.opacity = Math.max(0, 5.55 - elapsed)
    return elapsed < 5.55
  }
  function dispose() {
    root.removeFromParent()
    frozen.dispose()
    for (const child of root.children) child.material.dispose()
  }
  return { root, update, dispose }
}

export function createSeverance(actor, bones, level, scene) {
  const sources = [], attached = [], pieces = new Set()
  actor.root.traverse(mesh => {
    if (mesh.isSkinnedMesh && mesh.skeleton.bones.includes(bones.Pelvis)) sources.push({ mesh, data: template(mesh) })
  })
  if (!sources.length) {
    // The emergency articulated rig has separate child meshes already.
    const hidden = []
    if (!bones.LowerArmL || !bones.ShinL) return null
    function reset() {
      for (const bone of hidden) bone.visible = true
      hidden.length = 0
    }
    return {
      sever(limb) {
        const bit = limbBits[limb]
        if (!bit) return false
        const bone = bones[(bit < 4 ? 'LowerArm' : 'Shin') + limb.at(-1)]
        if (!bone?.visible) return false
        hidden.push(bone)
        bone.visible = false
        return true
      },
      breakAt({zone,side}) {
        const bone=zone==='head'?bones.Head:side?bones[side<0?'UpperArmL':'UpperArmR']:zone==='waist'?bones.Spine:bones.Chest
        if(bone?.visible){hidden.push(bone);bone.visible=false}
      },
      update() {}, reset, dispose: reset
    }
  }
  if (!flying.has(scene)) flying.set(scene, new Set())
  const crowd = flying.get(scene)
  let mask = 0, disposed = false
  function sever(limb, direction, force = 1, shatter = false) {
    const bit = limbBits[limb]
    if (disposed || !bit || (mask & bit)) return false
    actor.root.updateWorldMatrix(true, true)
    mask |= bit
    for (const { mesh, data } of sources) {
      mesh.geometry = data.geometry(mask)
      const geometry = data.caps.get(bit)
      if (!geometry) continue
      const cap = new SkinnedMesh(geometry, data.surface)
      cap.name = 'Wound ' + limb
      cap.bind(mesh.skeleton, mesh.bindMatrix)
      cap.frustumCulled = false
      cap.receiveShadow = true
      mesh.add(cap)
      attached.push(cap)
    }
    if (shatter) return true
    if (crowd.size >= pieceLimit) crowd.values().next().value.retire()
    const fragment = chunk(actor, bones, level, sources, bit, direction, force)
    fragment.retire = () => {
      pieces.delete(fragment)
      crowd.delete(fragment)
      fragment.dispose()
    }
    pieces.add(fragment)
    crowd.add(fragment)
    scene.add(fragment.root)
    return true
  }
  const breaks=[]
  function breakAt({zone,side,mask:removed}) {
    if(disposed||breaks.length||!(removed&112))return
    // No armor panel or old cuff should remain on a deleted shoulder.
    for(const cap of attached)if(limbBits[cap.name.slice(6)]&removed)cap.visible=false
    for(const {mesh,data} of sources){
      const cut=fracture(mesh,zone,side)
      breaks.push(cut)
      mesh.geometry=cut.geometry
      if(!cut.cap)continue
      const cap=new SkinnedMesh(cut.cap,data.surface)
      cap.name='Torn '+zone
      cap.bind(mesh.skeleton,mesh.bindMatrix)
      cap.frustumCulled=false
      cap.receiveShadow=true
      mesh.add(cap)
      attached.push(cap)
    }
  }
  function update(dt) {
    for (const piece of pieces) if (!piece.update(dt)) piece.retire()
  }
  function reset() {
    if (!mask && !breaks.length) return
    for(const cut of breaks){cut.geometry.dispose();cut.cap?.dispose()}
    breaks.length=0
    for (const piece of pieces) piece.retire()
    for (const cap of attached) cap.removeFromParent()
    for (const { mesh, data } of sources) mesh.geometry = data.original
    attached.length = 0
    mask = 0
  }
  function dispose() {
    if (disposed) return
    reset()
    disposed = true
    for (const { data } of sources) data.release()
  }
  return { sever, breakAt, update, reset, dispose }
}

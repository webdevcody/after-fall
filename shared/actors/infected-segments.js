import { BufferAttribute, BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'

// The same four partitions feed the web renderer and the native GLB baker.
// Original vertex indices retain the skin weights, fabric UVs and displacement.
export const limbBits = { armL: 1, armR: 2, legL: 4, legR: 8 }
const bits = [1, 2, 4, 8]
const point = (a, i) => new Vector3().fromBufferAttribute(a, i)

export function capGeometry(g, joint, axis, edges) {
  const { position, skinWeight, skinIndex } = g.attributes
  const center = new Vector3()
  for (const [a, b] of edges) center.add(point(position, a)).add(point(position, b))
  center.multiplyScalar(.5 / edges.length)
  const xyz = [], indices = [], weights = [], colors = [], triangles = []
  const up = axis.clone().normalize()
  const radial = new Vector3(), normal = new Vector3()
  function vertex(a, radius, depth, color) {
    const p = point(position, a)
    const ripple = .53 * Math.sin(83 * p.x + 141 * p.z) + .47 * Math.cos(97 * (p.y - p.x))
    const ray = radial.subVectors(p, center)
    const h = radius ? depth * (.86 + .31 * ripple) : depth
    const u = radius === 1 ? 1 : radius * (1 + .074 * ripple)
    xyz.push(...p.copy(center).addScaledVector(ray, u).addScaledVector(up, h).toArray())
    if (radius === 1) {
      for (let i = 0; i < 4; i++) {
        indices.push(skinIndex.getComponent(a, i))
        weights.push(Math.round(skinWeight.getComponent(a, i) * 255))
      }
    } else {
      indices.push(joint, 0, 0, 0)
      weights.push(255, 0, 0, 0)
    }
    for (const channel of color) colors.push(Math.round(channel * (.82 + .18 * ripple)))
    colors.push(255)
    return xyz.length / 3 - 1
  }

  // A narrow torn cuff, wet muscle bands and the pale core. The outermost
  // ring inherits the cut edge's weights so it stays sealed as the arm bends.
  const bands = [
    [1, 0, [26, 2, 2]], [.9, .012, [105, 6, 4]], [.74, .004, [45, 1, 1]],
    [.45, .014, [142, 11, 7]], [.245, .006, [24, 1, 1]],
    [.18, .022, [133, 82, 52]], [.135, .023, [64, 12, 6]], [0, .017, [37, 3, 2]]
  ]
  const rings = new Map()
  const ring = i => {
    if (!rings.has(i)) rings.set(i, bands.map(b => vertex(i, ...b)))
    return rings.get(i)
  }
  for (const [a, b] of edges) {
    const ab = normal.crossVectors(point(position, a).sub(center), point(position, b).sub(center))
    const [l, r] = ab.dot(up) < 0 ? [ring(b), ring(a)] : [ring(a), ring(b)]
    for (let i = 0; i < bands.length - 1; i++) {
      triangles.push(l[i], r[i], l[i + 1])
      if (i < bands.length - 2) triangles.push(l[i + 1], r[i], r[i + 1])
    }
  }
  const cap = new BufferGeometry()
  cap.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  cap.setAttribute('skinIndex', new BufferAttribute(Uint8Array.from(indices), 4))
  cap.setAttribute('skinWeight', new BufferAttribute(Uint8Array.from(weights), 4, true))
  cap.setAttribute('color', new BufferAttribute(Uint8Array.from(colors), 4, true))
  cap.setIndex(triangles)
  cap.computeVertexNormals()
  const n = cap.attributes.normal
  for (let i = 0; i < n.count; i++) {
    if (!n.getX(i) && !n.getY(i) && !n.getZ(i)) n.setXYZ(i, up.x, up.y, up.z)
  }
  return cap
}

export function splitInfected(mesh) {
  const g = mesh.geometry
  const { skinIndex, position } = g.attributes
  const skin = mesh.skeleton, growth = mesh.material.name === 'Bloom'
  const joint = name => skin.bones.findIndex(b => b.name === name)
  const bind = i => new Vector3().setFromMatrixPosition(skin.boneInverses[i].clone().invert())
  const parts = new Map(), groups = new Map([[0, []]])
  const axes = {}, caps = new Map()
  for (const [limb, bit] of Object.entries(limbBits)) {
    const side = limb.at(-1), arm = bit < 4
    const upper = joint((arm ? 'UpperArm' : 'Thigh') + side)
    const lower = joint((arm ? 'LowerArm' : 'Shin') + side)
    const start = bind(upper)
    const direction = bind(lower).sub(start)
    const axis = direction.clone().normalize()
    const offset = start.dot(axis) + direction.length() * (arm ? .64 : .69)
    const info = { bit, upper, axis, offset }
    axes[bit] = info
    const names = arm ? ['UpperArm', 'LowerArm', 'Hand', 'Fingers'] : ['Thigh', 'Shin', 'Foot']
    for (const name of names) parts.set(joint(name + side), info)
    groups.set(bit, [])
  }

  const labels = new Uint8Array(position.count)
  for (let i = 0; i < position.count; i++) {
    const j = skinIndex.getX(i), part = parts.get(j)
    if (!part) continue
    // Mutant growths are individual closed shells attached to one bone.
    // Move them intact with the forearm, keeping the shoulder plate in place.
    if (j !== part.upper || (!growth && point(position, i).dot(part.axis) > part.offset)) labels[i] = part.bit
  }
  const seams = new Map(), pending = new Map(), welds = new Map()
  for (const bit of bits) seams.set(bit, [])
  const index = g.index.array
  // A UV chart boundary can split one physical vertex into two indices.
  function weld(i) {
    const key = position.getX(i) + ',' + position.getY(i) + ',' + position.getZ(i)
    if (!welds.has(key)) welds.set(key, welds.size)
    return welds.get(key)
  }
  function boundary(a, b, label) {
    if (growth || labels[a] === labels[b]) return
    const x = weld(a), y = weld(b)
    const key = Math.min(x, y) * position.count + Math.max(x, y)
    if (!pending.has(key)) { pending.set(key, label); return }
    const other = pending.get(key)
    if (other !== label) seams.get(label || other).push([a, b])
    pending.delete(key)
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i + 1], c = index[i + 2]
    const label = labels[a] === labels[b] || labels[a] === labels[c] ? labels[a] : labels[b]
    groups.get(label).push(a, b, c)
    boundary(a, b, label)
    boundary(b, c, label)
    boundary(c, a, label)
  }
  for (const [bit, edges] of seams) {
    if (edges.length) caps.set(bit, capGeometry(g, axes[bit].upper, axes[bit].axis, edges))
  }
  return { groups, caps }
}

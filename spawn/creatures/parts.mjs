import { splitInfected } from '../../shared/actors/infected-segments.js'

// Keep the original vertex buffers, their skin bindings, material textures
// and every existing animation. Re-index the surfaces by native material slot.
// 0 = trunk, 1..4 = distal limbs, 5..8 = exposed edges, 9..10 = mutant growths.
export function parts(doc, source, append) {
  const meshes = []
  source.scene.traverse(mesh => { if (mesh.isSkinnedMesh) meshes.push(mesh) })
  const [base, bloom] = doc.materials
  const [clothes, growths] = doc.meshes[0].primitives
  const body = splitInfected(meshes[0])
  const primitives = [], materials = []
  const bits = [1, 2, 4, 8]
  function add(attributes, indices, material) {
    const slot = materials.push(material) - 1
    const id = append(Uint16Array.from(indices), 'SCALAR', 1)
    doc.bufferViews[doc.accessors[id].bufferView].target = 34963
    primitives.push({ attributes, indices: id, material: slot })
  }
  add(clothes.attributes, body.groups.get(0), base)
  for (const bit of bits) {
    const cloth = structuredClone(base)
    cloth.name = 'Workwear ' + bit
    cloth.pbrMetallicRoughness.roughnessFactor -= .006 * bit
    add(clothes.attributes, body.groups.get(bit), cloth)
  }
  for (const bit of bits) {
    const cap = body.caps.get(bit), attributes = {}
    for (const [key, name] of Object.entries({
      POSITION: 'position', NORMAL: 'normal', COLOR_0: 'color', JOINTS_0: 'skinIndex', WEIGHTS_0: 'skinWeight'
    })) {
      const attr = cap.attributes[name]
      const id = append(attr.array, 'VEC' + attr.itemSize, attr.itemSize)
      doc.bufferViews[doc.accessors[id].bufferView].target = 34962
      if (attr.normalized) doc.accessors[id].normalized = true
      if (name === 'position') {
        cap.computeBoundingBox()
        doc.accessors[id].min = cap.boundingBox.min.toArray()
        doc.accessors[id].max = cap.boundingBox.max.toArray()
      }
      attributes[key] = id
    }
    add(attributes, cap.index.array, {
      name: 'Exposed ' + bit, doubleSided: true,
      pbrMetallicRoughness: { roughnessFactor: .39 + .004 * bit, metallicFactor: 0 }
    })
  }
  if (growths) {
    const shell = splitInfected(meshes[1])
    // The web shader samples the growth's rest position. Supply a stable
    // oblique projection for Spawn, which omits COLOR_0 on stored models.
    // Both cut and intact surfaces reference the same UVs and indices.
    const position=meshes[1].geometry.attributes.position
    const uv=new Float32Array(position.count*2)
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
      uv[2*i]=.34+.62*x+.39*z
      uv[2*i+1]=.11+.63*(y-.8)-.21*z+.024*Math.sin(x*27)
    }
    const tex=append(uv,'VEC2',2)
    doc.bufferViews[doc.accessors[tex].bufferView].target=34962
    const attributes={...growths.attributes,TEXCOORD_0:tex}
    add(attributes, shell.groups.get(0), bloom)
    add(attributes, shell.groups.get(1), { ...bloom, name: 'Detached Bloom' })
  }
  doc.materials = materials
  doc.meshes[0].primitives = primitives
  return { geometry: meshes[0].geometry, torso: body.groups.get(0) }
}

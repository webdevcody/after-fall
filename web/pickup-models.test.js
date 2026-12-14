import assert from 'node:assert/strict'
import test from 'node:test'
import {Box3,Scene} from 'three'
import {cases} from '../shared/case-marks.js'
import {createPickups,updatePickupModel} from './pickup-models.js'

test('all cases sit on the floor, carry luminous labels, and support gear swaps',()=>{
  const scene=new Scene()
  const level={height:()=>.128,pickups:Object.keys(cases).map((type,i)=>({x:i,z:1,type,heading:0}))}
  const items=createPickups(scene,level)
  scene.updateMatrixWorld(true)
  const [target]=items
  for(const p of items){
    const [box,,gear]=p.model.children
    const {length,height,width,scale}=cases[p.type]
    const bounds=new Box3().setFromObject(box)
    assert.ok(Math.abs(bounds.min.y-.128)<1e-5,p.type+' floats')
    assert.equal(p.special,!!scale)
    assert.equal(p.displayType,p.type)
    assert.equal(box.children.length,2)
    const glyph=new Box3().setFromBufferAttribute(box.children[1].geometry.attributes.position)
    assert.ok(glyph.max.x>=.48*length&&glyph.max.y>=.47*height&&glyph.max.z>=.465*width)
    if(scale){
      const extents=new Box3().setFromObject(gear)
      assert.ok(Math.abs(extents.min.y-bounds.max.y)<.005,p.type+' misses lid')
      assert.ok(extents.max.x-extents.min.x<=length,p.type+' too long')
    }
    const previous=target.model
    target.type=p.type
    updatePickupModel(target)
    assert.equal(target.mesh.children.length,1)
    assert.equal(target.model.children[0].children[0].geometry,box.children[0].geometry)
    if(p!==target)assert.equal(previous.parent,null)
    const stable=target.model
    updatePickupModel(target)
    assert.equal(target.model,stable)
  }
})

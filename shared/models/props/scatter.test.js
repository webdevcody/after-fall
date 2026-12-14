import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Part,inventoryMaterials} from '../firstperson-models.js'
import {draw} from './scatter.js'

test('the scatter stain is repeatable and stays local to the foreground art',()=>{
  const palette=inventoryMaterials()
  const original=palette.timber
  const originalMap=original.map
  const foreground=new Part(palette),repeat=new Part(palette),pickup=new Part(palette)
  draw(foreground,true)
  draw(repeat,true)
  draw(pickup,false)

  // Timber changes must not bleed into the other props sharing the palette.
  assert.equal(palette.timber,original)
  assert.equal(original.map,originalMap)
  assert.equal(pickup.m,palette)
  assert.deepEqual([...pickup.buckets.keys()].sort(),['frame','trim'])
  assert.equal(foreground.m.steel,palette.steel)
  const finish=foreground.m.timber
  assert.notEqual(finish,original)
  assert.equal(finish.roughnessMap,finish.bumpMap)
  for(const key of ['map','bumpMap']){
    const {image}=finish[key]
    assert.equal(image.width,256)
    assert.equal(image.height,256)
    assert.notEqual(image,original[key].image)
    assert.deepEqual(image.data,repeat.m.timber[key].image.data)
    assert.notDeepEqual(image.data,original[key].image.data)
  }
})

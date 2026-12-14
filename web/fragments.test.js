import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Vector3 } from 'three'
import { rupture } from '../shared/rupture.js'
import { fragments,fragmentLimit } from './fragments.js'

test('repeated bursts reuse one bounded batch, touch terrain, then fully expire',()=>{
  const parent=new Group()
  const level={height:()=>.17,walls:[[-2,-1,2,-.7,3]]}
  let splashes=0
  const fx=fragments(parent,level,new Vector3(0,1,10),p=>{
    assert.ok(p.y>=.17)
    splashes++
  })
  const at=new Vector3(0,1.1,0), path=new Vector3(0,0,-1)
  const effect=rupture({weapon:'scatter',region:'waist',killed:true})
  const batch=parent.children[0]
  for(let i=0;i<50;i++)fx.burst(at,path,effect)
  fx.update(1/30)
  assert.equal(batch.count,fragmentLimit)
  const shape=batch.geometry.getAttribute('debrisShape')
  const styles=new Set(Array.from({length:batch.count},(_,i)=>shape.getX(i)))
  assert.deepEqual(styles,new Set([0,1,2]))
  assert.ok(batch.material.roughness>.9&&!batch.material.flatShading)
  for(let i=0;i<100;i++){
    fx.update(1/30)
    for(let j=0;j<batch.count;j++)assert.ok(batch.instanceMatrix.array[j*16+13]>=.17-1e-6)
  }
  assert.ok(splashes>0 && splashes<=fragmentLimit)
  assert.equal(batch.count,0)
  fx.burst(at,path,effect)
  fx.update(1/60)
  assert.equal(batch.count,effect.pieces)
  assert.equal(parent.children.length,1)
})

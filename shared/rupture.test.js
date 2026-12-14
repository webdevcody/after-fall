import {test} from 'node:test'
import assert from 'node:assert/strict'
import {rupture} from './rupture.js'

test('fatal breaks apply only to supported regions; survivors retain their targetable shape',()=>{
  for(const region of ['head','chest','waist'])for(const side of [-1,0,1]){
    const hit={region,side,weapon:'scatter'}
    assert.equal(rupture(hit).mask,0)
    const result=rupture({...hit,killed:true})
    if(region==='head')assert.equal(result.mask,16)
    else {
      assert.equal(result.mask&3,side===-1?1:side===1?2:3)
      assert.equal(!!(result.mask&64),region==='waist')
      assert.equal(!!(result.mask&16),!side)
    }
  }
  assert.equal(rupture({weapon:'ak',headshot:true,killed:true}).mask,16)
  assert.equal(rupture({weapon:'ak',region:'chest',killed:true}).mask,0)
})
test('both runtimes agree about lost sides and reduced motion preserves the silhouette',()=>{
  for(const [name,bit] of Object.entries({armL:1,armR:2,legL:4,legR:8})){
    const full=rupture({limb:name})
    assert.deepEqual(full,rupture({limb:bit}))
    assert.equal(full.side,name.endsWith('L')?-1:1)
    const reduced=rupture({limb:name,reduced:true})
    assert.equal(reduced.mask,bit)
    assert.ok(reduced.pieces>0&&reduced.pieces<full.pieces&&reduced.mist<full.mist)
  }
})

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Vector3} from 'three'
import {Part} from '../firstperson-models.js'
import {draw} from './ak.js'
import {mesh} from './ak.mesh.js'
import {sculpt} from './art.js'

test('the Blender paint groups retain their UVs, winding and unit corner normals',()=>{
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),n=new Vector3()
  for(const [name,shape] of Object.entries(mesh)){
    const part=new Part({})
    sculpt(part,true,'timber',0x886038,shape)
    const {position,normal,uv}=part.buckets.get('timber')[0].attributes
    assert.equal(uv.count,position.count,name)
    assert.ok(uv.array.every(Number.isFinite),name)
    for(let i=0;i<position.count;i+=3){
      a.fromBufferAttribute(position,i)
      b.fromBufferAttribute(position,i+1).sub(a)
      c.fromBufferAttribute(position,i+2).sub(a)
      b.cross(c).normalize()
      for(let j=i;j<i+3;j++){
        n.fromBufferAttribute(normal,j)
        assert.ok(Math.abs(n.length()-1)<1e-5,name)
        assert.ok(b.dot(n)>0,name+' has an inverted or collapsed triangle')
      }
    }
  }
})

test('the miniature keeps the color separation and silhouette without the camera extension',()=>{
  const bounds=[]
  for(const detail of [true,false]){
    const part=new Part({})
    draw(part,detail)
    const box=new Box3()
    let triangles=0
    for(const group of part.buckets.values())for(const geometry of group){
      const {color,position}=geometry.attributes
      assert.ok(color.array.every(Number.isFinite))
      box.union(new Box3().setFromBufferAttribute(position))
      triangles+=position.count/3
    }
    assert.ok(triangles<(detail?24000:800))
    if(!detail)assert.deepEqual(new Set(part.buckets.keys()),new Set(['frame','trim']))
    bounds.push(box)
  }
  const [foreground,miniature]=bounds
  assert.ok(Math.abs(foreground.min.z-miniature.min.z)<.01)
  assert.ok(foreground.max.z>miniature.max.z+4)
  assert.ok(miniature.min.y<foreground.min.y-3)
})

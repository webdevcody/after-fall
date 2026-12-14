import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {AnimationMixer,Group,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {createBodyPhysics} from './body-physics.js'

// Load production skeletons. JPEG decoding alone requires a browser.
const loader=new GLTFLoader().register(()=>({name:'NoTextures',loadTexture:async()=>null}))
const V=Vector3
const flat={height:()=>0,bounds:[-6,-6,6,6]}
async function fixture(kind) {
  const bytes=readFileSync(new URL('../../public/creatures/'+kind+'.glb',import.meta.url))
  const model=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
  return (level=flat,clip='idle',phase=.14)=>{
    const root=new Group(),bones={}
    root.add(clone(model.scene))
    root.traverse(node=>{if(node.isBone)bones[node.name]=node})
    const mutant=kind==='mutant',scale=mutant?1.116:1
    root.scale.set(scale*1.04,scale,scale)
    const actor={root,mutant,scale,id:3,gait:phase}
    const mixer=new AnimationMixer(root)
    const action=mixer.clipAction(model.animations.find(c=>c.name===clip)).play()
    const pose=()=>mixer.setTime(phase*action.getClip().duration)
    pose()
    const body=createBodyPhysics(actor,bones,level)
    const point=name=>bones[name].getWorldPosition(new V())
    return {
      body,bones,point,root,pose,
      hit(direction=new V(0,0,-1),killed=true,name='Head',impulse=1.25) {
        body.impact(point(name),direction,impulse,killed,name)
      },
      settle(fps=60) {
        for(let i=1;i<fps*3;i++) {
          if(body.update(1/fps))return i/fps
        }
        assert.fail('body did not settle')
      }
    }
  }
}

for(const kind of ['walker','mutant']) {
  const rig=await fixture(kind)
  test(kind+' preserves interrupted poses and takes momentum from the impact',()=>{
    const distances=[]
    for(const side of [-1,1]) {
      const a=rig(flat,'lunge',.45)
      const initial=a.point('HandR')
      const chest=a.point('Chest')
      a.hit(new V(side,0,0),true,'Chest')
      assert.ok(initial.distanceTo(a.point('HandR'))<1e-6)
      a.body.update(1/120)
      assert.ok(initial.distanceTo(a.point('HandR'))<.005)
      for(let i=0;i<14;i++)a.body.update(1/60)
      distances.push(a.point('Chest').x-chest.x)
      a.settle()
      assert.ok(a.point('Pelvis').y<.36)
      assert.ok(a.point('Head').y<.58)
      for(const bone of Object.values(a.bones))assert.ok(Math.abs(1-bone.quaternion.length())<.001)
    }
    assert.ok(distances[1]-distances[0]>.36)
  })
  test(kind+' transfers the animated approach velocity to the falling body',()=>{
    const translations=[]
    for(const sign of [-1,1]) {
      const a=rig(flat,'walk',.38)
      for(let i=-8;i<=0;i++){
        a.root.position.x=sign*i/45
        a.body.update(1/60)
      }
      a.hit()
      for(let i=0;i<15;i++)a.body.update(1/60)
      translations.push(a.point('Chest').x)
    }
    assert.ok(translations[1]-translations[0]>.18)
  })
  test(kind+' fixed-step solution sleeps without creeping and reuses its rig',()=>{
    const settleAt=fps=>{
      const a=rig()
      const rest=a.point('Head')
      a.hit()
      const time=a.settle(fps)
      assert.ok(time>.4&&time<2.9)
      const head=a.point('Head')
      for(let i=0;i<120;i++)assert.equal(a.body.update(1/60),true)
      assert.ok(head.distanceTo(a.point('Head'))<1e-7)
      a.body.reset()
      assert.ok(rest.distanceTo(a.point('Head'))<1e-6)
      a.root.position.x=2
      a.body.update(1/60)
      a.hit()
      a.settle(fps)
      assert.ok(head.clone().add(new V(2,0,0)).distanceTo(a.point('Head'))<.002)
      return head
    }
    assert.ok(settleAt(15).distanceTo(settleAt(120))<.002)
  })
  test(kind+' collides with the ground, a raised curb, a wall and a post',()=>{
    const height=(x,z)=>.12*x-.14*z
    const slope=rig({...flat,height})
    slope.hit()
    slope.settle()
    for(const bone of ['Pelvis','Head','ShinL','ShinR','FootL','FootR']) {
      const p=slope.point(bone)
      assert.ok(p.y>=height(p.x,p.z),bone+' below slope')
    }
    const edge=rig({...flat,height:(_,z)=>z<-.47?.128:0})
    edge.hit()
    edge.settle()
    const p=edge.point('Head')
    assert.ok(p.z<-.47 && p.y>.20)
    for(const solid of [{walls:[[-2,-1,2,-.54,2]]},{obstacles:[[0,-.91,.36,2]]}]) {
      const a=rig({...flat,...solid})
      a.hit()
      for(let i=0;i<180;i++) {
        a.body.update(1/60)
        for(const bone of ['Head','Chest','Pelvis']) {
          const p=a.point(bone)
          assert.ok(solid.walls?p.z>-.551:Math.hypot(p.x,p.z+.91)>.35,bone+' penetrated a solid')
        }
      }
    }
  })
  test(kind+' layered recoil follows the incoming direction and decays',()=>{
    const positions=[]
    for(const sign of [-1,1]) {
      const a=rig()
      const initial=a.point('Head')
      a.hit(new V(sign,0,0),false,'Chest')
      for(let i=0;i<4;i++){a.pose();a.body.update(1/60)}
      positions.push(a.point('Head').x)
      for(let i=0;i<60;i++){a.pose();a.body.update(1/60)}
      assert.ok(initial.distanceTo(a.point('Head'))<.001)
    }
    assert.ok(positions[1]-positions[0]>.07)
  })
}

test('an incomplete emergency rig keeps its fallback animation',()=>{
  assert.equal(createBodyPhysics({}, {},flat),null)
})

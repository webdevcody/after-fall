import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {slotLimit} from './infected-pool.js'
import {pointsForKill} from '../shared/director.js'
import {encounter} from './test-support/encounter.js'

const regions={
  armL:['LowerArmL','HandL',1], armR:['LowerArmR','HandR',2],
  legL:['ShinL','FootL',4], legR:['ShinR','FootR',8]
}
const point=(root,name)=>root.getObjectByName(name).getWorldPosition(new Vector3())
const middle=(root,[a,b])=>point(root,a).lerp(point(root,b),.5)
const face=root=>root.getObjectByName('Head').localToWorld(new Vector3(0,.08,0))

function fire({group,ctx,events},target) {
  const before=events.length
  ctx.camera.lookAt(target)
  assert.ok(group.attack('pistol'))
  const hits=events.slice(before).filter(e=>e.name==='hit')
  assert.equal(hits.length,1)
  return hits[0]
}

for(const kind of ['zombie','mutant']) {
  test(kind+' limb contacts follow both sides of the moving rig',async()=>{
    for(const [limb,region] of Object.entries(regions)) {
      const e=await encounter([[0,-6,kind]])
      const [root]=e.roots(), leg=limb.startsWith('leg')
      e.advance(.88)
      const hit=fire(e,middle(root,region))
      assert.equal(hit.limb,limb)
      assert.equal(hit.lost,region[2])
      assert.equal(hit.crawling,leg)
      assert.equal(hit.killed,false)
      assert.equal(hit.headshot,false)
      assert.equal(e.group.remaining(),1)
      assert.ok(!e.events.some(event=>event.name==='kill'))

      // The distal joint is still animated, but it must no longer block a ray.
      e.ctx.camera.lookAt(point(root,(leg?'Foot':'Fingers')+limb.at(-1)))
      assert.equal(e.group.attack('pistol'),false)
      e.advance(1)
      assert.ok(leg ? face(root).y<.8 : face(root).y>1.2)
      e.group.dispose()
    }
  })

  test(kind+' transitions to a moving crawl on a slope and can be shoved from an ankle grab',async()=>{
    const height=(x,z)=>.1*x+.08*Math.sin(z)
    for(const fps of [15,120]) {
      const e=await encounter([[0,-4.6,kind]],{height})
      const {group,ctx,advance,events}=e, [root]=e.roots()
      advance(.8,fps)
      assert.equal(fire(e,middle(root,regions.legL)).limb,'legL')
      assert.ok(face(root).y>1.3,'the fall must start from the current pose')
      advance(.88,fps)

      const start=root.position.clone(), hands=[[],[]], from=events.length
      for(let frame=0;frame<2*fps;frame++) {
        group.update(1/fps)
        const head=face(root)
        assert.ok(head.y-height(head.x,head.z)<.8)
        for(const name of ['HandL','HandR','FootR','ShinR']) {
          const p=point(root,name)
          assert.ok(p.y>height(p.x,p.z),name+' passed below the ground')
        }
        hands[0].push(root.worldToLocal(point(root,'HandL')).z)
        hands[1].push(root.worldToLocal(point(root,'HandR')).z)
      }
      const travel=start.distanceTo(root.position)
      assert.ok(travel>.4 && travel<1.7,'must advance at crawling speed')
      for(const z of hands)assert.ok(Math.max(...z)-Math.min(...z)>.2,'arm stopped pulling')
      assert.ok(!events.slice(from).some(e=>e.name==='enemyStep'))

      e.untilGrab(fps)
      assert.equal(ctx.state.lowGrab,true)
      assert.ok(group.grabFocus().y<.9)
      assert.equal(group.attack('knife'),false)
      const contact=group.grabber().clone()
      assert.ok(group.shove())
      assert.equal(group.shove(),false)
      assert.equal(ctx.state.lowGrab,false)
      assert.equal(ctx.state.grabbed,false)
      assert.equal(group.grabFocus(),null)
      advance(.65,fps)
      assert.ok(contact.distanceTo(group.nearest())>1.6)
      assert.ok(face(root).y<.8)
      assert.equal(ctx.state.health,100)
      group.dispose()
    }
  })
}

test('multiple losses persist through a crawl and award one kill on the final hit',async()=>{
  const e=await encounter([[0,-9,'mutant']]), [root]=e.roots()
  const {ctx,group,events}=e
  let lost=0
  for(const limb of ['armR','armL','legL','legR']) {
    e.advance(.9)
    // Move behind the crawler so the trailing leg is not masked by the head.
    if(limb==='legR')ctx.camera.position.z=root.position.z-3
    const region=regions[limb], hit=fire(e,middle(root,region))
    lost|=region[2]
    assert.equal(hit.limb,limb)
    assert.equal(hit.lost,lost)
    assert.equal(hit.crawling,!!(lost&12))
    assert.equal(hit.killed,false)
    assert.equal(group.remaining(),1)
  }
  ctx.camera.position.z=0
  e.advance(1)
  assert.ok(!events.some(e=>e.name==='kill'))
  const hit=fire(e,face(root))
  assert.ok(hit.headshot && hit.killed && hit.crawling)
  assert.equal(hit.lost,15)
  assert.equal(group.attack('pistol'),false)
  assert.equal(group.remaining(),0)
  e.advance(10)
  const kills=events.filter(e=>e.name==='kill')
  assert.equal(kills.length,1)
  assert.equal(pointsForKill(kills[0],kills[0].weapon),225)
  group.dispose()
})

test('a crawler only shields the lower part of a standing target',async()=>{
  const e=await encounter([[0,-4.4,'zombie'],[0,-8,'mutant']])
  const [front,rear]=e.roots().sort((a,b)=>b.position.z-a.position.z)
  e.advance(.8)
  assert.ok(fire(e,middle(front,regions.legR)).crawling)
  e.advance(.98)
  const high=fire(e,point(rear,'Chest'))
  assert.equal(high.kind,'mutant')
  assert.equal(high.lost,0)
  assert.equal(high.headshot,false)
  // Align both targets on a single ray at eye level. The same shot should
  // reach the rear actor's boot only after the crawler dies.
  const boot=point(rear,'FootL'), head=face(front)
  e.ctx.camera.position.lerpVectors(boot,head,(1.57-boot.y)/(head.y-boot.y))
  const low=fire(e,boot)
  assert.equal(low.kind,'zombie')
  assert.ok(low.crawling && low.headshot && low.killed)
  assert.equal(e.group.remaining(),1)
  assert.ok(e.group.nearest().equals(rear.position))
  const through=fire(e,boot)
  assert.equal(through.kind,'mutant')
  assert.equal(through.limb,'legL')
  e.group.dispose()
})

test('damaged crawlers are never recycled alive and retired rigs return upright',async()=>{
  const e=await encounter([[0,-26,'zombie']]), [root]=e.roots()
  assert.ok(fire(e,middle(root,regions.legL)).crawling)
  e.ctx.camera.lookAt(0,1,1)
  e.advance(4)
  assert.equal(e.group.recycle(0,8,'zombie'),false)
  assert.ok(fire(e,face(root)).killed)
  e.advance(10)
  assert.equal(e.roots().length,0)
  assert.ok(e.group.spawn(0,-5,'zombie'))
  assert.equal(e.roots()[0],root)
  assert.ok(face(root).y>1.3)
  assert.equal(fire(e,middle(root,regions.legL)).lost,4)
  e.group.dispose()
})

test('saturated pools reset hit regions and crawling state before the next spawn',async()=>{
  const e=await encounter(), seen=new Set()
  const {group,events}=e
  // Force the oldest bodies to be reused before their nine-second lifetime expires.
  const total=slotLimit+8
  for(let i=0;i<total;i++) {
    assert.ok(group.spawn(0,-6,'zombie'))
    const active=group.nearest()
    const root=e.roots().find(r=>r.position===active)
    assert.ok(face(root).y>1.3)
    assert.ok(root.getObjectByName('ShinL').visible)
    const reused=seen.has(root)
    if(reused) {
      const arm=fire(e,middle(root,regions.armR))
      assert.equal(arm.crawling,false)
      assert.equal(arm.lost,2)
    }
    seen.add(root)
    const hit=fire(e,middle(root,regions.legL))
    assert.equal(hit.lost,reused ? 6 : 4)
    assert.ok(hit.crawling && !hit.killed)
    assert.ok(fire(e,face(root)).killed)
    group.update(1/30)
  }
  assert.ok(seen.size<=slotLimit,'expected the same rig to be reused before corpse expiry')
  assert.equal(events.filter(e=>e.name==='kill').length,total)
  assert.equal(group.remaining(),0)
  group.dispose()
})

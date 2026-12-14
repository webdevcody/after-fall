import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Group,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {advanceWalk,impactPhase,motionDriver} from './infected-motion.js'

// Exercise the actual rigs, including their authored keyframes, in Node.
// Texture decoding is the only browser feature these tests do not need.
const loader=new GLTFLoader().register(()=>({name:'NoTextures',loadTexture:()=>Promise.resolve(null)}))
async function rig(kind) {
  const b=readFileSync(new URL('../../public/creatures/'+kind+'.glb',import.meta.url))
  const model=await loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')
  return (id,height=()=>0)=>{
    const root=new Group(),bones={},mutant=kind==='mutant',scale=mutant ? 1.116 : 1
    root.add(clone(model.scene))
    root.traverse(node=>{bones[node.name]=node})
    root.scale.setScalar(scale)
    const actor={root,mutant,id,scale,gait:.136,turnLead:0,turnRate:0,
      sequence:0,action:'idle',elapsed:0,duration:1}
    return {
      actor,
      pose:motionDriver(actor,bones,model.animations,height),
      point:name=>bones[name].getWorldPosition(new Vector3()),
      action(name,duration=1) {
        actor.sequence++
        actor.action=name
        actor.duration=duration
        actor.elapsed=0
      }
    }
  }
}

for(const kind of ['walker','mutant']) {
  const build=await rig(kind)

  test(kind+' plants its feet over a changing grade at low and high frame rates',()=>{
    for(const fps of [15,60,120]) for(const id of [0,1]) {
      const height=(x,z)=>.1*x+.23*Math.sin(z)
      const {actor,pose,point,action}=build(id,height)
      const dt=1/fps, speed=actor.mutant ? 1.42 : .86
      pose(dt)
      action('walk')
      const marks=[null,null]
      let steps=0,checked=0
      for(let frame=0;frame<5*fps;frame++) {
        const p=actor.root.position
        p.z+=speed*dt
        p.y=height(p.x,p.z)
        if(advanceWalk(actor,speed*dt)) steps++
        pose(dt)
        for(let i=0;i<2;i++) {
          const phase=(actor.gait+i*.5)%1
          if(frame<fps*.5 || phase<.075 || phase>.41) { marks[i]=null; continue }
          const foot=point(i ? 'FootR':'FootL')
          if(!marks[i]) { marks[i]=foot; continue }
          assert.ok(foot.distanceTo(marks[i])<.012,'stance drifted over 12 mm')
          assert.ok(Math.abs(foot.y-height(foot.x,foot.z)-.103*actor.scale)<.01)
          checked++
        }
      }
      const stride=(actor.mutant ? 1.322 : 1.082)*actor.scale
      assert.equal(steps,Math.floor(2*(.136+5*speed/stride)))
      assert.ok(checked>fps)
    }
  })

  test(kind+' reaches across the camera on contact and carries the swing through',()=>{
    for(const styleName of ['swipeL','swipeR','maul']) {
      const {actor,pose,point,action}=build(0)
      const strikeSide=styleName==='swipeR' ? -1 : 1
      Object.assign(actor,{styleName,strikeSide,swipe:true,eyeHeight:1.51,distance:1.05,profile:{contact:.33}})
      pose(.03)
      action('lunge',.81)
      const samples=[]
      for(let frame=1;frame<=45;frame++) {
        actor.elapsed=frame*.01
        pose(.01)
        if([20,33,45].includes(frame))samples.push(point(strikeSide<0?'HandR':'HandL').divideScalar(actor.scale))
      }
      const [windup,contact,finish]=samples
      if(styleName==='maul') {
        assert.ok(windup.y-finish.y>.6 && contact.z>.65)
      } else {
        assert.ok(windup.x*strikeSide>.44 && finish.x*strikeSide<-.25)
        assert.ok(Math.abs(contact.x)<.18 && contact.z>.8)
      }
    }
  })

  test(kind+' settles on both feet after an abrupt stop and pivot',()=>{
    for(const id of [0,1]) {
      const {actor,pose,point,action}=build(id)
      action('walk')
      actor.gait=.431
      pose(1/60)
      action('idle')
      const at=actor.gait
      for(let i=0;i<120;i++) {
        if(i<60) actor.root.rotation.y+=Math.PI/60
        pose(1/60)
      }
      assert.equal(actor.gait,at)
      for(const name of ['FootL','FootR']) {
        const p=point(name)
        assert.ok(Math.abs(p.y-.103*actor.scale)<.012)
        for(let i=0;i<20;i++)pose(1/60)
        assert.ok(p.distanceTo(point(name))<.01)
      }
    }
  })

  test(kind+' swings at the damage phase, absorbs an interruption and falls to rest',()=>{
    for(const id of [0,1]) for(const fps of [15,60]) {
      const {actor,pose,point,action}=build(id)
      const dt=1/fps
      action('lunge')
      actor.elapsed=impactPhase
      pose(dt)
      const reach=['HandL','HandR'].map(point).sort((a,b)=>b.z-a.z)[0]
      assert.ok(reach.z>.85*actor.scale && Math.abs(reach.x)<.16)
      action('hit',actor.mutant ? .31 : .37)
      let left=point('HandL'),right=point('HandR')
      while(actor.elapsed<.21) {
        actor.elapsed+=dt
        pose(dt)
        const l=point('HandL'),r=point('HandR')
        assert.ok(Math.max(left.distanceTo(l),right.distanceTo(r))<15*dt,'arm snapped on interruption')
        left=l;right=r
      }
      action('fall',1.14)
      for(let i=0;i<fps*1.2;i++) {actor.elapsed+=dt;pose(dt)}
      const dead=point('Head')
      assert.ok(dead.y<.5 && dead.z< -1)
      actor.elapsed+=dt
      pose(dt)
      assert.ok(dead.distanceTo(point('Head'))<1e-6)
    }
  })
}

for(const kind of ['walker','mutant']) {
  const build=await rig(kind)
  test(kind+' reaches both shoulders, holds the grip and recovers on a backward step',()=>{
    const {actor,pose,point,action}=build(0)
    const {scale}=actor
    actor.distance=1.03
    actor.eyeHeight=1.57/scale
    actor.generation=1
    const dt=1/60
    pose(dt)
    action('lunge')
    for(let i=1;i<=27;i++) {actor.elapsed=i*dt;pose(dt)}
    action('grab')
    for(let i=1;i<90;i++) {
      actor.elapsed=i*dt
      pose(dt)
      const l=point('HandL'),r=point('HandR')
      assert.ok(l.x>.1 && r.x<-.1)
      assert.ok(Math.min(l.z,r.z)>.56*scale)
      assert.ok(Math.max(l.z,r.z)<.87*scale,'hands passed through the camera')
      assert.ok(Math.abs(point('Head').y-1.5)<.25)
      if(actor.elapsed>.48)for(const foot of ['FootL','FootR'])
        assert.ok(Math.abs(point(foot).y-.103*scale)<.012,'boot not planted in a braced hold')
    }
    action('shove',.97)
    for(let i=1;i<60;i++) {
      actor.elapsed=i*dt
      if(i<=30)advanceWalk(actor,-.055)
      pose(dt)
      assert.ok(Number.isFinite(point('HandL').z+point('FootL').y))
    }
    assert.ok(Math.abs(point('Head').x)<.2*scale)
    assert.ok(point('HandL').z<.63*scale)
  })
}

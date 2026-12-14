import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {Box3,Ray,Triangle,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {height} from '../../shared/arena/town/road.js'
import {rooftopSites} from '../../shared/arena/town/rooftops.js'
import {advanceLeap,beginLeap,flightPoint,landingPlan,leapTiming,roofEntries,roofVisible} from '../../shared/leaper.js'
import {move,visible} from '../../shared/navigation.js'
import {pursuit} from '../../shared/pursuit.js'

const file=name=>readFileSync(new URL(name,import.meta.url))
const level={...JSON.parse(file('layout.json')),height}
const v=(x,y,z)=>new Vector3(x,y,z)
const up=v(0,1,0)
const street=(x,z)=>v(x,height(x,z),z)
// Each player is on a real approach, including the opening camera and the
// intersection where a player can be surprised from either side of the road.
const lanes=[[0,0],level.spawn,[-.22,-9.61],[0,0],[-14.04,22.21],[1.061,-17.206]]

test('browser and native ledges agree and all climb starts are reachable',()=>{
  assert.deepEqual(level.rooftops,rooftopSites(height))
  assert.equal(level.rooftops.length,lanes.length)
  const steer=pursuit(level)
  for(const {base} of level.rooftops){
    const goal=v(...base)
    assert.deepEqual(move(level,goal.clone(),0,0,.34),goal)
    for(const start of level.spawnPoints){
      const actor=street(...start),step=v()
      const arrived=()=>Math.hypot(actor.x-goal.x,actor.z-goal.z)<.78
      for(let tick=0;tick<1150&&!arrived();tick++){
        steer(actor,goal,step)
        step.sub(actor).setY(0).setLength(.086)
        move(level,actor,step.x,step.z,.298)
      }
      assert.ok(arrived(),'No route from '+start+' to '+base)
    }
  }
})

// The shipped GLB is generated from createTown. Probe the actual triangles,
// including decorative overhangs that never enter street navigation.
async function geometry(bounds){
  const bytes=file('town.glb')
  const loader=new GLTFLoader().register(()=>({name:'NoTextures',loadTexture:async()=>null}))
  const {scene}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
  scene.updateMatrixWorld(true)
  const regions=bounds.map(bounds=>({bounds,faces:[]}))
  const face=new Triangle(),box=new Box3()
  scene.traverse(mesh=>{
    if(!mesh.isMesh)return
    const {index,attributes:{position}}=mesh.geometry
    const at=i=>index?index.getX(i):i
    for(let i=0;i<(index?.count??position.count);i+=3){
      face.setFromAttributeAndIndices(position,at(i),at(i+1),at(i+2))
      const vertices=[face.a,face.b,face.c]
      for(const p of vertices)p.applyMatrix4(mesh.matrixWorld)
      box.setFromPoints(vertices)
      for(const region of regions)if(region.bounds.intersectsBox(box))region.faces.push(face.clone())
    }
  })
  return regions.map(region=>region.faces)
}

function hitDistance(faces,from,to){
  const ray=new Ray(from,to.clone().sub(from).normalize()),hit=v()
  let distance=Infinity
  for(const {a,b,c} of faces){
    if(ray.intersectTriangle(a,b,c,false,hit))distance=Math.min(distance,hit.distanceTo(from))
  }
  return distance
}

function occupied(faces,p,radius,heel,head){
  const box=new Box3(v(p.x-radius,p.y+heel,p.z-radius),v(p.x+radius,p.y+head,p.z+radius))
  return faces.some(face=>box.intersectsTriangle(face))
}

test('each rendered wall supports the climb, exposes its watcher and clears the entire pounce',async()=>{
  const geometryByRoof=await geometry(level.rooftops.map(({edge},i)=>
    new Box3().setFromPoints([v(...edge),street(...lanes[i])]).expandByVector(v(1,3,1))))
  for(const [i,roof] of level.rooftops.entries()){
    const faces=geometryByRoof[i]
    const player=street(...lanes[i]),eye=player.clone().addScaledVector(up,1.57)
    const [nx,nz]=roof.normal,normal=v(nx,0,nz),side=v(-nz,0,nx)
    const edge=v(...roof.edge),base=v(...roof.base),lip=v(...roof.lip)
    const fail=message=>'Roof '+i+' at '+roof.lip+' — '+message
    const support=p=>hitDistance(faces,p.clone().addScaledVector(up,.5),p)-.5
    assert.ok(Math.abs(support(base))<.005,fail('floating start'))
    assert.ok(Math.abs(support(edge))<.005,fail('floating perch'))
    for(const d of [-.15,.15])assert.ok(Math.abs(support(edge.clone().addScaledVector(side,d)))<.05,fail('narrow perch'))
    const grip=lip.clone().addScaledVector(up,-.08)
    assert.ok(Math.abs(hitDistance(faces,grip.clone().add(normal),grip)-1)<.01,fail('no lip'))
    const chest=base.clone().add(up)
    assert.ok(hitDistance(faces,chest,chest.clone().sub(normal))<.7,fail('out of reach'))
    assert.ok(roofEntries(level,[player]).includes(roof),fail('cannot start'))
    for(let step=0;step<=40;step++){
      const p=v(),leap=beginLeap(roof)
      advanceLeap(level,leap,leapTiming.climb*(step/40),p,[])
      assert.ok(!occupied(faces,p,.17,.15,1.14),fail('climb blocked at '+step))
      if(step%4===0){
        // One thin branch may cross a moving figure, but the torso must
        // remain readable both in the rendered level and in the simulation.
        const exposed=[.54,.76,1.03].filter(y=>{
          const body=p.clone().addScaledVector(up,y)
          return (visible(level,eye,body)||roofVisible(level,roof,eye,body)) &&
            hitDistance(faces,eye,body)>eye.distanceTo(body)
        })
        assert.ok(exposed.length>=2,fail('occluded climb at '+step))
      }
    }
    const end=landingPlan(level,roof,player)
    assert.ok(end,fail('blocked ambush'))
    assert.ok(Math.abs(support(v(end.x,end.y,end.z)))<.02,fail('unsupported landing'))
    for(let step=0;step<=32;step++){
      const p=flightPoint(roof,end,step/32)
      assert.ok(!occupied(faces,p,.25,.11,1.44),fail('flight blocked at '+step))
    }
  }
})

test('a raised checkpoint placard blocks the unsafe arc but leaves a neighboring lane open',()=>{
  const roof=level.rooftops[5],target=street(2.418,-17.169)
  assert.ok(landingPlan(level,{...roof,corridor:[]},target))
  assert.equal(landingPlan(level,roof,target),null)
  assert.ok(landingPlan(level,roof,street(...lanes[5])))
})


test('the chapel keeps the camera outside its siding, sills and boards without closing the lane',async()=>{
  const [faces]=await geometry([new Box3(v(6.8,.55,-17.2),v(9.25,2.7,-8.78))])
  const radius=.22
  // Walk into the chapel from the road. Probe from outside the wall so
  // a camera inside the boards cannot accidentally pass a forward ray test.
  for(const z of [-17.09,-16.625,-16.15506,-16.113,-15.672,-14.861,-14.08,-13.38,-12.65,-11.277,-10.308,-9.452,-8.87]){
    const p=move(level,street(6.42,z),4.5,0,radius)
    assert.ok(Math.abs(p.z-z)<.001,'unexpected lateral push at '+z)
    let clearance=Infinity
    for(const y of [.66,1.04,1.31,1.57,1.698,1.927,2.06,2.266,2.52]){
      const gap=hitDistance(faces,v(6.4,y,z),v(9.25,y,z))+6.4-p.x
      clearance=Math.min(clearance,gap)
    }
    assert.ok(clearance>=radius-.001,'camera clips trim at '+z)
    assert.ok(clearance<radius+.08,'excessive collision margin at '+z)
  }
  const end=move(level,street(6.58,-18.05),0,9.2,radius)
  assert.ok(Math.abs(end.x-6.58)<.001&&Math.abs(end.z+8.85)<.001,'chapel lane obstructed')
})

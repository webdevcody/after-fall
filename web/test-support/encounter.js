import assert from 'node:assert/strict'
import * as T from 'three'
import {createSurvivors} from '../survivors.js'
import {move,visible} from '../../shared/navigation.js'

export async function encounter(spawns=[],world={}) {
  const events=[],camera=new T.PerspectiveCamera(68,1,.04,55)
  const level={spawns:[],spawn:[0,0,0],height:()=>0,bounds:[-40,-40,40,40],obstacles:[],walls:[],...world}
  const ctx={
    camera,scene:new T.Scene(),zone:1,state:{mode:'playing',health:100,wave:1,waveProgress:0},
    level,visible:(a,b)=>visible(level,a,b),
    emit(name,data) {events.push({name,...data})},
    damage(amount) {ctx.state.health=Math.max(0,ctx.state.health-amount)},
    move:(p,x,z,r)=>move(level,p,x,z,r)
  }
  const group=createSurvivors(ctx)
  await group.ready
  // Stage the close encounters before bringing the camera into the crowd.
  camera.position.set(33,1.57,33)
  for(const args of spawns) assert.ok(group.spawn(...args))
  camera.position.set(0,1.57,0)
  function advance(seconds,fps=60) {
    for(let k=0;k<Math.round(seconds*fps);k++)group.update(1/fps)
  }
  function untilGrab(fps=60) {
    for(let i=0;i<fps*9 && !ctx.state.grabbed;i++)group.update(1/fps)
    assert.ok(ctx.state.grabbed)
  }
  const roots=()=>ctx.scene.getObjectByName('Infected').children.filter(o=>o.isGroup && o.visible)
  return {group,ctx,events,advance,untilGrab,roots}
}

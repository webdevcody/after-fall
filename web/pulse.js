import * as T from 'three'
import {shock} from '../shared/threats.js'

// A loose collar of amber cracks shows the danger radius before the impact.
// One dynamic strip follows the pavement, including the top of the curb.
export function createPulse(group,level) {
  const segments=96,positions=new T.BufferAttribute(new Float32Array(segments*12),3)
  const geom=new T.BufferGeometry(),indices=[]
  for(let i=0;i<segments;i++) {
    const j=i*4
    indices.push(j,j+1,j+2,j+2,j+1,j+3)
  }
  geom.setIndex(indices)
  geom.setAttribute('position',positions)
  positions.setUsage(T.DynamicDrawUsage)
  const mat=new T.MeshBasicMaterial({
    color:0xef962b,side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  })
  const ring=new T.Mesh(geom,mat)
  ring.visible=false
  ring.frustumCulled=false
  ring.name='Shock warning'
  group.add(ring)
  function update(actors) {
    const boss=actors.find(a=>a.hp>0 && a.role==='boss' && a.action==='lunge' && a.styleName==='shock')
    ring.visible=!!boss && boss.elapsed<shock.contact+.33
    if(!ring.visible)return
    const t=boss.elapsed/shock.contact
    const hit=Math.max(0,t-1)
    const blink=.5+.5*Math.sin(Math.min(1,t)*11)
    const width=.021+.017*blink+.13*hit
    mat.opacity=t<1?.19+.28*t+.09*blink:.68*(1-hit*2.73)
    const p=boss.position
    for(let i=0;i<segments;i++) {
      const salt=.045*Math.sin(i*9.1)
      for(let j=0;j<4;j++) {
        const a=(i+(j>1?.82:0))*Math.PI*2/segments
        const r=shock.radius+salt+hit*.74+(j%2-.5)*width
        const x=p.x+r*Math.sin(a),z=p.z+r*Math.cos(a)
        positions.setXYZ(i*4+j,x,level.height(x,z)+.022,z)
      }
    }
    positions.needsUpdate=true
  }
  return {update,dispose(){ring.removeFromParent();geom.dispose();mat.dispose()}}
}

import {BufferGeometry, Vector3} from 'three'
import {capGeometry} from '../shared/actors/infected-segments.js'

// Slice the existing weighted triangles in bind space. The cap inherits
// skin weights along its torn perimeter and follows the physical fall.
export function fracture(mesh, zone, side) {
  const g=mesh.geometry
  const {position:p,skinIndex}=g.attributes
  const skin=mesh.skeleton
  const names=skin.bones.map(b=>b.name)
  const joint=name=>names.indexOf(name)
  const at=name=>new Vector3().setFromMatrixPosition(skin.boneInverses[joint(name)].clone().invert())
  const head=zone==='head',waist=zone==='waist'
  const up=head||!side
  const anchor=head?'Neck':waist?'Spine':'Chest'
  const axis=up?new Vector3(0,1,0):new Vector3(-side,waist?.22:.53,0).normalize()
  const origin=at(anchor)
  origin.y+=head?.032:waist?.022:.059
  if(!up)origin.x-=side*(waist?.088:.099)
  const growth=mesh.material.name==='Bloom'
  const arm=names.map(name=>/Arm|Hand|Fingers/.test(name)?name.endsWith('L')?-1:1:0)
  const remove=new Uint8Array(p.count)
  for(let i=0;i<p.count;i++){
    const j=skinIndex.getX(i),name=names[j]
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const ripple=.015*Math.sin(x*71+y*23+z*39)+.009*Math.cos(z*89-y*15)
    const d=(x-origin.x)*axis.x+(y-origin.y)*axis.y+ripple
    if(arm[j])remove[i]=!head&&(up||side===arm[j])
    else if(/Thigh|Shin|Foot/.test(name))remove[i]=0
    else if(/Head|Neck|Jaw/.test(name)&&!up)remove[i]=0
    else if(growth)remove[i]=head?/Head|Jaw/.test(name):up?name!=='Pelvis'&&(!waist?name!=='Spine':true):d>0
    else remove[i]=d>0
  }
  const index=g.index.array,kept=[],seams=[],pending=new Map()
  // Join duplicate UV vertices before finding the boundary. Only mixed
  // edges touch the cut, so the map stays small on high-detail skins.
  function edge(a,b,discard){
    if(growth||remove[a]===remove[b])return
    const key=i=>p.getX(i)+','+p.getY(i)+','+p.getZ(i)
    const id=remove[a]?key(a)+'/'+key(b):key(b)+'/'+key(a)
    if(pending.has(id)){
      if(pending.get(id)!==discard)seams.push([a,b])
      pending.delete(id)
    }else pending.set(id,discard)
  }
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2]
    const sum=remove[a]+remove[b]+remove[c]
    if(sum<2)kept.push(a,b,c)
    if(sum===1||sum===2){
      edge(a,b,sum>1);edge(b,c,sum>1);edge(c,a,sum>1)
    }
  }
  const geometry=new BufferGeometry()
  for(const [key,attr] of Object.entries(g.attributes))geometry.setAttribute(key,attr)
  geometry.setIndex(kept)
  return {geometry,cap:seams.length?capGeometry(g,joint(anchor),axis,seams):null}
}

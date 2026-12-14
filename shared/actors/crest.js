import {BufferGeometry,Float32BufferAttribute,Uint8BufferAttribute,Vector3} from 'three'

// One skinned carapace for the large mutant in both renderers. The first
// UV channel measures growth from the root, the second marks warm fissures.
export function crestGeometry(rig) {
  const chest=rig.indexOf('Chest')
  if(chest<0)throw Error('Missing upper spine')
  const pos=[],uv=[],weights=[],joints=[],indices=[]
  const p=new Vector3(),tangent=new Vector3(),axis=new Vector3(),other=new Vector3()
  const z=new Vector3(0,0,1),y=new Vector3(0,1,0)
  const {sin,cos,PI}=Math
  function plate(base,control,tip,width,depth,glow=false) {
    const first=pos.length/3,n=glow?9:12,h=glow?6:9
    const a=new Vector3(...base),b=new Vector3(...control),c=new Vector3(...tip)
    const phase=first*2.373
    const ref=Math.abs(c.clone().sub(a).normalize().z)>.83?y:z
    for(let j=0;j<=h;j++) {
      const v=j/h,u=1-v
      p.copy(a).multiplyScalar(u*u).addScaledVector(b,2*v*u).addScaledVector(c,v*v)
      tangent.copy(b).multiplyScalar(u-v).addScaledVector(a,-u).addScaledVector(c,v).normalize()
      axis.crossVectors(tangent,ref).normalize()
      other.crossVectors(tangent,axis)
      const radius=glow ? .025+sin(PI*v)**.68 : (.045+u**.83)*(.63+.68*sin(v*PI))
      for(let i=0;i<n;i++) {
        const angle=i*PI*2/n+.27*v
        const ridges=sin(3*angle+v+phase)+.52*sin(4*angle+phase)
        const d=radius*(1+.083*ridges+.034*sin(18*v+phase))
        const x=width*d*sin(angle),w=depth*d*cos(angle)
        pos.push(p.x+x*axis.x+w*other.x,p.y+x*axis.y+w*other.y,p.z+x*axis.z+w*other.z)
        uv.push(v,glow?.79+.11*ridges:.085+.055*ridges)
        weights.push(255,0,0,0)
        joints.push(chest,0,0,0)
        if(!j)continue
        const m=first+(j-1)*n+i,l=first+(j-1)*n+(i+1)%n
        indices.push(m,m+n,l,l,m+n,l+n)
      }
    }
  }
  for(const side of [-1,1]) {
    for(let i=0;i<6;i++) {
      const left=side===1
      const x=side*(.068+i*.037),z=-.166+i*.043
      const height=1.92-.065*i+.053*sin(i*3.32+side*2)+(left?.052:-.025)
      // A torn, fan-shaped mantle rises from behind the actual shoulders.
      plate([x,1.295,z],[x+side*.094,1.53+.037*sin(i*2.4),z-.07],
        [x+side*(.126+.021*i),height,z-.125+.065*cos(i*3.63)],
        .113-.007*i,.078)
    }
    for(let i=0;i<4;i++) {
      const top=1.425-i*.092
      plate([side*.183,top,.074],[side*.137,top-.037,.234],[side*.018,top-.09,.194],.046,.062)
      plate([side*.137,top-.016,.128],[side*.12,top-.087,.215],
        [side*.043,top-.097,.202],.022,.026,true)
    }
    for(let i=0;i<5;i++) {
      const x=side*(.13+i*.034),h=1.437+.051*sin(i*2.19+side)
      plate([x,h-.081,.042],[x,h,.128],[x+side*.054,h+.054,.16],.034,.042,true)
    }
  }
  const g=new BufferGeometry()
  g.setIndex(indices)
  g.setAttribute('position',new Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new Float32BufferAttribute(uv,2))
  g.setAttribute('skinIndex',new Uint8BufferAttribute(joints,4))
  g.setAttribute('skinWeight',new Uint8BufferAttribute(weights,4,true))
  g.computeVertexNormals()
  g.computeBoundingBox()
  return g
}

import * as T from 'three'

const {sin,cos,PI}=Math
const V=T.Vector3
const radial=a=>new V(cos(a),0,sin(a))

// A shared indexed mesh for procedurally curved fern leaves.
class Shape {
  vertices=[]
  indices=[]
  colors=[]
  uv=[]
  point(p,u,v,c){
    this.vertices.push(p.x,p.y,p.z)
    this.colors.push(...c)
    this.uv.push(u,v)
  }
  leaf(path,axis,widths,atlas,shade,fold){
    for(let i=0;i<path.length;i++){
      const t=i/(path.length-1)
      for(let k=-1;k<=1;k++){
        const p=path[i].clone().addScaledVector(axis,k*widths[i])
        p.y-=Math.abs(k)*widths[i]*fold
        const [x,y,w,h]=atlas
        const v=this.vertices.length/3
        this.point(p,(x+w*(k+1)*.5)/280,1-(y+h*(1-t))/280,shade.map(c=>c*(.5+.65*t)))
        if(i&&k>-1)this.indices.push(v-4,v-3,v,v-4,v,v-1)
      }
    }
  }
  build(){
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(this.vertices,3))
    geometry.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    geometry.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    return geometry
  }
}

export async function foliage(loader,name){
  const [map,alphaMap]=await Promise.all(['diff_1k.jpg','alpha_1k.png'].map(file=>loader.loadAsync('./'+name+'_'+file)))
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=alphaMap.anisotropy=4
  return new T.MeshLambertMaterial({map,alphaMap,alphaTest:.32,side:T.DoubleSide,vertexColors:true})
}

export function fern(r){
  const fronds=new Shape()
  for(let j=0;j<11;j++){
    const angle=j*2.4+r(-.3,.3),d=radial(angle)
    const h=r(.56,.87),reach=r(.38,.84),bend=reach*.76
    const path=[],widths=[]
    for(let i=0;i<=6;i++){
      const t=i/6
      path.push(d.clone().multiplyScalar(reach*t*t).setY(h*t*(1.88-t*(.82+bend))))
      widths.push(.089+.023*sin(t*PI))
    }
    const axis=radial(angle+PI*.5)
    axis.y=r(-.36,.36)
    const shade=r(.7,1.35)
    fronds.leaf(path,axis,widths,j%2?[22,29,46,238]:[86,6,43,211],[shade*.94,shade*1.29,shade*.8],.32)
  }
  return fronds.build()
}

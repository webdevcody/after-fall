// Only shortlist the walls and props a falling body can reach. Coordinates
// match level.height and the walkable solids used by navigation.
import {MathUtils} from 'three'

const {clamp}=MathUtils
const {max,min,abs,sqrt}=Math

export function bodyContacts(level) {
  const bounds=level.bounds??[-Infinity,-Infinity,Infinity,Infinity]
  const boxes=[],columns=[]
  const floor=level.height

  function prepare(x,z) {
    boxes.length=columns.length=0
    for(const b of level.walls??[]) {
      if(x<b[0]-4||x>b[2]+4||z<b[1]-4||z>b[3]+4)continue
      boxes.push(b)
    }
    for(const c of level.obstacles??[]) {
      if(abs(c[0]-x)<c[2]+4&&abs(c[1]-z)<c[2]+4)columns.push(c)
    }
  }

  // Project a sphere to the nearest admissible point. Tops are supports:
  // an arm can land on a low barrier instead of snapping over its edge.
  function solve(p) {
    const {x:a,old,r}=p
    const x=clamp(a.x,bounds[0]+r,bounds[2]-r),z=clamp(a.z,bounds[1]+r,bounds[3]-r)
    p.wall||=a.x!==x||a.z!==z
    a.x=x;a.z=z
    let support=floor(x,z)+r
    for(let i=0;i<boxes.length;i++) {
      const box=boxes[i]
      if(a.x<=box[0]-r||a.z<=box[1]-r||a.x>=box[2]+r||a.z>=box[3]+r)continue
      const top=box[4]??Infinity
      if(a.y>=top+r)continue
      const dx=a.x-clamp(a.x,box[0],box[2]),dz=a.z-clamp(a.z,box[1],box[3])
      const dd=dx*dx+dz*dz
      if(dd>=r*r)continue
      if(old.y>top&&a.y>top-.02) {
        support=max(support,top+sqrt(r*r-dd))
      } else if(dd>1e-10) {
        const correction=r/sqrt(dd)-1
        a.x+=dx*correction;a.z+=dz*correction
        p.wall=true
      } else {
        // Deep overlap can happen at the instant a wide swing is interrupted.
        const side=min(a.x-box[0],box[2]-a.x,a.z-box[1],box[3]-a.z)
        if(side===a.x-box[0]) a.x=box[0]-r
        else if(side===box[2]-a.x) a.x=box[2]+r
        else if(side===a.z-box[1]) a.z=box[1]-r
        else a.z=box[3]+r
        p.wall=true
      }
    }
    for(let i=0;i<columns.length;i++) {
      const col=columns[i], radius=r+col[2]
      const dx=a.x-col[0],dz=a.z-col[1],dd=dx*dx+dz*dz
      if(dd>=radius*radius) continue
      const top=(col[3]??Infinity)+floor(col[0],col[1])
      if(a.y>=top+r) continue
      if(old.y>top&&a.y>top-.02) {
        support=max(support,top+r)
      } else {
        if(dd<1e-10) a.x+=radius
        else {
          const correction=radius/sqrt(dd)-1
          a.x+=dx*correction;a.z+=dz*correction
        }
        p.wall=true
      }
    }
    if(a.y<=support) {
      a.y=support
      p.grounded=true
    }
  }
  return {prepare,solve}
}

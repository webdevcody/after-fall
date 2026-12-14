// Horizontal collision shared by the player and AI. Split longer moves so
// low framerates cannot move actors across thin fences or doors.
export function move(level,pos,dx,dz,radius){
  const [left,near,right,far]=level.bounds
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/Math.max(.09,radius*.7)))
  for(let step=0;step<steps;step++){
    pos.x+=dx/steps
    pos.z+=dz/steps
    for(let pass=0;pass<2;pass++){
      for(const [x,z,r] of level.obstacles){
        const d=radius+r
        if(Math.abs(pos.x-x)>d||Math.abs(pos.z-z)>d)continue
        const distance=Math.hypot(pos.x-x,pos.z-z)
        if(distance>=d)continue
        if(distance===0)pos.x+=d
        else {
          pos.x=x+(pos.x-x)*d/distance
          pos.z=z+(pos.z-z)*d/distance
        }
      }
      for(const [x0,z0,x1,z1] of level.walls){
        if(pos.x<x0-radius||pos.z<z0-radius||pos.x>x1+radius||pos.z>z1+radius)continue
        const x=Math.max(x0,Math.min(pos.x,x1)),z=Math.max(z0,Math.min(pos.z,z1))
        const distance=Math.hypot(pos.x-x,pos.z-z)
        if(distance>=radius)continue
        if(distance>0){
          pos.x=x+(pos.x-x)*radius/distance
          pos.z=z+(pos.z-z)*radius/distance
        }else{
          const closest=Math.min(pos.x-x0,x1-pos.x,pos.z-z0,z1-pos.z)
          if(closest===pos.x-x0)pos.x=x0-radius
          else if(closest===x1-pos.x)pos.x=x1+radius
          else if(closest===pos.z-z0)pos.z=z0-radius
          else pos.z=z1+radius
        }
      }
      pos.x=Math.max(left+radius,Math.min(pos.x,right-radius))
      pos.z=Math.max(near+radius,Math.min(pos.z,far-radius))
      if(level.radius){
        const d=Math.hypot(pos.x,pos.z)
        if(d>level.radius-radius){
          pos.x*=(level.radius-radius)/d
          pos.z*=(level.radius-radius)/d
        }
      }
    }
  }
  return pos
}

export function visible(level,a,b){
  const dx=b.x-a.x,dz=b.z-a.z
  const len=dx*dx+dz*dz
  if(len<1e-8)return true
  for(const [x0,z0,x1,z1,height] of level.walls){
    if((a.x<x0&&b.x<x0)||(a.x>x1&&b.x>x1)||(a.z<z0&&b.z<z0)||(a.z>z1&&b.z>z1))continue
    const tx0=dx?(x0-a.x)/dx:0,tx1=dx?(x1-a.x)/dx:1
    const tz0=dz?(z0-a.z)/dz:0,tz1=dz?(z1-a.z)/dz:1
    const enter=Math.max(Math.min(tx0,tx1),Math.min(tz0,tz1),0)
    const exit=Math.min(Math.max(tx0,tx1),Math.max(tz0,tz1),1)
    if(enter>exit)continue
    const t=b.y>a.y?enter:exit
    if(height!==undefined&&a.y+(b.y-a.y)*t>level.height(a.x+t*dx,a.z+t*dz)+height)continue
    return false
  }
  for(const [x,z,r,h] of level.obstacles){
    const t=((x-a.x)*dx+(z-a.z)*dz)/len
    if(t<=0||t>=1)continue
    if((a.x+t*dx-x)**2+(a.z+t*dz-z)**2>r*r)continue
    if(h!==undefined&&a.y+(b.y-a.y)*t>level.height(x,z)+h)continue
    return false
  }
  return true
}

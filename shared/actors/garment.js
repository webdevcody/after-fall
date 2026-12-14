// Trace cloth panels onto the worker in bind pose. A vertex inherits the
// skinning of the triangle beneath it, even at the collar and belt where
// several different joints meet. Index horizontal bands once per base mesh.
const surfaces = new WeakMap()
const base = .83, step = .012, rows = 57
const { min,max,abs,cos,sin,floor } = Math
const band = y => min(rows-1,max(0,floor((y-base)/step)))

export function garmentSurface(geometry) {
  if(surfaces.has(geometry))return surfaces.get(geometry)
  const {position,skinIndex,skinWeight}=geometry.attributes
  const idx=geometry.index.array
  const bands=Array.from({length:rows},()=>[])
  for(let i=0;i<idx.length;i+=3) {
    const a=idx[i],b=idx[i+1],c=idx[i+2]
    const low=min(position.getY(a),position.getY(b),position.getY(c))
    const high=max(position.getY(a),position.getY(b),position.getY(c))
    if(high<base||low>=base+step*rows)continue
    const x=position.getX(a),y=position.getY(a),z=position.getZ(a)-.012
    if(abs(x)>.37)continue
    const tri={a,b,c,x,y,z, bx:position.getX(b)-x,by:position.getY(b)-y,bz:position.getZ(b)-.012-z,
      cx:position.getX(c)-x,cy:position.getY(c)-y,cz:position.getZ(c)-.012-z}
    for(let j=band(low);j<=band(high);j++)bands[j].push(tri)
  }
  function fit(angle,height,pad) {
    const dx=sin(angle),dz=cos(angle)
    let tri,r=.055,u=0,v=0
    const width=.211+.024*max(0,1-abs(height-1.31)*8)+.025*max(0,min(1,(1.04-height)*7))
    // Project onto a plane perpendicular to the horizontal ray and find
    // the outermost shirt panel rather than the torso behind the shirt.
    for(const t of bands[band(height)]){
      const x=t.z*dx-t.x*dz,y=height-t.y
      const b=t.bx*dz-t.bz*dx,c=t.cx*dz-t.cz*dx
      const det=b*t.cy-c*t.by
      if(abs(det)<1e-10)continue
      const f=(x*t.cy-y*c)/det
      if(f<-.00001||f>1.00001)continue
      const g=(y*b-x*t.by)/det
      if(g<-.00001||g+f>1.00001)continue
      const d=(t.x+f*t.bx+g*t.cx)*dx+(t.z+f*t.bz+g*t.cz)*dz
      if(d>r&&abs(d*dx)<width+.008){tri=t;u=f;v=g;r=d}
    }
    // An open armpit seam in the source can leave no triangle to hit.
    // Clamp it to the anatomical rib cage instead of following the arm.
    const depth=.165+.006*cos(angle)
    r=max(r,1/Math.hypot(dx/width,dz/depth)-.011-.025*max(0,(height-1.37)*10))
    const p=[dx*(r+pad),height,.012+dz*(r+pad)]
    if(tri) {
      const weights=new Map()
      function gather(index,amount){
        for(let k=0;k<4;k++){
          const w=skinWeight.getComponent(index,k)*amount
          if(w<.0001)continue
          const j=skinIndex.getComponent(index,k)
          weights.set(j,(weights.get(j)||0)+w)
        }
      }
      gather(tri.a,1-u-v)
      gather(tri.b,u)
      gather(tri.c,v)
      p.skin=[...weights].sort((a,b)=>b[1]-a[1]).slice(0,4)
    }
    return p
  }
  surfaces.set(geometry,fit)
  return fit
}

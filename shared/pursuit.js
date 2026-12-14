// One shared distance field routes all the infected around fences, vehicles
// and corners. Rebuild only when a detour is needed and the player changes cell.
export function pursuit(level) {
  const cell = .32, clearance = .32
  const [x0,z0,x1,z1] = level.bounds
  const w = Math.ceil((x1-x0)/cell)+1, h = Math.ceil((z1-z0)/cell)+1
  const blocked = new Uint8Array(w*h)
  const towards = new Int32Array(w*h), queue = new Int32Array(w*h)
  const xx = i => x0 + (i%w)*cell, zz = i => z0 + Math.floor(i/w)*cell
  const ix = x => Math.max(0,Math.min(w-1,Math.round((x-x0)/cell)))
  const iz = z => Math.max(0,Math.min(h-1,Math.round((z-z0)/cell)))
  function fill(xmin,zmin,xmax,zmax,circle) {
    const a = ix(xmin), b = iz(zmin), c = ix(xmax), d = iz(zmax)
    for(let z=b; z<=d; z++) for(let x=a; x<=c; x++) {
      const i = z*w+x
      if(!circle || (xx(i)-circle[0])**2+(zz(i)-circle[1])**2<=circle[2]**2) blocked[i]=1
    }
  }
  for(const [x,z,r] of level.obstacles) {
    const d = r+clearance
    fill(x-d,z-d,x+d,z+d,[x,z,d])
  }
  for(const [a,b,c,d] of level.walls) fill(a-clearance,b-clearance,c+clearance,d+clearance)
  for(let i=0; i<blocked.length; i++) {
    if(xx(i)<x0+clearance || xx(i)>x1-clearance || zz(i)<z0+clearance || zz(i)>z1-clearance ||
      (level.radius && xx(i)**2+zz(i)**2 > (level.radius-clearance)**2)) blocked[i]=1
  }
  function nearest(p, connected) {
    const u=ix(p.x), v=iz(p.z)
    let best=-1, score=Infinity
    for(let r=0; r<=4 && best<0; r++) {
      for(let j=Math.max(0,v-r); j<=Math.min(h-1,v+r); j++) {
        for(let k=Math.max(0,u-r); k<=Math.min(w-1,u+r); k++) {
          const i=j*w+k
          if(blocked[i] || (connected && towards[i]<0)) continue
          const dist=(xx(i)-p.x)**2+(zz(i)-p.z)**2
          if(dist<score) { score=dist; best=i }
        }
      }
    }
    return best
  }
  let goal=-1
  const neighbors = [1,-1,w,-w,w+1,w-1,-w+1,-w-1]
  function route(target) {
    goal=target
    towards.fill(-1)
    towards[goal]=goal
    queue[0]=goal
    let count=1
    for(let n=0; n<count; n++) {
      const i=queue[n]
      for(const delta of neighbors) {
        const j=i+delta
        if(blocked[j] || towards[j]!==-1) continue
        if(Math.abs(delta)>1 && Math.abs(delta)!==w) {
          const row=delta>0 ? w : -w
          if(blocked[i+row] || blocked[j-row]) continue
        }
        queue[count++]=j
        towards[j]=i
      }
    }
  }
  function clear(p,x,z) {
    const steps=Math.ceil(Math.hypot(x-p.x,z-p.z)*2/cell)
    for(let i=1; i<=steps; i++) {
      const u=ix(p.x+(x-p.x)*i/steps), v=iz(p.z+(z-p.z)*i/steps)
      if(blocked[v*w+u]) return false
    }
    return true
  }
  return (from,target,result) => {
    if(clear(from,target.x,target.z)) return result.copy(target)
    const end=nearest(target,false)
    if(end<0) return result.copy(target)
    if(end!==goal) route(end)
    let step=nearest(from,true)
    if(step<0 || step===goal) return result.copy(target)
    step=towards[step]
    for(let n=0; n<10 && step!==goal; n++) {
      const next=towards[step]
      if(!clear(from,xx(next),zz(next))) break
      step=next
    }
    return result.set(xx(step),from.y,zz(step))
  }
}

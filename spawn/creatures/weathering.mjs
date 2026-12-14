import { rgbPNG } from './variants.mjs'

// One shared texture, two species. A three-bit ID per texel is invariant to
// sRGB conversion. Reading mip 0 at the nearest texel also keeps the IDs
// separate on distant actors. No extra materials, vertices or draw ranges.
export const size = 1024

export function panel(x, y, z) {
  const edge = .013 * Math.sin(72*x + 41*z) + .009 * Math.cos(89*z - 55*x)
  const band = y + edge
  if (band > 1.487 && Math.abs(x) < .205) return 1
  if (band > 1.048 || (Math.abs(x) > .243 && y > .91))
    return Math.abs(x) < .071 + edge ? 2 : x > 0 ? 3 : 4
  return band > .846 ? x > 0 ? 5 : 6 : 0
}

export function pattern({attributes: {position, uv}}, indices) {
  const out = new Uint8Array(size*size)
  const distance = new Float32Array(size*size).fill(Infinity)
  // Interpolate bind positions at texel centres. Extend narrow islands by
  // a two-pixel gutter using the nearest point on each triangle's edges.
  const u = i => uv.getX(i) * size - .5
  const v = i => uv.getY(i) * size - .5
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i+1], c = indices[i+2]
    const x = u(a), y = v(a), bx = u(b)-x, by = v(b)-y, cx = u(c)-x, cy = v(c)-y
    const det = bx*cy - by*cx
    if (!det) continue
    const x0 = Math.max(0, Math.ceil(x+Math.min(0,bx,cx)-2))
    const x1 = Math.min(size-1, Math.floor(x+Math.max(0,bx,cx)+2))
    const y0 = Math.max(0, Math.ceil(y+Math.min(0,by,cy)-2))
    const y1 = Math.min(size-1, Math.floor(y+Math.max(0,by,cy)+2))
    const t = (px,py,dx,dy) => Math.max(0,Math.min(1,(px*dx+py*dy)/(dx*dx+dy*dy)))
    const axis = (k, l, r) => position.getComponent(a,k)*(1-l-r)+
      position.getComponent(b,k)*l+position.getComponent(c,k)*r
    for (let j=y0; j<=y1; j++) for (let k=x0; k<=x1; k++) {
      const ix = j*size+k, dx = k-x, dy = j-y
      if (distance[ix] === 0) continue
      let l = (dx*cy-dy*cx)/det, r = (bx*dy-by*dx)/det, d = 0
      if (l < 0 || r < 0 || l+r > 1) {
        const ab = t(dx,dy,bx,by), ac = t(dx,dy,cx,cy)
        const bc = t(dx-bx,dy-by,cx-bx,cy-by)
        const d1 = (dx-bx*ab)**2 + (dy-by*ab)**2
        const d2 = (dx-cx*ac)**2 + (dy-cy*ac)**2
        const d3 = (dx-bx-(cx-bx)*bc)**2 + (dy-by-(cy-by)*bc)**2
        d = Math.min(d1,d2,d3)
        if (d >= distance[ix]) continue
        l = d === d1 ? ab : d === d2 ? 0 : 1-bc
        r = d === d1 ? 0 : d === d2 ? ac : bc
      }
      distance[ix] = d
      out[ix] = panel(axis(0,l,r),axis(1,l,r),axis(2,l,r))
    }
  }
  return out
}

export function weathering(walker, mutant) {
  const pixels = Buffer.alloc((size*3+1)*size*2)
  for (const [row, field] of [walker,mutant].entries()) {
    for (let i=0; i<field.length; i++) {
      const offset = row*size*(size*3+1) + 3*i + Math.floor(i/size) + 1
      for (let k=0; k<3; k++) pixels[offset+k] = field[i] & (1<<k) ? 255 : 0
    }
  }
  return rgbPNG(size,size*2,pixels)
}

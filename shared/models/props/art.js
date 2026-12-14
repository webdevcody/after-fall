import { BufferGeometry, Float32BufferAttribute, Vector3, MathUtils } from 'three'

// Hand-drawn outer contours for the solid camera props. A section goes
// from the widest point up over the crown and around the underside. Keep
// distinct tangent breaks at the edges of broad, flat panels.
const tops={
  graphite:[[1,0],[.996,.38],[.976,.52],[.82,.866],[.74,.949],[.64,.982],[0,1]],
  pewter:[[1,0],[.992,.25],[.966,.39],[.61,.877],[.52,.942],[.409,.969],[0,1]],
  hardwood:[[1,0],[.966,.32],[.863,.57],[.698,.774],[.502,.922],[.288,.987],[0,1]],
  casting:[[1,0],[.99,.168],[.941,.275],[.901,.277],[.849,.388],[.725,.836],[.591,.959],[0,1]],
  fluted:[[1,0],[.964,.204],[.926,.241],[.868,.254],[.795,.519],[.617,.838],[.383,.968],[0,1]],
  fold:[[1,0],[.988,.517],[.941,.676],[.762,.916],[.619,.962],[0,1]]
}
const underside=[[0,-1],[.526,-.987],[.752,-.94],[.896,-.795],[.976,-.566],[.998,-.377]]
const simple=[[1,0],[.941,.467],[.65,.97],[-.65,.97],[-.941,.467],[-1,0],[-.767,-.962],[.767,-.962]]
const mirror=([x,y])=>[-x,y]
function section(kind){
  const top=Array.isArray(kind)?kind:tops[kind]
  if(!top)throw new Error('Unknown contour '+kind)
  return [...top,...top.slice(0,-1).reverse().map(mirror),
    ...underside.slice(1).reverse().map(mirror),...underside]
}

// z, height of the horizontal centerline, half-width, half-height,
// optional lateral shift. The detailed and world meshes share profiles.
function profileGeometry(rows,kind,detail) {
  const outline=detail?section(kind):simple
  const count=outline.length,points=[],tex=[],indices=[],total=rows.length
  function point(i,j){
    const [z,y,w,h,x=0]=rows[i]
    const [a,b]=outline[j%count]
    return new Vector3(x+w*a,y+h*b,z)
  }
  // Texture U follows distance around the surface. The cap islands are
  // planar so their brush marks don't pinch at the center.
  const perimeter=[0],middle=Math.floor(total/2)
  for(let j=1;j<=count;j++)perimeter[j]=perimeter[j-1]+point(middle,j).distanceTo(point(middle,j-1))
  const repeat=Math.max(1,Math.round(perimeter[count]*.1))
  for(let i=0;i<total;i++){
    for(let j=0;j<=count;j++){
      const p=point(i,j)
      points.push(p.x,p.y,p.z)
      tex.push(perimeter[j]/perimeter[count]*repeat,p.z*.097)
      if(i===0||j===count)continue
      const a=(i-1)*(count+1)+j,b=a+count+1
      indices.push(a,a+1,b,b,a+1,b+1)
    }
  }
  for(const i of [0,total-1]){
    const first=points.length/3
    for(let j=0;j<count;j++){
      const p=point(i,j)
      points.push(p.x,p.y,p.z)
      tex.push(p.x*.095,p.y*.095)
      if(j<2)continue
      if(i===0)indices.push(first,first+j,first+j-1)
      else indices.push(first,first+j-1,first+j)
    }
  }
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(points,3))
  geometry.setAttribute('uv',new Float32BufferAttribute(tex,2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const normal=geometry.attributes.normal
  const around=new Vector3(),along=new Vector3(),n=new Vector3(),a=new Vector3(),b=new Vector3()
  // Normalize each tangent before blending. Long polygons otherwise
  // dominate the normals of adjacent narrow bevels on a swept surface.
  for(let i=0;i<total;i++)for(let j=0;j<=count;j++){
    const center=point(i,j)
    a.subVectors(center,point(i,(j+count-1)%count)).normalize()
    b.subVectors(point(i,j+1),center).normalize()
    around.addVectors(a,b)
    a.subVectors(center,point(Math.max(i-1,0),j)).normalize()
    b.subVectors(point(Math.min(i+1,total-1),j),center).normalize()
    along.addVectors(a,b)
    n.crossVectors(around,along).normalize()
    normal.setXYZ(i*(count+1)+j,n.x,n.y,n.z)
  }
  return geometry
}

// Worn highlights only at eased transitions, with darkened undersides
// and interrupted scuffing. No extra decals or per-frame draw calls.
export function surface(part,detail,finish,paint,kind,rows,rot){
  if(rows.length<2||rows.some(([z,y,w,h,x=0],i)=>
    ![z,y,w,h,x].every(Number.isFinite)||w<=0||h<=0||i>0&&z<=rows[i-1][0])){
    throw new RangeError('Expected ordered contour rows with positive radii')
  }
  skin(part,detail,finish,paint,profileGeometry(rows,kind,detail),undefined,rot)
}

export function skin(part,detail,finish,paint,geometry,at,rot){
  const material=detail||finish==='trim'?finish:'frame'
  if(!geometry.attributes.normal)geometry.computeVertexNormals()
  if(!geometry.attributes.uv){
    const points=geometry.attributes.position
    const coords=new Float32Array(points.count*2)
    for(let i=0;i<points.count;i++){
      coords[i*2]=(points.getX(i)+points.getY(i))*.07
      coords[i*2+1]=points.getZ(i)*.07
    }
    geometry.setAttribute('uv',new Float32BufferAttribute(coords,2))
  }
  part.add(geometry,material,paint,at,rot)
  const {color,position,normal}=part.buckets.get(material).at(-1).attributes
  const {sin,cos,abs}=Math
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
    const ny=normal.getY(i),nx=normal.getX(i),nz=normal.getZ(i)
    const bloom=.5+.25*cos(6.7*x+2.3*y+.81*z)+.25*sin(2.3*x-1.74*z)
    const edge=MathUtils.smoothstep(abs(nx*ny)+.64*abs(nz*nx),.13,.49)
    // The low-poly copy is often lit from inches above its case. Avoid
    // spreading a highlight over the entire breadth of a coarse facet.
    const polished=edge*(.016+.041*bloom)*(.68+.32*ny)*(detail?1:.12)
    const tone=(.97+.205*ny+.116*bloom)*(detail?1:finish==='timber'?.86:.51)
    color.setXYZ(i,color.getX(i)*tone+polished*.91,color.getY(i)*tone+polished,
      color.getZ(i)*tone+polished*1.02)
  }
}

// Optional static Blender artwork. The Python exporter bakes transforms,
// corner normals and UVs into one local mesh per paint group. LE records
// contain XYZ floats, three snorm16 normals and two UV floats.
// Reverse the byte planes emitted by tools/props/mesh.py.
function unpack(value,stride){
  const data=atob(value),bytes=new Uint8Array(data.length)
  let cursor=0
  for(let byte=0;byte<stride;byte++){
    for(let i=byte;i<data.length;i+=stride)bytes[i]=data.charCodeAt(cursor++)
  }
  return new DataView(bytes.buffer)
}

export function sculpt(part,detail,finish,paint,packed){
  const vertices=unpack(packed.vertices,26)
  const count=vertices.byteLength/26,width=count<65536?2:4
  const indices=unpack(packed.indices,width)
  if(!Number.isInteger(count)||!count||indices.byteLength%(width*3)){
    throw new RangeError('Invalid sculpted surface')
  }
  const p=[],n=[],uv=[],triangles=[]
  for(let i=0;i<vertices.byteLength;i+=26){
    for(let j=0;j<3;j++){
      p.push(vertices.getFloat32(i+4*j,true))
      n.push(vertices.getInt16(i+12+2*j,true)/32767)
    }
    uv.push(vertices.getFloat32(i+18,true),vertices.getFloat32(i+22,true))
  }
  let index=0
  const modulus=2**(width*8)
  for(let i=0;i<indices.byteLength;i+=width){
    const delta=width===2?indices.getUint16(i,true):indices.getUint32(i,true)
    index=(index+delta)%modulus
    if(index>=count)throw new RangeError('Invalid sculpted index')
    triangles.push(index)
  }
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(p,3))
  geometry.setAttribute('normal',new Float32BufferAttribute(n,3))
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2))
  geometry.setIndex(triangles)
  skin(part,detail,finish,paint,geometry)
}

// The close camera sees a curved return flowing into the fitted glove.
// Build that transition as a closed surface. The extended shapes on the
// supply cases belong to the separate world models.
export function palmEdge(part,profile,tone,rim){
  surface(part,true,'frame',tone,profile,[
    [4.28,6.08,2.08,2.19],[4.79,6.03,2.22,2.36],
    [5.16,5.97,2.26,2.43],[5.385,5.94,2.23,2.36],
    [5.525,6.03,2.15,2.12],[5.69,6.23,1.99,1.71],
    [5.812,6.46,1.86,1.35],[5.911,6.71,1.71,.97],
    [5.981,6.79,1.55,.71],[6.019,6.83,1.31,.47]])
  // A shallow contrasting band follows the top bevel into the palm.
  surface(part,true,'steel',rim,'fold',[
    [5.121,7.87,1.26,.435],[5.256,7.877,1.512,.552],
    [5.489,7.797,1.469,.461],[5.654,7.662,1.284,.373],
    [5.774,7.534,1.147,.298],[5.839,7.451,1.062,.223]])
}

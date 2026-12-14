import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const { sin, cos, PI } = Math
const tau = 2 * PI
const v = (x, y, z) => new T.Vector3(x, y, z)
const tint = [0x191c1c, 0x282b2a, 0x343636, 0x41433e, 0x5a594c]
const ash = 0x636457, leather = 0x474237, ochre = 0xd49638
const axis = v(0, 0, 1)

export function seededRandom(start) {
  return () => {
    start = (1664525 * start + 1013904223) >>> 0
    return start / 4294967296
  }
}

// Coordinated albedo, roughness and height tiles for the cloth, leather
// and metal. Rust blooms, scratches and dents alter more than just color.
function grain(type) {
  const N = 256
  const pixels = new Uint8ClampedArray(N*N*4), relief = new Uint8ClampedArray(N*N*4)
  const random = seededRandom(412)
  const field = Float32Array.from({length: N*N}, () => random())
  const steel = type === 'metal', fabric = type === 'weave'
  function noise(x, y, freq) {
    const ix = Math.floor(x), iy = Math.floor(y)
    const a = x - ix, b = y - iy
    const i = ix % freq, j = iy % freq, h = (ix+1) % freq, k = (iy+1) % freq
    return (1-b)*((1-a)*field[i + N*j] + a*field[h + N*j]) +
      b*((1-a)*field[i + N*k] + a*field[h + N*k])
  }
  for (let y=0; y<N; y++) {
    for (let x=0; x<N; x++) {
      const a=noise(x/64,y/64,4), b=noise(x/16,y/16,16), c=noise(x/4,y/4,64)
      const n = random()
      const dirt = T.MathUtils.smoothstep(.41*a+.29*b+.2*c+.1*n,.6,.78)
      let value = 105 + 66*b + 62*c + n*84
      let rough = 101 + 94*b + 48*c + n*53
      let h = 87 + 46*n + 20*c
      if (fabric) {
        const weave = 21*cos(x*PI/2)*sin(y*PI/2)+19*cos((x+y)*PI/4)
        const grid = x%32<2 || y%32<2 ? 21:0
        h += weave+grid
        value += weave+grid
        rough = 232+22*n
      } else if (type==='timber') {
        const wave=sin(tau*(x/16+1.2*a+.27*b+.13*sin(y*tau/128)))
        const dark=Math.pow(.5+.5*wave,6)
        const fibre=field[x]*.56+.44*n
        value=138+89*fibre+46*a-104*dark
        rough=101+65*c+18*n-21*dark
        h=111+22*fibre-36*dark
      } else if (steel) {
        value += field[y]*34 - 16
        h += field[y]*34
        rough += 28*field[y]-18
      } else {
        const cell = noise(x/2,y/2,128)
        value += 80*(cell-.5)
        h += 92*(cell-.5)
      }
      const i = (y*N+x)*4
      value *= 1-.46*dirt
      pixels[i] = value + 18*dirt
      pixels[i+1] = value - 10*dirt
      pixels[i+2] = value - 37*dirt
      pixels[i+3] = relief[i+3] = 255
      relief[i] = h - dirt*26
      relief[i+1] = rough + dirt*69
    }
  }
  for(let j=0;j<(steel?440:145);j++) {
    const x0=random()*N, y0=random()*N
    const dx=random()-.64, dy=random()-.55, n=4+random()**3*(steel?93:43)
    const light = random()>.42
    for(let k=0;k<n;k++) {
      if (random()<.13) continue
      const i=4*(((x0+k*dx) & 255)+N*((y0+k*dy) & 255))
      pixels[i]=pixels[i+1]=pixels[i+2]=light?255:64+random()*72
      relief[i]=light?201:57
      relief[i+1]=light&&steel ? 94:237
    }
  }
  function tile(data) {
    const tex = new T.DataTexture(new Uint8Array(data.buffer),N,N)
    tex.generateMipmaps=true
    tex.wrapS=tex.wrapT=T.RepeatWrapping
    tex.minFilter=T.LinearMipmapLinearFilter
    tex.magFilter=T.LinearFilter
    tex.anisotropy=4
    tex.needsUpdate=true
    return tex
  }
  return {map:tile(pixels),surface:tile(relief)}
}

export function inventoryMaterials() {
  const metal = grain('metal'), cloth = grain('weave'), hide = grain('leather')
  const finish = ({map,surface}, metalness, roughness, bumpScale) => new T.MeshStandardMaterial({
    map, metalness, roughness, bumpMap:surface, bumpScale, roughnessMap:surface, vertexColors:true
  })
  const frame=finish(metal,.52,.60,.022)
  frame.name='Painted exterior'
  return {
    trim:new T.MeshStandardMaterial({name:'Satin paint',vertexColors:true,metalness:.09,roughness:.61}),
    timber:finish(grain('timber'),.04,.73,.022),
    fabric:finish(cloth,0,.99,.043),
    rubber:finish(hide,.04,.94,.03),
    frame,
    steel:finish(metal,.77,.38,.018),
    glow:new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})
  }
}

// Merge details once per rigid part so tiny stitches, edges and studs don't
// turn into hundreds of individual draw calls.
export class Part {
  constructor(m) {
    this.m = m
    this.buckets = new Map()
  }

  add(g, material, color, p=[0,0,0], rot=[0,0,0], size=[1,1,1], wear=0) {
    g.scale(...size)
    g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rot)))
    g.translate(...p)
    if (g.index) g = g.toNonIndexed()
    const {position, normal} = g.attributes
    const rgb = new T.Color(color), colors = new Float32Array(position.count * 3)
    for (let i=0; i<position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
      const speck = sin(x*16+z*8) * cos(y*21-z*5)
      const face = Math.max(Math.abs(normal.getX(i)),Math.abs(normal.getY(i)),Math.abs(normal.getZ(i)))
      const w = wear * Math.max(0,1-face) * (1.21 + 1.19*speck)
      const ao = .87 + .12 * normal.getY(i) + .09*speck
      colors[3*i] = rgb.r*ao + w
      colors[3*i+1] = rgb.g*ao + w
      colors[3*i+2] = rgb.b*ao + w*.93
    }
    g.setAttribute('color',new T.BufferAttribute(colors,3))
    if (!this.buckets.has(material)) this.buckets.set(material,[])
    this.buckets.get(material).push(g)
  }

  box(m,c,p,s,r=0,rot,wear=0) {
    const g = r ? new RoundedBoxGeometry(...s,r>.32 && wear ? 2:1,r) : new T.BoxGeometry(...s)
    // Project the texture with almost constant texel density over large plates.
    const {uv} = g.attributes
    for (let i=0; i<uv.count; i++) {
      const axis = Math.floor(i*3/uv.count)
      uv.setXY(i,.06*p[0]+uv.getX(i)*(axis===0?s[2]:s[0])*.074,
        .07*p[1]+uv.getY(i)*(axis===1?s[2]:s[1])*.074)
    }
    this.add(g,m,c,p,rot,undefined,wear)
  }

  disc(m,c,p,r,d=0.12,rot=[PI*.5,0,0],sides=16) {
    this.add(new T.CylinderGeometry(r,r,d,sides),m,c,p,rot)
  }

  line(m,c,path,r=.05) {
    const curve = new T.CatmullRomCurve3(path.map(p=>v(...p)))
    this.add(new T.TubeGeometry(curve,path.length*2,r,6),m,c)
  }

  build() {
    const part = new T.Group()
    for (const [material,layers] of this.buckets) {
      const geometry = mergeGeometries(layers)
      part.add(new T.Mesh(geometry,this.m[material]))
    }
    return part
  }
}

// Cross sections run from the fingertips towards the elbow. The superellipse
// profile lets the glove gradually flatten into a palm, then round out again.
export function loft(rows, n=24, ripple=0) {
  const points = [], uv = [], index = []
  for (const [k,[z,x,y,w,h,s=.8]] of rows.entries()) {
    for (let i=0; i<=n; i++) {
      const a = tau*i/n
      const f = t => Math.sign(t)*Math.abs(t)**s
      const d = ripple * (sin(a*6+z*.58) + .36*sin(11*a-.22*z))
      points.push(x + (w+d)*f(cos(a)), y + (h+d)*f(sin(a)), z)
      uv.push(i/n*2.5,z*.08)
      if (k && i<n) {
        const l = k*(n+1)+i
        index.push(l-n-1,l-n,l, l,l-n,l+1)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(index)
  g.computeVertexNormals()
  // Join the normals across the UV seam.
  const norm = g.attributes.normal
  for (let i=0; i<rows.length; i++) {
    const j=i*(n+1)
    const d = v().fromBufferAttribute(norm,j).add(v().fromBufferAttribute(norm,j+n)).normalize()
    norm.setXYZ(j,d.x,d.y,d.z)
    norm.setXYZ(j+n,d.x,d.y,d.z)
  }
  return g
}

function digit(part, path, radius, thumb=false) {
  const line = new T.CatmullRomCurve3(path.map(p=>v(...p)))
  const n = 32, segments = 14
  const g = new T.TubeGeometry(line,n,radius,segments)
  const {position} = g.attributes
  const point = v(), mid = v()
  const crease = (t,c) => Math.exp(-Math.pow((t-c)*24,2))
  for (let i=0; i<=n; i++) {
    const t=i/n
    line.getPointAt(t,mid)
    const fold = 1-.09*crease(t,.38)-.1*crease(t,.72)
    const tip = Math.sqrt(1-Math.max(0,(t-.87)/.13)**2)
    for (let j=0;j<=segments;j++) {
      const l=i*(segments+1)+j
      point.fromBufferAttribute(position,l).sub(mid)
      point.y *= .97
      point.multiplyScalar((1.11-.26*t)*fold*tip).add(mid)
      position.setXYZ(l,point.x,point.y,point.z)
    }
  }
  g.computeVertexNormals()
  part.add(g,'rubber',thumb ? 0x3b3932 : leather)
  for (const t of [.36,.7]) {
    const pad = new T.TorusGeometry(radius*(1.05-.24*t)*.92,.063,5,16)
    pad.applyQuaternion(new T.Quaternion().setFromUnitVectors(axis,line.getTangentAt(t)))
    part.add(pad,'rubber',tint[0],line.getPointAt(t).toArray())
  }
}

// The off hand opens out as the player switches to the blade.
export function glove(m,left=false,open=false,spread=false,wrapped=false) {
  const hand = new Part(m)
  hand.add(loft([
    [-3.5,2.5,-.3,.1,.2],[-3,2.72,-.2,1.27,3.48],[-1.8,2.92,-.18,1.75,4.25],
    [.4,3.05,-.1,1.91,4.6],[2.24,3,-.22,2.16,4.36],[3.75,2.7,-.26,2.51,4.07],
    [5,2.79,-.26,2.65,3.92],[6.35,2.76,-.35,2.79,3.63],[8.2,2.96,-.47,2.65,3.3],
    [9.1,3,-.47,1.6,2.23],[9.4,3,-.47,.05,.05]
  ],24,.043),'rubber',leather)
  hand.add(loft([
    [1.2,3,-1,1.1,2.6],[2.6,2,-1.22,2.6,3.16],[4.05,1.84,-1.14,3.06,3.11],
    [5.65,2.06,-.87,2.83,3.1],[7.7,2.8,-.63,1.72,2.86]
  ]),'rubber',tint[1])
  for (let i=0;i<4;i++) {
    const h = wrapped?2.82-i*1.93:2.93-i*2.03
    const w = wrapped?[1.19,1.19,1.16,1.07][i]:[1.13,1.11,1.04,.96][i]
    const z = -.34 + [.1,-.35,-.08,.68][i]
    const path = spread ? [
      [3.47,h,.1],[3.35,h*1.06,-2.2],[3.02,h*1.24,z-5.92],[2.47,h*1.4,z-8.16+i*.37],
      [1.86,h*1.51,z-[9.31,10.19,9.26,8.05][i]]
    ] : open ? [
      [3.5,h,.1],[3.13,h,-3],[2.05,h*1.13,z-6],[.59+i*.19,h*1.21,z-8],
      [-1.43+i*.11,h*1.24,z-8.95+i*.51]
    ] : [
      [3.25,h,.21],[2.91,h,z-1.7],[2.32,h,z-2.84],[.8,h-.1,z-3.27],
      [-1.25,h-.13,z-3.11],[-2.12,h-.15,z-2.46],[-2.26,h-.18,z-.98],[-2.16,h-.22,z+.65]
    ]
    if(wrapped){
      // A firmer palm silhouette. Vary the compression in the soft pads
      // across the knuckles, instead of repeating four identical tubes.
      path[6][0]= -2.45+i*.047
      path[7][0]= -2.19+i*.058
      path[7][2]=z+1.41-i*.093
      const x=-3.39+i*.081
      hand.line('fabric',0x776948,[[x+.43,h+.48,z-2.42],[x+.06,h+.54,z-1.64],
        [x,h+.56,z-.66],[x+.11,h+.45,z+.13]],.059)
      hand.box('rubber',tint[2],[x+.13,h-.19,z-1.06],[.38,1.05,1.49],.17,[.01,.04,.12])
      for(let k=0;k<3;k++)hand.box('rubber',0x565244,[x-.05,h-.21,z-1.51+.42*k],
        [.18,.72,.17],.057,[.01,.04,.12])
    }
    digit(hand,path,w)
    if(spread){
      // Stitched fingertip reinforcements continue over the distal joint.
      const tip=path[4]
      hand.line('fabric',0x746955,[[3.99,h*1.09,-3.21],[3.66,h*1.25,z-5.9],
        [2.73,tip[1]-.08,tip[2]+.71]],.067)
      for(let j=0;j<2;j++)hand.box('rubber',0x574f40,[3.93-j*.11,h*1.24,z-5-j*.59],
        [.34,w*.98,.41],.17,[0,.24,0])
    }
    // A molded dorsal pad lays over the ribbed seam at each knuckle.
    hand.box('rubber',tint[1],[4.56,h-.14,-.4],[1.08,1.74,3.82],.48,[0,.12,0])
    for (let j=0;j<3;j++) {
      hand.box('rubber',tint[3],[5.01,h-.11,-1.21+j*.61],[.22,1.18,.34],.1,[0,.1,0])
    }
  }
  const thumb = spread ? [
    [1.92,1.35,4.44],[1.18,2.72,3.5],[.67,4.46,2.65],[.04,6.2,1.25],[-.32,7.32,-.26]
  ] : open ? [
    [1.93,1.35,4.44],[.27,2.28,3.72],[-1.57,3.12,2.36],[-3.15,3.49,.21],
    [-3.64,3.49,-1.62],[-3.73,3.42,-2.98]
  ] : [
    [1.9,1.82,4.73],[.06,2.38,3.94],[-1.73,2.83,3.07],[-2.73,2.76,1.92],
    [-2.87,2.51,.45],[-2.78,2.15,-1.5],[-2.55,1.85,-2.85]
  ]
  digit(hand,thumb,1.37,true)
  if(spread){
    hand.add(loft([[.64,.66,3.16,.41,.52],[1.91,1.42,3.52,1.27,1.4],
      [3.28,1.53,3.44,1.88,1.41],[4.33,1.73,3.04,1.58,1.28],[5.97,2.61,2.16,.58,.57]],
      16,.034),'rubber',0x3a372d)
  }
  // Reinforced web between thumb and palm, with a supple leather fold.
  hand.add(loft([
    [1.81,1.1,1.91,.38,.48],[2.53,.65,1.92,1.56,1.62],
    [3.51,.41,1.74,2.15,1.73],[4.64,.67,1.38,2.23,1.63],
    [5.74,1.55,.87,1.83,1.61],[6.43,2.66,.52,.77,.98]
  ],20,.026),'rubber',0x3a372d)
  // A small raised pad on the back keeps the palm contours readable.
  hand.add(loft([
    [1.17,3.6,3.42,.1,.21],[1.7,3.1,3.65,1.11,.56],[2.94,2.87,3.46,1.31,.64],
    [4.37,2.79,3.23,1.5,.64],[5.5,2.73,3.11,1.26,.56],[6.21,2.78,2.94,.72,.25]
  ],16,.025),'fabric',ash)
  for(let i=0;i<6;i++) hand.box('fabric',0x93815c,[2.87,4.22-i*.091,2.24+i*.47],[.072,.08,.24],0,[.23,0,0])
  hand.box('fabric',ash,[5.14,-.19,3.72],[.8,5.8,3.65],.4,[0,-.047,.032])
  hand.box('rubber',tint[1],[5.53,.19,3.77],[.16,4.24,2.93],.074,[0,-.047,.032])
  for(let j=0; j<3; j++) hand.box('fabric',j===2?ochre:ash,[5.68,.26,2.97+.64*j],[.11,2.62,.32],0,[.15,0,.032])
  // A weathered stitched loop is silhouetted above each wrist.
  hand.line('fabric',tint[1],[[4.84,1.91,3.18],[5.01,1.38,4.84],[4.87,.57,6.7],[4.3,-.09,7.55]],.27)
  hand.line('fabric',0xaf8755,[[5.1,1.93,3.18],[5.28,1.39,4.84],[5.14,.55,6.7],[4.4,-.04,7.55]],.077)
  for(let i=0;i<8;i++){
    for(const y of [-2.31,2.35])hand.box('fabric',0xb79e72,[5.59,y,2.45+i*.37],[.093,.095,.21])
  }
  const group = hand.build()
  if (left) group.scale.x = -1
  return group
}

// A second left-hand form for long silhouettes. Curled finger lengths
// differ around the palm and converge into one softly padded wrist.
export function cradleGlove(m){
  const hand=new Part(m)
  const skin=0x4e4739,patch=0x373831,stitch=0xb59364
  hand.add(loft([
    [-5.41,-2.01,-3.16,.09,.12],[-4.94,-2.28,-3.01,.93,1.18],
    [-4.25,-2.54,-2.99,1.39,1.65],[-2.36,-2.66,-3.15,1.91,1.84],
    [.08,-2.75,-3.3,2.29,2.09],[2.55,-3.17,-3.31,2.49,2.42],
    [4.71,-3.93,-3.08,2.63,2.87],[6.05,-4.31,-3.16,2.79,3.21],
    [7.61,-4.44,-3.41,2.81,3.34],[8.79,-4.59,-3.57,1.8,2.76],
    [9.57,-4.67,-3.71,.08,.06]
  ],24,.053),'rubber',skin)
  // Soft leather web over the inner palm.
  hand.add(loft([
    [-3.69,-3.09,-1.22,.15,.14],[-2.37,-3.51,-1.06,.91,1.5],
    [-.35,-3.89,-.61,1.33,2.26],[2.39,-4.22,-.94,1.51,2.35],
    [4.8,-4.22,-1.26,1.84,2.43],[6.7,-4.21,-1.84,1.57,1.77],
    [7.98,-4.28,-2.6,.23,.33]
  ],20,.047),'rubber',patch)
  const lengths=[1.06,1.09,.98,.89]
  for(let j=0;j<4;j++){
    const z=-3.68+j*2.1,short=j===3?.58:0
    digit(hand,[[-2.94,-3.52,z+.31],[-1.38,-3.78,z+.13],[.36,-3.31,z-.11],
      [1.76,-3.04,z-.28],[2.97,-1.96,z-.3],[3.37,-.62,z-.19],
      [3.32,.69-short,z],[3.04,1.53-short,z+.16]],lengths[j])
    hand.box('rubber',tint[1],[-.27,-4.32,z],[2.73,.82,1.66],.37,[0,.19,.16])
    for(let j=-1;j<=1;j++)hand.box('rubber',patch,[-.23+j*.6,-4.75+j*.12,z],[.36,.28,1.39],.13,[0,.12,.18])
    hand.line('fabric',0x716145,[[1.6,-3.99,z],[2.97,-3.38,z-.26],
      [3.85,-2.45,z-.26],[4.2,-1.03,z-.17]],.067)
  }
  // Thumb and overlapping hide folds form a visible, continuous contact.
  digit(hand,[[-4.51,-2.04,5.58],[-4.84,-.47,4.01],[-4.68,1.37,2.11],
    [-4.08,2.16,-.24],[-3.5,2.49,-2.11],[-3.22,2.54,-3.84],
    [-2.89,2.41,-5.29]],1.3,true)
  hand.line('fabric',0x806e4f,[[-5.72,.45,3.29],[-5.59,1.48,1.92],[-5.19,2.49,-.21],
    [-4.51,2.94,-2.16],[-4.09,2.98,-4.27]],.081)
  hand.line('rubber',tint[1],[[-4.84,-2.21,-3.16],[-5.53,-1.84,-.31],[-5.97,-1.32,1.89],
    [-6.18,-1.37,3.76],[-6.31,-2.76,5.9]],.19)
  for(let i=0;i<12;i++){
    const z=-1.46+i*.57
    hand.box('fabric',stitch,[-5.64-.17*z,-1.54-.026*z,z],[.14,.087,.29],.036,[.03,-.15,.12])
  }
  hand.box('fabric',0x615b46,[-6.27,-3.51,3.84],[.64,3.63,4.66],.33,[.26,-.26,.09])
  hand.box('rubber',tint[1],[-6.58,-3.53,3.65],[.43,2.53,3.74],.21,[.26,-.26,.09])
  for(let i=0;i<4;i++){
    hand.box('fabric',i===3?0x92784d:0x565343,[-6.62-.2*i,-3.27-.22*i,2.48+i*.77],
      [.21,1.92,.38],.1,[.26,-.26,.09])
  }
  const glove=hand.build()
  glove.name='Cupped glove'
  return glove
}

export function sleeve(m,side) {
  const model = new Part(m)
  model.add(loft([
    [-3.1,0,0,.1,.1],[-2,0,0,2.52,2.96],[-1,0,0,2.91,3.55],
    [1,0,0,3.02,3.62],[2,0,0,3.01,3.69],[4.4,0,0,3.14,3.64],[5,0,0,3.31,3.6]
  ],24,.06),'rubber',leather)
  model.add(loft([[.01,0,0,2.85,3.26],[.26,0,0,3.27,3.95],[.55,0,0,3.41,4.05],
    [2.55,0,0,3.45,4.1],[2.8,0,0,3.31,3.91],[3.1,0,0,3.05,3.58]]),'fabric',tint[0])
  for (const z of [.4,2.59]) {
    model.add(loft([[z-.1,0,0,3.34,4],[z,0,0,3.48,4.11],[z+.1,0,0,3.39,4.03]]),'rubber',tint[3])
  }
  for (let i=0; i<22; i++) {
    const a = (i/22)*PI
    for (const z of [.84,2.11]) {
      model.box('fabric',0x8f815d,[3.5*cos(a),4.21*sin(a),z],[.25,.072,.061],0,[0,0,a+PI/2])
    }
  }
  if (side>0) {
    model.box('rubber',tint[1],[-1.05,3.94,1.55],[2.92,.62,1.93],.18,[0,0,.21])
    model.box('fabric',ochre,[-1.41,4.24,1.55],[.73,.14,1.77],.07,[0,0,.21])
  }
  const folds = [[2.83,3.2],[3.23,3.95],[3.92,4.15],[4.5,4.38],[5.2,4.08],[5.55,4.6],
    [6.22,4.91],[7.1,5.05],[8.15,4.55],[8.45,4.35],[9.12,4.88],[10.45,5.24],
    [11.5,5.41],[13.05,4.84],[13.32,4.52],[14,5.2],[15.64,5.44],[17.4,5.04],
    [18,5.56],[19.3,5.37],[21,5.2],[24,5.7],[28,6.12],[33,6.38],[37,6.66],[42,6.88]]
  const jacket = loft(folds.map(([z,r])=>[z,.26*sin(.72*z),.23*cos(.62*z),r*.97,r,.92]),32,.26)
  const shellPos = jacket.attributes.position
  for(let i=0;i<shellPos.count;i++) {
    const z=shellPos.getZ(i)
    const shift=sin(3*Math.atan2(shellPos.getX(i),shellPos.getY(i))+.24*z)*.65
    shellPos.setZ(i,z+shift*Math.min(1,(z-2.82)/4))
  }
  jacket.computeVertexNormals()
  model.add(jacket,'fabric',0x4e4b40)
  // The seam follows each gathered fold instead of a straight cylinder.
  const seam=[]
  for(let j=1;j<folds.length-2;j++){
    const point=v().fromBufferAttribute(shellPos,j*33+(side<0?11:5))
    seam.push(point.multiply(new T.Vector3(1.005,1.005,1)).toArray())
  }
  model.line('fabric',0x343830,seam,.11)
  for(let j=2;j<seam.length-1;j++){
    const a=v(...seam[j]), b=v(...seam[j+1])
    const segment=b.clone().sub(a)
    const count=Math.ceil(segment.length()/.58)
    for(let k=0;k<count;k++){
      const center=a.clone().lerp(b,(k+.5)/count)
      const thread=new T.CylinderGeometry(.038,.038,segment.length()*.47/count,4)
      thread.applyQuaternion(new T.Quaternion().setFromUnitVectors(v(0,1,0),segment.clone().normalize()))
      model.add(thread,'fabric',0x988870,[center.x,center.y+.117,center.z])
    }
  }
  for (const z of [4.1,4.51,4.88]) {
    model.add(loft([[z-.2,0,0,4.1,4.08],[z,0,0,4.56,4.64],[z+.18,0,0,4.19,4.28]],32,.14),
      'fabric',tint[3])
  }
  const shell = model.build()
  shell.rotation.z = side*.37
  const group = new T.Group()
  group.add(shell)
  return group
}

// The compact survey dial moves with the off hand. It shares its input
// with the environmental counter ticks in the exclusion zone.
export function surveyDial(m,arm) {
  const housing = new Part(m)
  housing.disc('rubber',tint[0],[0,0,0],2.27,.73,[0,0,0],40)
  housing.disc('frame',0x69665b,[0,.42,0],2.15,.22,[0,0,0],40)
  housing.disc('rubber',tint[1],[0,.57,0],2.01,.14,[0,0,0],40)
  for(let j=0;j<20;j++) {
    const a=tau*j/20
    housing.box('frame',tint[2],[2.19*sin(a),.21,2.19*cos(a)],[.21,.42,.25],.052,[0,a,0],.093)
  }
  const dial=housing.build()
  dial.position.set(.39,4.14,1.56)
  dial.rotation.set(.19,0,-.16)
  arm.children[0].add(dial)
  const face=document.createElement('canvas')
  face.width=face.height=256
  const g=face.getContext('2d')
  g.translate(128,128)
  g.fillStyle='#23241d'
  g.fillRect(-128,-128,256,256)
  for (let j=0;j<=30;j++) {
    g.save()
    g.rotate(-2.17+j*4.34/30)
    g.fillStyle=j>23?'#fa693e':j>13?'#ffbf59':'#dbddb9'
    const big=j%5===0
    g.fillRect(big?-5:-2,-120,big?10:4,big?31:16)
    g.restore()
  }
  g.fillStyle='#dfc789'
  g.font='bold 29px monospace'
  g.textAlign='center'
  g.fillText('RAD',0,67)
  g.fillStyle='#8e885a'
  g.fillRect(-33,78,66,6)
  const random = seededRandom(470)
  g.fillStyle='#0d0b0666'
  for(let i=0;i<650;i++) g.fillRect(256*random()-128,256*random()-128,random()*2,random()*4)
  const glassTint=g.createLinearGradient(-18,-120,19,21)
  glassTint.addColorStop(0,'#bdc6bb5c')
  glassTint.addColorStop(.68,'#cadad020')
  glassTint.addColorStop(.69,'#a9c4c310')
  glassTint.addColorStop(1,'#15141704')
  g.fillStyle=glassTint
  g.fillRect(-128,-128,256,256)
  const map=new T.CanvasTexture(face)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  const glass=new T.Mesh(new T.CircleGeometry(1.87,40),new T.MeshStandardMaterial({
    map,emissiveMap:map,emissive:0xffe8ba,emissiveIntensity:.27,metalness:.17,roughness:.4
  }))
  glass.rotation.x=-PI*.5
  glass.position.y=.65
  dial.add(glass)
  const hand=new Part(m)
  hand.box('glow',0xff9935,[0,.68,-.74],[.117,.092,1.76])
  hand.disc('frame',0xb99868,[0,.76,0],.25,.12,[0,0,0])
  const needle=hand.build()
  dial.add(needle)
  return needle
}

export function stencil(parent,text,width,pos,rot,color='#debf82') {
  const paper = document.createElement('canvas')
  paper.width=512
  paper.height=104
  const g=paper.getContext('2d')
  g.font='bold 80px monospace'
  g.textAlign='center'
  g.fillStyle=color
  g.fillText(text,256,82,500)
  const random=seededRandom(7292)
  for(let i=0; i<1800; i++) g.clearRect(random()*512,random()*104,1+random()*2,random()*4)
  const map=new T.CanvasTexture(paper)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  const plate = new T.Mesh(new T.PlaneGeometry(width,width*.203),
    new T.MeshStandardMaterial({map,roughness:.82,transparent:true,depthWrite:false}))
  plate.position.set(...pos)
  plate.rotation.set(...rot)
  parent.add(plate)
}

// Contrasting field finishes on solid, nonfunctional camera props.
export function sidearm(m,broad=false) {
  const part = new Part(m)
  const skin=broad?0xb6b9b6:0x424747
  const bevel=broad?0x8c9292:0x343736
  part.box('rubber',tint[1],[0,-.72,0],[3.39,11.95,5.31],.61,[-.12,0,0])
  part.box('frame',tint[2],[0,4.19,-6.4],[3.91,2.54,20.12],.53,undefined,.29)
  part.box('frame',0x373934,[0,4.15,-14.92],[3.45,2.56,4.16],.45,undefined,.22)
  part.box('rubber',tint[0],[0,5.16,-6.69],[4.21,.62,20.76],.22)
  part.box('frame',skin,[0,6.89,broad?-9.61:-6.68],[broad?5.06:4.39,broad?3.74:3.29,broad?28.16:21.8],
    broad?.68:.32,undefined,.18)
  if(broad){
    part.box('steel',0xc6c8bd,[0,4.23,-10.78],[4.92,2.16,24.97],.56,undefined,.21)
    part.box('steel',0xbcbab0,[0,8.18,-18.32],[3.72,1.45,10.74],.51,undefined,.23)
    for(const side of [-1,1]){
      part.box('frame',0x9e9e94,[side*2.3,6.66,-19.6],[.66,2.86,8.07],.31,[0,0,side*.16])
      part.box('rubber',tint[1],[side*2.03,7.52,4.19],[1.02,.68,2.9],.23,[0,0,-side*.53])
      part.box('steel',0x969b9b,[side*2.36,5.91,3.66],[.87,1.21,2.09],.29)
    }
  }
  part.box('frame',bevel,[0,8.41,-7.82],[3.42,.59,17.15],.22,undefined,.14)
  part.box('frame',0x373b3d,[0,6.83,-16.41],[4.54,3.38,2.65],.37,undefined,.32)
  part.box('frame',tint[1],[0,5.99,-17.5],[4.21,3.96,1.16],.4,undefined,.16)
  for (const side of [-1,1]) {
    const X = side*(broad?2.54:2.2)
    const face = [0,side*PI*.5,0]
    part.box('rubber',tint[1],[X,6.79,-8.3],[.19,2.24,11.36],.085)
    part.box('frame',skin,[X*1.033,6.78,-8.19],[.17,1.93,10.38],.077,undefined,.19)
    for (let j=0; j<5; j++) {
      part.box('rubber',tint[0],[X*1.07,6.75,-12.4+.62*j],[.11,1.22,.32],.052,[-.31,0,0])
    }
    for (let i=0; i<6; i++) {
      part.box('frame',tint[1],[X,6.87,2.86-.77*i],[.37,2.43,.42],.17,[-.21,0,0],.14)
    }
    for (const z of [-15.72, -2.63, 2.45]) {
      part.disc('rubber',tint[0],[X,4.36,z],.26,.28, [0,0,PI*.5])
      part.disc('steel',ash,[X*1.059,4.36,z],.14,.077, [0,0,PI*.5],6)
    }
    part.box('frame',tint[1],[side*1.36,8.86,2.46],[1.15,1.14,2.15],.2,undefined,.12)
    part.disc('trim',0xe4e8de,[side*1.36,8.98,3.56],.146,.098)
    for (let i=0;i<2;i++) {
      part.box('frame',bevel,[X*1.04,6.89,-15.36-i*.49],[.078,2.65,.27],0,[-.05,0,0])
    }
    part.box('frame',tint[1],[X*.97,4.55,-.45],[.51,.91,3.63],.23,undefined,.23)
    part.box('frame',tint[3],[X*1.085,4.59,-.32],[.18,.53,2.48],.088,undefined,.2)
    part.line('frame',tint[1],[[side*1.33,3.12,-6.53],[side*1.3,1.75,-6.39],[side*.66,.87,-4.51],[side*.55,.86,-2.84]],.38)
  }
  part.box('frame',tint[0],[0,8.62,2.18],[3.63,.53,2.36],.16)
  part.box('frame',tint[0],[0,8.97,-15.23],[.74,1.02,1.89],.18)
  part.box('trim',0xf0e5ce,[0,9.14,-14.3],[.34,.48,.085])
  part.box('rubber',tint[0],[0,6.89,4.23],[3.63,2.67,.41],.2)
  part.box('frame',bevel,[0,6.89,4.48],[3.14,2.24,.36],.14,undefined,.1)
  for (let i=0;i<3;i++) {
    part.box('rubber',tint[0],[0,6.25+i*.42,4.66],[1.82,.19,.14],.062)
  }
  part.box('frame',tint[1],[0,4.56,3.65],[3.54,.77,1.58],.34)
  part.box('frame',skin,[0,8.75,-5.26],[2.55,.25,5.39],.11,undefined,.19)
  part.box('frame',tint[1],[0,8.88,-5.26],[2.02,.16,4.68],.08)
  for (let i=0;i<4;i++) part.box('steel',ash,[0,8.99,-3.74-i*.83],[1.7,.095,.28],.045)
  // Rubbed corners and shallow stamped marks catch streetlights.
  for(const side of [-1,1]){
    part.box('steel',bevel,[side*1.85,6.94,4.59],[.28,2.38,.27],.083)
    part.box('frame',skin,[side*1.85,7.68,4.75],[.29,.65,.062],.023)
    part.disc('frame',0x151817,[side*1.82,6.56,4.75],.119,.084,undefined,8)
    for(let i=0;i<4;i++){
      part.box('steel',0x8c8778,[side*1.11,8.37,1.84-i*1.03],[.23,.24,.6],.04,[0,0,side*.26])
    }
  }
  part.box('frame',bevel,[0,4.88,4.18],[2.8,.47,.13],.06)
  part.box('rubber',tint[0],[0,-7.54,1.04],[3.88,1.26,5.64],.3)
  part.box('frame',bevel,[0,-6.89,.89],[3.42,.44,5.15],.16,undefined,.1)
  const gun=part.build()
  stencil(gun,broad?'23674':'17954',4.39,[broad?-2.74:-2.38,6.95,-6.39],[0,-PI*.5,0],broad?'#282b2b':'#c2c3b3')
  return gun
}

// Contoured blade with a separate brushed bevel and exposed silver edge.
export function blade(m) {
  const body = new Part(m)
  body.box('rubber',tint[0],[0,0,0],[3.32,13.26,4.67],.93)
  for(let i=0;i<12;i++) body.box('rubber',tint[2],[0,-6.35+1.08*i,0],[3.68,.89,4.74],.44,[.06,0,-.073])
  for(let i=0;i<7;i++){
    const h=-5.67+i*1.54
    body.line('fabric',0x807257,[[-1.64,h,1.53],[-1.11,h+.14,2.26],[.53,h+.41,2.41],[1.68,h+.74,1.64]],.075)
  }
  body.box('frame',tint[3],[0,-6.94,0],[3.77,1.47,4.83],.43,undefined,.22)
  body.box('frame',ochre,[0,5.75,0],[3.69,.63,4.71],.28,undefined,.14)
  body.box('frame',tint[2],[0,6.59,0],[7.47,1.14,3.45],.47,[0,0,-.17],.29)
  body.box('frame',tint[4],[.25,7.02,0],[4.38,1.05,1.92],.29,undefined,.16)
  const shape = [
    [6.9,-1.77,2.19,.42],[8.76,-1.77,2.19,.42],[9.02,-2.06,2.19,.42],
    [17.22,-2.07,2.22,.38],[21,-2,2.17,.34],[22.94,-1.79,1.62,.27],
    [25.66,-1.29,.45,.19],[28.5,-.55,-.53,.009]
  ]
  const flat = [], uv = [], film = []
  const stops = [0,.045,.3,.86,1], thickness = [0,.18,1,.94,.52]
  function point([y,l,r,w],i,s) {
    flat.push(l+(r-l)*stops[i],y,w*thickness[i]*s)
    uv.push(stops[i]*.78,y*.086)
  }
  for(let i=0;i<4;i++) {
    for(const sign of [-1,1]) {
      flat.length=0
      uv.length=0
      for(let j=0;j<shape.length-1;j++) {
        const front = [[j,i],[j,i+1],[j+1,i],[j+1,i],[j,i+1],[j+1,i+1]]
        for (const [k,l] of sign===1?front:front.reverse()) point(shape[k],l,sign)
      }
      if(sign===1) film.push(...flat)
      const geo = new T.BufferGeometry()
      geo.setAttribute('position',new T.Float32BufferAttribute(flat,3))
      geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
      geo.computeVertexNormals()
      body.add(geo,i<2?'steel':'frame',[0xfffdf1,0xe4e3dc,0x91948f,0xb0b3ab][i])
    }
  }
  flat.length=0
  uv.length=0
  for(let i=0;i<shape.length-1;i++) {
    for(const [k,s] of [[i,1],[i,-1],[i+1,1],[i+1,1],[i,-1],[i+1,-1]]) point(shape[k],4,s)
  }
  const spine = new T.BufferGeometry()
  spine.setAttribute('position',new T.Float32BufferAttribute(flat,3))
  spine.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  spine.computeVertexNormals()
  body.add(spine,'frame',tint[3])
  // Hairline scoring catches brief grazing highlights on the broad face.
  const wear=seededRandom(619)
  for(let i=0;i<25;i++){
    const y=9.6+wear()*9.6
    const z=.42-(y-9.02)*.005
    const x=wear()>.45?.86:-.41
    body.box('steel',wear()>.46?0xc4c8bf:0x67695f,
      [x+wear()*.28,y,z],[.014+wear()*.014,.21+.7*wear(),.019],0,[0,0,.37+wear()*.54])
  }
  for (let j=0;j<6;j++) body.box('rubber',tint[1],[1.41,9.46+j*.56,.41],[.61,.22,.081],0,[0,0,-.31])
  body.box('frame',tint[2],[.11,14.27,.41],[.45,7.62,.089],.035)
  body.box('frame',0x868875,[.44,14.27,.41],[.19,7.62,.076],.024)
  // Worn warm guard, cool brushed steel and etched repair marks.
  for(const sign of [-1,1]){
    body.box('frame',0xb98b47,[sign*2.53,6.59-sign*.42,1.66],[1.58,.49,.18],.069,[0,0,-.17])
    body.disc('steel',0x9ea49c,[sign*2.94,6.59-sign*.5,1.79],.15,.12,undefined,8)
  }
  for(let i=0;i<11;i++)body.box('frame',i%5?0x383e3d:0xaf813d,
    [.82,12.42+i*.457,.406],[i%5?.35:.62,.046,.054],0)
  const knife = body.build()
  stencil(knife,'C.D.',2.41,[.46,8.14,.44],[0,0,0])
  const smear=stainFilm(film,-2.18,4.4,6.9,21.6)
  knife.add(smear)
  return {knife,smear}
}

// Map a wet spatter to the front contour without projecting through the grip.
export function stainFilm(film,left,width,bottom,length) {
  const marks=document.createElement('canvas')
  marks.width=128
  marks.height=512
  const c=marks.getContext('2d'), random=seededRandom(325)
  for(let i=0;i<470;i++) {
    const x=random()**2*123
    const y=random()**1.4*401
    const size=.76+random()**4*13*(1-x/160)
    c.fillStyle=random()>.53?'#6c1109e3':'#4b0904bd'
    c.beginPath()
    c.ellipse(x,y,size,size*(1+random()*3.1),.24+random()*.18,0,tau)
    c.fill()
  }
  const stain=new T.CanvasTexture(marks)
  stain.colorSpace=T.SRGBColorSpace
  const stainUV=[]
  for(let i=0;i<film.length;i+=3) stainUV.push((film[i]-left)/width,(film[i+1]-bottom)/length)
  const surface=new T.BufferGeometry()
  surface.setAttribute('position',new T.Float32BufferAttribute(film,3))
  surface.setAttribute('uv',new T.Float32BufferAttribute(stainUV,2))
  surface.computeVertexNormals()
  const smear=new T.Mesh(surface,new T.MeshStandardMaterial({
    map:stain,transparent:true,depthWrite:false,roughness:.43,polygonOffset:true,
    polygonOffsetFactor:-1,polygonOffsetUnits:-1
  }))
  smear.visible=false
  return smear
}

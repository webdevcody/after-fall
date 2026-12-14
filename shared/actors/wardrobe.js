// Skinned in the Tripo worker's rest pose. A single indexed mesh per outfit
// shares the existing skeleton, so walks, swipes and falls stay synchronized.
import { BufferGeometry, Float32BufferAttribute, Uint8BufferAttribute, Color, Vector3 } from 'three'
import { garmentSurface } from './garment.js'

const { sin,cos,abs,PI,max,min } = Math
const tau = 2 * PI
const ease = (a,b,t) => {
  const f=max(0,min(1,(t-a)/(b-a)))
  return f*f*(3-2*f)
}
const blend=(x,y,f)=>x+(y-x)*f
const c=(hex,k=1)=>new Color(hex).multiplyScalar(k)

function skin(style,rig) {
  const points=[],indices=[],uv=[],color=[],joints=[],weights=[],patches=[]
  const rgb=new Color()
  function joint(name) {
    const i=rig.indexOf(name)
    if(i<0)throw Error('Missing infected joint '+name)
    return i
  }
  const skull=joint('Head'),jaw=joint('Jaw'),neck=joint('Neck')
  const hip=joint('Pelvis'),spine=joint('Spine'),chest=joint('Chest')
  function vertex(p,tint,tie,u,v) {
    const [x,y,z]=p
    const weave=.88+.078*sin(x*211+y*167+z*51)+.055*sin(171*z-y*113)
    const mottling=.92+.12*sin(x*23+y*42+z*29)+.073*cos(z*74+x*17-y*25+style)
    rgb.set(tint).multiplyScalar(weave*mottling)
    color.push(...rgb.toArray().map(f=>Math.round(max(0,min(1,f))*255)),255)
    points.push(x,y,z)
    uv.push(u,v)
    if(p.skin?.length) {
      const total=p.skin.reduce((n,w)=>n+w[1],0)
      let sent=0,accum=0
      for(let j=0;j<4;j++){
        accum+=p.skin[j]?.[1]||0
        const w=Math.round(255*accum/total)-sent
        joints.push(w?p.skin[j][0]:0)
        weights.push(w)
        sent+=w
      }
      return
    }
    let a,b,t=0
    if(tie==='head'){a=b=skull}
    else if(tie==='jaw'){a=jaw;b=skull;t=ease(1.497,1.59,y)}
    else if(tie==='cowl'){a=neck;b=skull;t=ease(1.408,1.57,y)}
    else if(y<1.098){a=hip;b=spine;t=ease(.905,1.095,y)}
    else {a=spine;b=chest;t=ease(1.093,1.31,y)}
    const f=Math.round(255*t)
    joints.push(f===255?0:a,f===0||b===a?0:b,0,0)
    weights.push(255-f,f,0,0)
  }
  // Sample the two directions of a continuous cloth panel. This topology
  // lets seams, strips and folded edges follow the same skin deformation.
  function grid(nx,ny,sample,tone,tie='head',reverse=false) {
    const base=points.length/3
    patches.push({base,nx,ny})
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      const u=i/nx,v=j/ny,p=sample(u,v,j,i)
      const tint=typeof tone==='function'?tone(u,v,p,j,i):tone
      vertex(p,tint,tie,u,v)
      if(i===nx||j===ny)continue
      const a=base+j*(nx+1)+i,b=a+1,d=a+nx+1,e=d+1
      if(reverse)indices.push(a,d,b,b,d,e)
      else indices.push(a,b,d,b,e,d)
    }
  }
  function profile(segments,rows,tone,tie='head',deform) {
    grid(segments,rows.length-1,(u,v,j)=>{
      const [y,w,d,z=.042,x=-.024]=rows[j],a=(u-.5)*tau
      const p=[x+sin(a)*w,y,z+cos(a)*d]
      return deform?deform(p,a,v,j):p
    },tone,tie)
  }
  function ellipsoid(center,r,tone,tie='head',n=10,m=6) {
    const [x,y,z]=center
    grid(n,m,(u,v)=>{
      const a=tau*u,b=(v-.5)*3.122
      return [x+r[0]*sin(a)*cos(b),y+r[1]*sin(b),z+r[2]*cos(a)*cos(b)]
    },tone,tie)
  }
  function cord(path,width,tone,tie='head',steps=5) {
    const p=path.map(a=>new Vector3(...a)),across=[],along=[]
    for(let i=0;i<p.length;i++){
      const t=p[min(p.length-1,i+1)].clone().sub(p[max(0,i-1)]).normalize()
      const axis=i?across[i-1]:abs(t.z)<.92?new Vector3(0,0,1):new Vector3(1,0,0)
      const side=axis.clone().addScaledVector(t,-axis.dot(t)).normalize()
      across.push(side)
      along.push(t.clone().cross(side))
    }
    grid(steps,p.length-1,(u,v,j)=>{
      const r=typeof width==='function'?width(v):width
      return p[j].clone().addScaledVector(across[j],r*cos(u*tau)).addScaledVector(along[j],r*sin(u*tau)).toArray()
    },tone,tie)
  }
  function finish() {
    const geometry=new BufferGeometry()
    geometry.setAttribute('position',new Float32BufferAttribute(points,3))
    geometry.setAttribute('uv',new Float32BufferAttribute(uv,2))
    geometry.setAttribute('color',new Uint8BufferAttribute(color,4,true))
    geometry.setAttribute('skinIndex',new Uint8BufferAttribute(joints,4))
    geometry.setAttribute('skinWeight',new Uint8BufferAttribute(weights,4,true))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    geometry.computeBoundingBox()
    geometry.userData.panels=patches
    return geometry
  }
  return {profile,grid,ellipsoid,cord,finish}
}

const panels=[
  null,
  [0xbe5b20,0x432f21,.013,.934],
  [0x85733c,0x413c2c,.014,.903],
  [0x61928a,0x303d3c,.011,.921],
  [0x30475b,0xb59968,.012,.946],
  [0xab9674,0x63432e,.014,.927],
  [0x485043,0x2a2b24,.015,.919],
  [0x43343c,0x241c21,.013,.892]
]

function jacket({grid},style,fit) {
  const [base,trim,lining,bottom]=panels[style]
  function panel(a,v,lift=0) {
    const top=1.469-.279*ease(.676,.878,abs(sin(a)))-.088*max(0,cos(a))**11+.008*sin(3*a+style)
    const hem=bottom+.017*sin(a*4+style)+.006*sin(a*11-.7)+.014*sin(a+style)
    const y=blend(hem,top,v)
    const fold=.0027*sin(a*9+1.7*y+style)+.002*sin(13*a-3*y)
      +.003*sin(52*y+1.45*sin(4*a)+style)
    return fit(a,y,lining+.003+fold+lift*.65+.005*(1-v)**4)
  }
  const shell=(u,v)=>panel((u-.5)*tau,v)
  grid(32,17,shell,(u,v,p)=>{
    const [x,y,z]=p
    const patch=.5+.5*sin(y*27+x*43+sin(z*61)+style)
    const damp=.57+.43*ease(0,.27,v)
    const shade=c(base,damp*(.7+.2*patch+.11*cos(u*32*PI)))
    if(v>.44&&z>0&&x<-.02&&x>-.19&&patch<.49)shade.lerp(c(0x51241e),.64)
    return shade
  },'body')
  // Edge binding, shirt placket and short raised collar.
  for(const edge of [0,.973])grid(32,1,(u,v)=>panel((u-.5)*tau,edge+v*.021,.0037),trim,'body')
  grid(4,17,(u,v)=>panel((u-.5)*.046,v,.009),trim,'body')
  function patch(x0,x1,low,high,colour,rise=.009) {
    grid(4,4,(u,v)=>panel(blend(x0,x1,u),blend(low,high,v),rise),colour,'body')
  }
  function sash(t0,t1,width,colour,rise=.009) {
    grid(3,24,(u,v)=>panel(blend(t0,t1,v)+(u-.5)*width,.065+.871*v,rise+.007),colour,'body')
  }
  if(style===1)for(const h of [.219,.322])grid(32,2,(u,v)=>panel((u-.5)*tau,h+v*.066,.011),0xc0bfac,'body')
  for(const s of [-1,1]) {
    // Continue over each shoulder, leaving the outside open so raised arms
    // pivot independently of the neckline. The ends reuse the shell weights.
    grid(4,10,(u,v)=>{
      const a=PI/16*(2+2*u)
      const f=panel(a*s,.946,.005),b=panel((PI-a)*s,.946,.005)
      const k=sin(PI*v)
      const p=[blend(blend(f[0],b[0],v),(.11+.059*u)*s,k),
        blend(f[1],b[1],v)+(.061-.016*u)*k,blend(f[2],b[2],v)+.003*cos(PI*v)]
      if(v===0||v===1)p.skin=(v?b:f).skin
      return p
    },u=>u===0||u===1?trim:base,'body',s<0)
    if(style===1){
      const a=s*.52
      sash(a,s*.455,.179,0xaaa88d)
      sash(a,s*.455,.096,0xcdccbf,.013)
    }
    if(style===5||style===6) {
      sash(.424*s,.655*s,.208,trim,.014)
      patch(s*.57-.104,s*.57+.104,.548,.667,0x887358,.022)
      patch(s*.57-.07,s*.57+.07,.577,.638,0x252d2a,.028)
    }
    if(style!==3&&style!==1){
      const a=s*.596
      patch(a-.207,a+.21,.359,.539,c(base,.71))
      patch(a-.21,a+.21,.515,.569,c(base,1.21),.019)
      patch(a-.033,a+.033,.526,.548,trim,.027)
    }
  }
  if(style===2||style===7)sash(-.79,.703,.221,0x372c23,.029)
  if(style===3||style===4) {
    patch(.24,.655,.617,.756,style===3?0xebe3cf:0xcaad79,.02)
    patch(.285,.608,.64,.683,0x434539,.025)
    if(style===3){
      patch(.292,.395,.699,.77,0x873127,.026)
      patch(.26,.43,.716,.749,0x873127,.029)
    }
  }
  if(style===6||style===7)for(let j=0;j<3;j++){
    const a=.235+j*.101
    grid(16,2,(u,v)=>panel((u-.5)*2.15,a+v*.056,.018),j===1?0x524738:0x34382d,'body')
  }
}

function cap({profile,grid,cord,ellipsoid},kind) {
  const line=kind===1
  const cloth=line?0xd89939:0x82342a
  const tilt=(p,a)=>[p[0],p[1]+.023*cos(a)-.09*p[0],p[2]]
  profile(28,[[1.677,.093,.114],[1.68,.128,.15],[1.70,.129,.149],[1.741,.12,.143],[1.785,.095,.115],[1.809,.054,.069],[1.818,.001,.001]],
    (u,v)=>c(cloth,.78+.18*cos(37.7*u)+(v<.25?-.22:.08)),'head',tilt)
  if(line) {
    profile(32,[[1.682,.127,.155],[1.673,.145,.184],[1.68,.144,.182],[1.69,.126,.153]],0x9e6724,'head',tilt)
    for(const s of [-1,0,1])cord([[-.024+s*.047,1.752,.181],[-.024+s*.048,1.801,.107],[-.024+s*.045,1.819,.032],[-.024+s*.049,1.776,-.066]],.008,0xd39946)
    profile(28,[[1.701,.131,.153],[1.727,.128,.151]],0x3b3028,'head',tilt)
    ellipsoid([-.027,1.734,.202],[.043,.027,.021],0x302d29)
    ellipsoid([-.027,1.734,.22],[.027,.015,.009],0xa4ae98)
  } else {
    grid(16,4,(u,v)=>{
      const a=u*2-1
      return [-.025+a*(.112-.024*v*v),1.711-.03*a*a-.008*v-.008*a,.117+.14*v-.058*a*a*v]
    },0x67231d)
    grid(8,4,(u,v)=>{
      const a=(u-.5)*.67
      return [-.024+sin(a)*.126,1.718+.054*v,.042+cos(a)*(.155-.022*v)]
    },0xd5b781)
    for(const s of [-1,1])cord([[-.024+s*.021,1.723,.201],[-.024,1.761,.186]],.0048,0x733424)
    ellipsoid([-.024,1.819,.034],[.014,.007,.014],0x402525)
  }
}

function hood({grid,cord}) {
  const rim=(u,v)=>{
    const a=(u-.5)*tau
    const h=cos(a),r=.122+.014*v
    return [-.025+r*sin(a),1.632+h*(.18+.009*v),.162+.068*h+.014*v+.008*sin(8*a)]
  }
  grid(34,12,(u,v)=>{
    const a=(u-.5)*tau,p=rim(u,0),h=cos(a)
    const w=.106+.049*sin(v*PI)
    return [blend(p[0],-.019+w*sin(a),v)+.006*sin(a*11+v*2),
      blend(p[1],1.47+.034*h,v)+max(0,h)*sin(v*PI)*.187,
      blend(p[2],-.092,v)-.069*sin(v*PI)]
  },(u,v)=>c(0x74613e,.8+.25*sin(u*53-v*2)),'cowl')
  grid(34,2,rim,0x483d26,'cowl')
  for(const s of [1,-1]) {
    const u=.5+s*.417,r=rim(u,1)
    cord([r,[s*.084-.023,1.481,.144],[s*.067-.026,1.407,.184],[s*.069-.017,1.356,.193]],.005,0xaba082,'cowl')
  }
}

function wool({profile}) {
  const curve=(p,a,v)=>[p[0]-.035*v*v,p[1]+.013*cos(a)+.145*p[0],p[2]-.017*v]
  profile(50,[[1.668,.115,.139],[1.672,.127,.154],[1.706,.127,.155],[1.715,.12,.148],[1.765,.117,.142],[1.809,.082,.089],[1.831,.046,.052],[1.842,.002,.002]],
    (u,v)=>c(v<.4?0x645d4c:0x4b4a42,.78+.19*cos(u*25*tau)),'head',curve)
}

function hair({grid},style) {
  const long=style===3,grey=style===5
  const shade=long?0x2d211f:grey?0x756e5e:0x413330
  let seed=style+79
  const random=()=>((seed=Math.imul(seed,48271)>>>0)/4294967296)
  const sideCount=long?63:36
  for(let j=0;j<sideCount;j++){
    const s=j%2?1:-1
    const phase=random()
    const a=s*(.646+phase*2.47)
    const reach=long?.195+random()*.177:.083+random()*.068
    const start=long?1.794:1.757
    const width=.108+random()*.188
    const swing=.008+random()*.019
    const hue=c(shade,.46+random()*.95)
    grid(2,5,(u,v)=>{
      const t=a+(u-.5)*width*(1-.82*v)+s*.134*sin(v*4+j)
      const r=min(1,.46+1.6*v)+.05*sin(v*6+j)
      return [-.024+sin(t)*(.129*r)+s*swing*v,start-reach*v+s*.013*cos(a)-.018*(u-.5)**2,
        .038+cos(t)*(.148*r)-.009*v+.017*sin(j+v*5)]
    },u=>hue.clone().multiplyScalar(.47+.67*sin(u*PI)))
  }
}

function beard({grid},style) {
  const grey=style===4||style===5
  const tone=grey?0x8b8371:0x362621
  for(let j=0;j<31;j++) {
    const a=(j-15)*.087
    const root=1.53+.08*abs(sin(a))
    const length=(style===4?.128:.069)*(.71+.26*cos(a))+.013*sin(j*1.83)
    grid(2,4,(u,v)=>{
      const t=a+(u-.5)*.21*(1-.77*v)
      return [-.02+.091*sin(t)*(1-.36*v)+.003*sin(v*7+j),root-length*v,
        .065+.12*cos(t)+.009*sin(v*2+j)*v+.006*sin(t*14)]
    },u=>c(tone,.54+.34*sin(u*PI)+.22*cos(j*2.21)),'jaw')
  }
}

function medical({grid,cord}) {
  grid(16,10,(u,v)=>{
    const a=(u-.5)*2.2
    return [-.019+.109*sin(a),1.507+.117*v+.017*cos(a*2.1)*v,
      .085+(.132+.005*sin(v*8*PI))*cos(a)-.01*(1-v)]
  },(u,v)=>c(v>.89||v<.07?0x979684:0xb6c4bb,.75+.22*cos(v*8*PI)-.42*ease(.38,.59,u)*(1-v)),'jaw')
  for(const s of [1,-1])cord([[-.022+s*.085,1.608,.149],[-.022+s*.11,1.641,.064],[-.024+s*.105,1.583,.055],[-.022+s*.085,1.528,.149]],.003,0xccc4ac)
}

function eyes({cord,ellipsoid},style) {
  if(style===5) {
    for(const s of [1,-1]){
      const ring=[]
      for(let j=0;j<=14;j++){
        const a=tau*j/14
        ring.push([-.028+s*.043+.038*cos(a),1.664+.029*sin(a)-.005*s,.172-.014*s*cos(a)])
      }
      cord(ring,.0038,0x58513d)
      cord([[-.026+s*.08,1.665,.158],[-.024+s*.113,1.656,.05]],.0039,0x4d4335)
    }
    cord([[-.038,1.669,.172],[-.022,1.67,.176],[-.013,1.669,.171]],.0037,0x68604f)
  } else {
    ellipsoid([-.067,1.674,.152],[.037,.03,.017],0x302124)
    cord([[-.127,1.658,.052],[-.102,1.68,.142],[-.06,1.675,.166],[.013,1.692,.167],[.071,1.708,.087]],.006,0x35292c)
  }
}

function filterMask({profile,cord,ellipsoid}) {
  profile(20,[[1.485,.039,.043,.141],[1.515,.076,.075,.137],[1.567,.095,.073,.141],[1.614,.086,.068,.138],[1.645,.038,.051,.134],[1.65,.012,.03,.133]],0x2b302c)
  for(const s of [1,-1]){
    cord([[-.02+s*.066,1.61,.152],[-.021+s*.11,1.65,.058],[-.022+s*.099,1.643,-.033]],.011,0x413d2c)
    ellipsoid([-.018+s*.09,1.548,.183],[.04,.041,.039],0x85775a)
    ellipsoid([-.019+s*.093,1.553,.205],[.036,.036,.026],0x3b3b35)
  }
  ellipsoid([-.021,1.549,.216],[.035,.035,.022],0x171914)
  for(let i=-2;i<=2;i++)cord([[-.043,1.55+i*.008,.235],[-.002,1.55+i*.008,.235]],.0028,0x756c52)
}

// Swept, split layers grow from the shoulder blades. Their dark roots
// stay under the shirt and the pale, frayed edges catch the rooftop light.
// Nothing is attached to a removable limb.
function mantle({grid}) {
  for(let i=0;i<17;i++){
    const f=(i-8)/8,x=f*.175
    const y=1.414-.056*f*f+.022*sin(i*3.9)
    const spread=.155*f+.038*sin(i*4.89)
    const len=.245+.064*cos(i*1.71)-.088*abs(f)
    const rise=.162-.018*f*f+.055*sin(i*2.16)
    grid(6,7,(u,v)=>{
      const a=tau*u,taper=(.56+.44*sin(v*PI))*(1-v**2.4)
      const w=.038*taper+.0007
      return [x+spread*v+sin(a)*w+.024*sin(v*4+i)*v,
        y+rise*v+.039*sin(v*PI)+cos(a)*w*.53,
        -.04-v*len+.017*sin(2*a)*taper-.013*sin(v*5+i)]
    },(u,v)=>c(0x1f2e38).lerp(c(i%4===0?0x738f98:0xadbec1),
      ease(.24,1,v)*(.38+.57*abs(cos(u*tau)))),'body')
  }
  for(let i=0;i<21;i++){
    const x=(i-10)*.0063,root=1.721+.01*cos(i*1.646)
    const swept=.213+.051*sin(i*4.93)
    const side=.041*sin(i*2.83)
    grid(4,6,(u,v)=>{
      const w=.007*(1-v*.983),a=tau*u
      return [x-.02+sin(a)*w+side*v+.029*v*v,
        root+.087*sin(PI*v)-.049*v*v+cos(a)*w,
        .066-swept*v+.007*sin(7*v+i)]
    },(u,v)=>c(i%4===0?0x505f5f:0x293640,.9+.34*sin(tau*u+v*4)))
  }
}

export function wardrobeGeometry(style,rig,body) {
  const model=skin(style,rig)
  if(style===9) {
    mantle(model)
    return model.finish()
  }
  jacket(model,style,garmentSurface(body))
  if(style===1||style===4)cap(model,style)
  if(style===2)hood(model)
  if(style===3||style===5||style===6)hair(model,style)
  if(style===7)wool(model)
  if(style===1||style===4||style===5)beard(model,style)
  if(style===3)medical(model)
  if(style===5||style===7)eyes(model,style)
  if(style===6)filterMask(model)
  return model.finish()
}

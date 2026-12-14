// Original search-and-rescue uniform in metres, +Z forward. Each piece is
// welded into one indexed skin, batched by surface rather than by garment.
import {BufferGeometry, Float32BufferAttribute, Color, CylinderGeometry, Vector3,
  Euler, Quaternion, SphereGeometry, TubeGeometry, CatmullRomCurve3, PlaneGeometry} from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {joints} from './motion.mjs'

const {sin,cos,PI,max,min}=Math
const ids=Object.fromEntries(joints.map((bone,i)=>[bone.name,i]))
const clamp=x=>max(0,min(1,x))
const ink=0x242724, boot=0x33352e, trim=0x4d534a, seal=0x161c1b
const shell=0x535952, web=0x626254, pale=0xe0e2cc, amber=0xd68f39
const vector=(...args)=>new Vector3(...args)
const tau=2*PI

function section(rows,segments,crease) {
  const points=[],uv=[],indices=[]
  for(const [row,[y,x,z,rx,rz,exponent=.86]] of rows.entries()) {
    for(let col=0;col<=segments;col++){
      const t=col/segments,a=tau*t
      const superellipse=n=>Math.sign(n)*Math.abs(n)**exponent
      const fold=crease*(.55*sin(a*5+31*y)+.3*cos(a*3-57*y)+.22*sin(a*9+11*y))
      points.push(x+(rx+fold)*superellipse(sin(a)),y+.73*fold,z+(rz+fold)*superellipse(cos(a)))
      uv.push(t*max(1,Math.round(rx*25)),y*4.2)
      const i=row*(segments+1)+col
      if(row&&col<segments)indices.push(i-segments-1,i-segments,i,i,i-segments,i+1)
    }
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(points,3))
  g.setAttribute('uv',new Float32BufferAttribute(uv,2))
  g.setIndex(indices)
  g.computeVertexNormals()
  // Average the two sides of the UV seam so the front stays smooth.
  const n=g.attributes.normal
  for(let row=0;row<rows.length;row++){
    const i=row*(segments+1),j=i+segments
    const v=vector().fromBufferAttribute(n,i).add(vector().fromBufferAttribute(n,j)).normalize()
    n.setXYZ(i,...v.toArray())
    n.setXYZ(j,...v.toArray())
  }
  return g
}

export function outfit(){
  const position=[],normal=[],color=[],uv=[],skinIndex=[],skinWeight=[]
  // Spawn samples painted(c) but can omit COLOR_0 on skinned meshes.
  // Retain light dirt in vertex colors and bake essential colors into UV tiles.
  const palettes=[[],[]],tileCount=4
  const surfaces=Array.from({length:7},()=>[])
  function add(shape,slot,tint,binding,center=[0,0,0],angle=[0,0,0],size=[1,1,1]){
    let g=shape
    if(!g.index)g=mergeVertices(g)
    g.scale(...size)
    g.applyQuaternion(new Quaternion().setFromEuler(new Euler(...angle)))
    g.translate(...center)
    const {position:p,normal:n,uv:tex}=g.attributes
    const start=position.length/3
    const tones=palettes[slot<2?0:1]
    let tile=tones.indexOf(tint)
    if(tile===-1)tile=tones.push(tint)-1
    if(tile>=tileCount**2)throw Error('Too many clothing tones')
    const us=[],vs=[]
    for(let i=0;i<p.count;i++){us.push(tex.getX(i));vs.push(tex.getY(i))}
    const u0=min(...us),v0=min(...vs)
    const du=max(.001,max(...us)-u0),dv=max(.001,max(...vs)-v0)
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
      position.push(x,y,z)
      normal.push(n.getX(i),n.getY(i),n.getZ(i))
      if(slot===5)uv.push(us[i],vs[i])
      else uv.push((tile%tileCount+.1+.8*(us[i]-u0)/du)/tileCount,
        (Math.floor(tile/tileCount)+.1+.8*(vs[i]-v0)/dv)/tileCount)
      const creases=.067*cos(59*y+15*x)*sin(36*z+41*y)
      const dirt=clamp((.46-y)*1.8)*(.43+.24*sin(x*81+z*69)*cos(y*51))
      const value=(.91+.09*n.getY(i)+creases)*(1-dirt*.6)
      const shade=Math.round(255*clamp(value))
      color.push(shade,shade,shade,255)
      const [a,b,w]=typeof binding==='string'?[binding,binding,0]:binding(y,x,z)
      const blend=Math.round(255*clamp(w))
      skinIndex.push(ids[a],ids[b],0,0)
      skinWeight.push(255-blend,blend,0,0)
    }
    for(const i of g.index.array)surfaces[slot].push(start+i)
  }
  function rings(binding,slot,tint,rows,fold=0,n=20){
    add(section(rows,n,fold),slot,tint,binding)
  }
  function pad(binding,slot,tint,p,size,r=.004,angle){
    const g=new RoundedBoxGeometry(...size,1,min(r,...size.map(x=>x*.46)))
    add(g,slot,tint,binding,p,angle)
  }
  function oval(binding,slot,tint,p,size,angle){
    add(new SphereGeometry(1,16,10),slot,tint,binding,p,angle,size)
  }
  function disc(binding,slot,tint,p,r,h,angle=[PI/2,0,0]){
    add(new CylinderGeometry(r,r,h,16),slot,tint,binding,p,angle)
  }
  function seam(binding,slot,tint,path,r=.004){
    const line=new CatmullRomCurve3(path.map(p=>vector(...p)))
    add(new TubeGeometry(line,path.length*2,r,5,false),slot,tint,binding)
  }
  function label(p,w,h,back=false){
    add(new PlaneGeometry(w,h),5,0xffffff,'Chest',p,[0,back?PI:0,0])
  }
  const trunk=y=>y<1.12?['Pelvis','Spine',(y-.96)/.16]:['Spine','Chest',(y-1.12)/.146]
  // Ripstop jacket tapers at the waist, then bunches around the carrier.
  rings(trunk,0,shell,[
    [.81,0,-.011,.152,.09],[.847,0,-.015,.185,.124],[.91,0,-.012,.194,.134],
    [.93,0,-.011,.194,.137],[.964,0,-.01,.178,.122],[1.012,0,-.005,.186,.13],
    [1.048,0,-.003,.161,.112],[1.081,0,0,.175,.117],[1.13,0,0,.166,.111],
    [1.206,0,.003,.19,.127],[1.287,0,.004,.195,.134],[1.375,0,.004,.222,.136],
    [1.419,0,.006,.222,.114],[1.458,0,.007,.197,.109],[1.49,0,.016,.09,.089]
  ],.006,32)
  rings(trunk,1,0xd9b77f,[
    [1.058,0,0,.169,.119],[1.069,0,0,.186,.127],[1.116,0,0,.184,.129],
    [1.17,0,.006,.19,.133],[1.25,0,.006,.203,.144],[1.342,0,.004,.217,.148],
    [1.4,0,0,.186,.143],[1.455,0,.005,.141,.111]
  ],.003,28)
  rings('Pelvis',3,ink,[[.967,0,-.006,.19,.135],[.98,0,-.006,.197,.133],
    [1.028,0,-.006,.197,.132],[1.038,0,-.006,.183,.127]])
  pad('Pelvis',3,trim,[0,1.002,.13],[.078,.047,.021],.007)
  pad('Pelvis',3,ink,[0,1.002,.142],[.048,.027,.007])
  seam(trunk,3,ink,[[0,1.033,.124],[0,1.185,.146],[0,1.331,.161],[0,1.432,.126]],.007)
  // Collar, hood, visor, contoured face seal and two filter cartridges.
  rings('Chest',0,boot,[[1.395,0,.021,.093,.098],[1.458,0,.013,.159,.132],
    [1.481,0,.008,.162,.135],[1.508,0,.01,.135,.118],[1.535,0,.012,.112,.102]],.008)
  rings('Head',0,shell,[
    [1.489,0,.026,.078,.096],[1.522,0,.022,.103,.115],[1.578,0,.029,.122,.134],
    [1.657,0,.027,.125,.137],[1.724,0,.024,.12,.123],[1.768,0,.025,.094,.097],
    [1.794,0,.021,.062,.068],[1.806,0,.021,.014,.018],[1.807,0,.021,.002,.002]
  ],.004,28)
  oval('Head',3,seal,[0,1.637,.112],[.114,.126,.077])
  rings('Head',1,0xcab277,[
    [1.695,0,.025,.128,.141],[1.719,0,.026,.131,.142],
    [1.771,0,.022,.112,.116],[1.804,0,.023,.066,.074],[1.818,0,.02,.004,.004]
  ],0,28)
  rings('Head',3,ink,[[1.683,0,.026,.136,.144],[1.695,0,.034,.139,.156],[1.708,0,.026,.132,.148]])
  pad('Head',3,seal,[0,1.717,.164],[.082,.044,.039],.011)
  pad('Head',6,pale,[0,1.716,.185],[.063,.024,.006])
  oval('Head',3,ink,[0,1.654,.148],[.123,.06,.059])
  oval('Head',4,0x476476,[0,1.655,.154],[.115,.05,.058])
  pad('Head',3,trim,[0,1.566,.176],[.083,.085,.043],.02,[.23,0,0])
  for(let i=-2;i<=2;i++)pad('Head',3,seal,[0,1.56+i*.01,.2+i*.002],[.053,.005,.006])
  for(const side of [-1,1]){
    disc('Head',3,ink,[side*.072,1.565,.168],.04,.045,[PI/2,0,-side*.55])
    disc('Head',3,trim,[side*.084,1.565,.186],.033,.01,[PI/2,0,-side*.55])
    disc('Head',3,seal,[side*.089,1.565,.191],.027,.008,[PI/2,0,-side*.55])
    pad('Head',3,ink,[side*.122,1.642,.016],[.035,.096,.065],.016)
    pad('Head',2,pale,[side*.14,1.652,.019],[.005,.018,.056])
    seam('Head',3,trim,[[side*.054,1.698,.161],[side*.104,1.678,.147],[side*.12,1.674,.105]],.005)
  }
  // Frame-supported pack with a shaped cover, compression webbing and radio.
  pad('Chest',3,ink,[0,1.26,-.148],[.328,.435,.084],.032,[.088,0,0])
  pad('Chest',0,0x676959,[0,1.251,-.2],[.299,.393,.145],.05,[.091,0,0])
  pad('Chest',1,0xc19b6f,[0,1.366,-.246],[.297,.165,.077],.03,[.15,0,0])
  pad('Chest',3,ink,[0,1.363,-.286],[.153,.106,.012],.01)
  label([0,1.363,-.294],.13,.087,true)
  pad('Chest',2,pale,[0,1.287,-.284],[.24,.024,.011])
  pad('Chest',3,trim,[0,1.157,-.256],[.258,.164,.074],.023)
  for(let i=0;i<3;i++)pad('Chest',0,ink,[0,1.115+.034*i,-.294],[.229,.019,.005])
  pad('Chest',3,ink,[.138,1.408,-.155],[.049,.121,.062],.013)
  seam('Chest',3,seal,[[.145,1.463,-.171],[.15,1.537,-.176],[.148,1.658,-.196]],.005)
  for(const side of [-1,1]){
    const s=side
    pad('Chest',3,ink,[s*.102,1.267,-.289],[.025,.327,.013],.004,[.04,0,0])
    pad('Chest',3,trim,[s*.102,1.24,-.302],[.04,.05,.014])
    pad('Chest',3,seal,[s*.102,1.24,-.31],[.023,.03,.005])
    seam('Chest',0,ink,[[s*.105,1.38,-.187],[s*.145,1.471,-.095],[s*.145,1.475,.044],
      [s*.143,1.421,.106],[s*.141,1.329,.133],[s*.165,1.171,.103]],.026)
    seam('Chest',2,pale,[[s*.143,1.443,.114],[s*.144,1.399,.142],[s*.143,1.331,.159]],.011)
    pad('Chest',3,boot,[s*.148,1.267,.139],[.058,.083,.033],.011,[0,s*.31,0])
    pad('Chest',3,trim,[s*.148,1.269,.16],[.047,.045,.015])
    pad(trunk,0,trim,[s*.073,1.158,.141],[.11,.134,.056],.012)
    pad(trunk,0,boot,[s*.073,1.195,.165],[.111,.049,.021])
    pad(trunk,3,ink,[s*.073,1.161,.177],[.027,.055,.013])
    pad('Pelvis',3,trim,[s*.179,.964,.044],[.079,.126,.107],.018,[0,-s*.21,0])
    pad('Pelvis',3,ink,[s*.184,.98,.047],[.082,.024,.117])
  }
  pad('Chest',3,ink,[-.062,1.309,.162],[.1,.078,.012])
  label([-.062,1.309,.169],.092,.067)
  pad('Chest',0,boot,[.068,1.308,.163],[.073,.077,.023])
  for(let i=0;i<4;i++)pad('Chest',3,ink,[.068,1.294+i*.009,.178],[.052,.005,.004])
  pad('Chest',2,pale,[.068,1.332,.178],[.043,.008,.004])
  for(const side of [-1,1]){
    const s=side, suffix=side>0?'L':'R'
    const upper='UpperArm'+suffix, fore='LowerArm'+suffix, hand='Hand'+suffix
    const arm=y=>y>1.33?[upper,'Chest',(y-1.33)/.21]:
      y>1.018?[fore,upper,(y-1.049)/.126]:[hand,fore,(y-.826)/.066]
    const leg=y=>y<.197?['Foot'+suffix,'Shin'+suffix,(y-.106)/.083]:
      y<.74?['Shin'+suffix,'Thigh'+suffix,(y-.454)/.108]:
      ['Thigh'+suffix,'Pelvis',(y-.824)/.156]
    const tube=(binding,mat,c,rows,k=.004,n=20)=>rings(binding,mat,c,
      rows.map(([y,x,z,w,h])=>[y,x*s,z,w,h]),k,n)

    // Arm shell from elastic wrist to the inset shoulder seam.
    tube(arm,0,shell,[
      [.85,.265,.012,.044,.045],[.896,.264,.014,.056,.055],[.91,.264,.012,.06,.059],
      [.928,.263,.009,.053,.054],[.951,.261,.008,.06,.058],[1.015,.258,.005,.067,.069],
      [1.045,.258,.003,.072,.069],[1.065,.258,.002,.065,.06],[1.086,.258,0,.068,.067],
      [1.114,.256,0,.064,.068],[1.155,.253,0,.063,.064],[1.182,.251,0,.071,.069],
      [1.208,.248,0,.067,.068],[1.27,.239,0,.071,.075],[1.348,.234,0,.079,.09],
      [1.401,.226,0,.087,.098],[1.439,.219,0,.076,.086],[1.464,.209,0,.045,.05],
      [1.475,.204,0,.007,.012]
    ])
    tube(upper,1,0xc8ab7b,[[1.224,.247,0,.074,.076],[1.275,.242,0,.08,.085],
      [1.325,.238,0,.085,.094],[1.35,.236,0,.084,.094]],.002)
    tube(upper,2,pale,[[1.253,.245,0,.081,.085],[1.282,.242,0,.084,.09]],0)
    tube(fore,3,ink,[[.845,.265,.016,.045,.045],[.855,.265,.016,.051,.053],
      [.89,.264,.013,.055,.056],[.895,.264,.012,.049,.051]],0)
    if(side===1){
      disc(fore,3,seal,[.314,.876,.009],.026,.015,[0,0,-PI/2])
      disc(fore,4,0x4e685b,[.323,.876,.009],.021,.004,[0,0,-PI/2])
    }
    tube(hand,3,boot,[[.742,.262,.029,.014,.029],[.761,.265,.024,.027,.052],
      [.803,.265,.024,.032,.053],[.851,.266,.021,.037,.044],[.866,.265,.018,.025,.038]],0,16)
    pad(hand,3,trim,[s*.295,.805,.027],[.011,.054,.073],.006)
    for(let i=0;i<4;i++){
      const z=-.011+.024*i
      seam(hand,3,ink,[[s*.277,.792,z],[s*.28,.755,z],[s*.263,.735+.005*Math.abs(i-2),z],
        [s*.238,.751,z]],.012)
    }
    seam(hand,3,boot,[[s*.244,.835,.045],[s*.229,.808,.062],[s*.231,.773,.049]],.016)

    // Cargo trousers, articulated kneepads and layered soles.
    tube(leg,0,0x454942,[
      [.168,.105,.004,.065,.059],[.209,.105,.003,.076,.07],[.228,.105,0,.071,.071],
      [.248,.105,-.004,.084,.085],[.275,.105,-.008,.076,.08],[.323,.105,-.009,.085,.083],
      [.391,.105,-.008,.083,.084],[.435,.105,-.006,.076,.078],[.453,.105,-.003,.082,.085],
      [.485,.105,0,.074,.079],[.516,.105,.003,.078,.088],[.544,.105,0,.081,.089],
      [.574,.105,-.002,.087,.091],[.605,.105,0,.084,.089],[.652,.105,.001,.09,.103],
      [.715,.105,0,.095,.114],[.776,.105,-.006,.103,.114],[.859,.102,-.01,.106,.124],
      [.923,.096,-.005,.098,.12],[.962,.093,-.002,.078,.087]
    ],.007,24)
    const thigh='Thigh'+suffix, shin='Shin'+suffix, foot='Foot'+suffix
    pad(thigh,0,shell,[s*.189,.734,.005],[.064,.157,.15],.014)
    pad(thigh,0,trim,[s*.216,.777,.005],[.022,.069,.156],.009)
    pad(thigh,3,ink,[s*.227,.744,.005],[.01,.069,.023])
    pad(leg,3,seal,[s*.105,.504,.079],[.145,.163,.061],.03)
    pad(leg,3,trim,[s*.105,.505,.109],[.118,.122,.04],.018)
    for(const y of [.48,.508,.536])pad(leg,3,boot,[s*.105,y,.13],[.084,.009,.005])
    tube(shin,3,boot,[[.401,.105,-.007,.085,.085],[.426,.105,-.006,.086,.086]],0)
    tube(shin,2,0xaaad99,[[.249,.105,-.008,.087,.088],[.264,.105,-.008,.087,.088]],0)
    tube(foot,3,ink,[[.009,.105,.041,.081,.146],[.058,.105,.041,.082,.143],
      [.091,.105,.027,.079,.143],[.112,.105,-.003,.075,.103],
      [.157,.105,-.009,.074,.085],[.192,.105,-.009,.073,.081],
      [.208,.105,-.009,.081,.086],[.225,.105,-.009,.072,.083]],.002)
    pad(foot,3,seal,[s*.105,.025,.045],[.169,.05,.301],.02)
    pad(foot,3,boot,[s*.105,.066,.139],[.155,.068,.117],.029)
    for(let i=0;i<5;i++){
      const h=.109+i*.017
      seam(foot,3,web,[[s*.063,h,.078],[s*.105,h+.006,.087],[s*.147,h+.003,.078]],.004)
    }
    pad(foot,3,trim,[s*.105,.099,-.088],[.093,.097,.016],.007)
    pad(foot,3,amber,[s*.105,.115,-.099],[.046,.013,.007])
  }
  return {position,normal,uv,color,skinIndex,skinWeight,surfaces,
    palettes:palettes.map(tones=>tones.map(t=>new Color(t).toArray())),tileCount}
}

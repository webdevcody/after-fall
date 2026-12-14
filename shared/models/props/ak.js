import {surface, sculpt} from './art.js'
import {mesh} from './ak.mesh.js'

// Carved walnut, blue-grey cast paint and a frayed field dressing. The
// forehead, underside and narrow leather end follow independent sweeps.
const blue=0x515e66, slate=0x40494e, dark=0x272d30, lining=0x1e2224
const pewter=0x8b938f, ash=0x92633e, oil=0x6b4932, cloth=0x575548
const profile=[[1,0],[.993,.171],[.959,.223],[.856,.259],[.819,.344],
  [.813,.528],[.793,.633],[.679,.792],[.506,.913],[.282,.982],[0,1]]

const crown=[
  [-22.37,6.73,1.847,1.974],[-21.56,6.761,2.183,2.117],
  [-20.721,6.857,2.374,2.271],[-19.653,6.877,2.472,2.427],
  [-17.442,6.89,2.535,2.486],[-15.711,6.89,2.57,2.501],
  [-12.404,6.89,2.57,2.482],[-6.24,6.89,2.57,2.487],
  [-3.314,6.89,2.57,2.495],[.71,6.89,2.57,2.496],
  [2.32,6.89,2.549,2.504],[3.58,6.837,2.494,2.489],
  [4.342,6.767,2.427,2.431],[4.81,6.709,2.318,2.351],
  [5.148,6.661,2.161,2.266]
]
const lower=[
  [-21.598,4.135,1.914,1.877],[-20.21,4.111,2.216,2.174],
  [-17.43,4.167,2.31,2.467],[-14.813,4.252,2.346,2.474],
  [-12.287,4.224,2.328,2.231],[-9.708,4.508,2.301,1.932],
  [-7.31,4.693,2.213,1.676],[-5.146,4.631,2.055,1.646],
  [-4.213,4.439,1.998,1.802],[-3.107,4.087,2.096,2.253],
  [-1.62,3.92,2.14,2.41],[.398,4.006,2.139,2.337],
  [1.416,4.278,2.083,2.058],[3.284,5.001,1.956,1.433],[4.789,5.762,1.571,1.121]
]
const palm=[
  [-4.309,-.56,1.693,2.685],[-3.384,-.468,1.877,2.774],
  [-1.74,-.219,1.743,2.557],[.584,.09,1.627,2.43],
  [2.907,.534,1.738,2.523],[5.434,1.037,1.851,2.763],
  [6.469,1.206,1.873,2.788],[6.713,1.243,1.829,2.688]
]
const taper=[
  [-57.99,6.89,1.074,1.074],[-57.749,6.89,1.229,1.222],
  [-55.413,6.89,1.223,1.218],[-54.91,6.89,1.067,1.059],
  [-54.69,6.89,.954,.968],[-49.297,6.89,.963,.977],
  [-43.054,6.89,1.009,1.009],[-39.214,6.902,1.068,1.074],
  [-37.204,6.953,1.127,1.234],[-36.448,6.919,1.277,1.391]
]

// A simplified single silhouette on the case. Even under the flashlight
// the amber, cloth, enamel and dark insert have distinct values.
function miniature(p){
  const lay=(color,kind,...rows)=>surface(p,false,'frame',color,kind,rows)
  lay(blue,profile,crown[0],crown[3],crown[6],crown[9],crown[12],crown[14])
  lay(slate,'fold',lower[0],lower[2],lower[7],lower[10],lower[14])
  surface(p,false,'timber',oil,'hardwood',[palm[0],palm[3],palm[6]],[Math.PI/2,0,0])
  lay(slate,'hardwood',taper[0],taper[2],taper[5],taper[9])
  surface(p,false,'timber',ash,'hardwood',[
    [-37.027,6.41,1.754,2.286],[-35.272,6.168,2.427,3.16],
    [-31.11,6.205,2.411,3.241],[-26.027,6.038,2.559,3.28],
    [-24.419,5.108,2.616,2.561],[-21.344,5.243,2.594,2.581]])
  surface(p,false,'timber',ash,'hardwood',[[4.036,6.484,2.175,2.306],
    [5.801,6.493,2.343,2.369],[9.13,6.011,1.882,2.154],
    [12.42,5.225,2.168,2.528],[15.84,4.19,2.462,3.802],[20.798,2.903,2.626,4.958]])
  lay(dark,'graphite',[20.336,3.015,2.683,5.01],[21.29,2.713,2.724,5.131],
    [23.903,.514,2.271,4.219])
  surface(p,false,'frame',0x3f4849,'fold',[[-2.15,-17.679,1.723,3.262],
    [1.793,-18.479,1.734,3.557],[5.41,-19.778,1.713,3.636],
    [9.747,-21.909,1.676,3.647],[12.652,-23.834,1.708,3.04],[14.621,-21.73,1.521,.504]],
  [Math.PI/2,0,0])
  for(const s of [-1,1]){
    p.box('trim',0x54594e,[s*2.381,4.17,15.248],[.24,6.196,3.301],0,[.146,0,-s*.013])
    p.box('trim',0x343e41,[s*2.583,6.583,-8.31],[.242,1.733,12.834])
    p.box('trim',pewter,[s*2.712,6.998,-9.198],[.08,.204,8.142])
    p.box('trim',slate,[s*1.171,10.079,2.306],[1.06,1.608,2.012])
    p.box('trim',dark,[s*1.757,7.587,-30.23],[.71,.549,9.47])
  }
  p.box('frame',dark,[0,8.48,-52.72],[.79,3.851,1.462],0,[.16,0,0])
}

function walnut(p,form,tint){
  sculpt(p,true,'timber',tint,form)
  const {position:v,normal:n,color:c}=p.buckets.get('timber').at(-1).attributes
  for(let i=0;i<v.count;i++){
    const x=v.getX(i),y=v.getY(i),z=v.getZ(i)
    const age=.69+.21*Math.sin(.5*x+.649*y+.31*z)+.11*Math.cos(.836*x-.524*z)
    const exposed=.47+.53*n.getY(i)
    const polish=Math.pow(Math.abs(Math.sin(.74*x-.531*y+.281*z)),6)*exposed
    c.setXYZ(i,c.getX(i)*age+.071*polish,c.getY(i)*age+.044*polish,c.getZ(i)*age+.018*polish)
  }
}

function fabric(p){
  walnut(p,mesh.front,ash)
  walnut(p,mesh.crest,0x83502f)
  walnut(p,mesh.shell,0x885538)
  sculpt(p,true,'rubber',0x473e37,mesh.near)
  sculpt(p,true,'fabric',cloth,mesh.bands)
  sculpt(p,true,'fabric',0x74664a,mesh.light)

  const seam=[[-.865,8.011,13.213],[-.517,8.131,14.521],[.003,8.157,15.582],
    [.428,8.118,16.816],[.892,7.948,18.414]]
  p.line('fabric',0x453d31,seam,.112)
  for(let i=0;i<13;i++){
    const t=i/12,x=-.765+1.561*t
    const y=8.071+.153*Math.sin(Math.PI*t)
    p.box('fabric',i%4?0xaa9060:0x86724e,[x,y,13.688+4.248*t],
      [.245,.092,.11],.037,[.031,.64,-.23*x])
  }

  const edge=[[20.281,2.973,2.576,4.826],[20.538,2.97,2.712,5.042],
    [20.825,2.948,2.756,5.117],[21.071,2.907,2.749,5.131],[21.153,2.903,2.631,5.001]]
  surface(p,true,'rubber',0x2a2b28,'hardwood',edge)
  // Sampled against the actual padded surface, including the sloping
  // shoulder, so the raised thread stays seated in the leather in a turn.
  const seamLine=[[.682,7.903,21.143],[.731,7.823,21.352],[.786,7.645,21.59],
    [.943,7.209,22.115],[1.079,6.809,22.56],[1.204,5.925,23.27],
    [1.179,4.343,24.43],[1.124,3.339,25.189],[1.041,2.322,25.972],
    [.907,1.363,26.72],[.743,.112,28.01],[.676,-1.041,29.301]]
  for(const s of [-1,1]){
    p.line('rubber',0x252322,seamLine.map(([x,y,z])=>[s*x,y,z]),.096)
    p.line('rubber',0x644d39,seamLine.map(([x,y,z])=>[s*(x+.058),y+.021,z]),.061)
    // Slight variations in pitch and color break the thread into worn
    // sections. Extend it beyond the bottom of the camera's field.
    for(let i=0;i<21;i++){
      if((i===4&&s<0)||(i===11&&s>0))continue
      const z=21.438+i*.305+.013*Math.cos(2*i+s)
      const k=seamLine.findIndex(a=>a[2]>z)
      const [x0,y0,z0]=seamLine[k-1],[x1,y1,z1]=seamLine[k]
      const q=(z-z0)/(z1-z0)
      const x=s*(x0+(x1-x0)*q)
      const y=y0+(y1-y0)*q+.123
      const angle=Math.atan2(y0-y1,z1-z0)
      const dy=.124*Math.sin(angle),dz=.124*Math.cos(angle)
      p.line('fabric',i%4?0x998265:0x806b4d,[[x-.019*s,y+dy,z-dz],
        [x+.019*s,y-dy,z+dz]],.031)
    }
  }
}

function accents(p){
  for(const s of [-1,1]){
    // A staggered brushed recess around the shallow hammered side panel.
    const plate=(finish,tint,rows)=>surface(p,true,finish,tint,'fold',
      rows.map(([z,y,w,h,x])=>[z,y,w,h,s*x]))
    plate('frame',0x232c2f,[
      [-16.79,6.41,.142,.507,2.386],[-15.392,6.334,.207,.917,2.417],
      [-13.11,6.186,.231,1.319,2.441],[-8.052,6.13,.234,1.251,2.445],
      [-3.571,6.29,.216,.969,2.433],[-1.479,6.423,.211,.813,2.436],
      [.606,6.589,.193,.611,2.398]])
    plate('frame',0x505c60,[
      [-15.59,6.258,.087,.309,2.538],[-14.76,6.199,.112,.583,2.591],
      [-13.183,6.127,.123,.962,2.612],[-8.143,6.131,.137,.938,2.604],
      [-3.788,6.311,.134,.691,2.571],[-2.022,6.359,.119,.572,2.553],
      [-.762,6.472,.097,.201,2.504]])
    plate('steel',0x747e79,[
      [-16.594,7.437,.064,.106,2.207],[-14.731,7.482,.079,.139,2.32],
      [-6.736,7.485,.083,.122,2.314],[-1.729,7.49,.077,.104,2.348],
      [1.737,7.447,.069,.081,2.232]])
    for(const [z,y,x] of [[-16.224,6.289,2.547],[-12.244,5.878,2.747],[-3.927,6.313,2.707],[1.697,6.616,2.514]]){
      const turn=[0,0,Math.PI/2]
      p.disc('frame',0x282d2d,[s*x,y,z],.309,.156,turn,12)
      p.disc('steel',pewter,[s*(x+.104),y,z],.181,.094,turn,12)
    }
    // A small amber chevron and interrupted wash are modeled, not cards.
    p.line('frame',0xb68c56,[[s*2.727,6.438,-10.232],[s*2.744,5.977,-9.42],
      [s*2.739,6.426,-8.61]],.074)
    for(let i=0;i<5;i++)p.box('frame',i===0?0xa99568:0x2f3738,[s*2.741,6.176,-7.772+i*.417],
      [.046,.698-i*.041,.193],.018,[.34,0,0])
    for(let i=0;i<5;i++){
      const z=-33.962+1.824*i,x=1.924+.047*i
      p.line('rubber',0x332c26,[[s*(x-.182),7.773,z-.608],[s*x,7.119,z-.18],
        [s*(x+.153),6.839,z+.289],[s*(x+.101),7.035,z+.596]],.173)
    }
    p.line('timber',0x5a3928,[[s*2.01,6.194,-34.56],[s*2.162,6.118,-31.951],
      [s*2.214,6.031,-28.091],[s*2.207,6.091,-25.327],[s*2.192,6.186,-23.348]],.104)
  }
}

export function draw(part,detail){
  if(!detail)return miniature(part)
  const layer=(color,shape,rows,material='frame')=>surface(part,true,material,color,shape,rows)
  layer(blue,profile,crown)
  layer(slate,'fold',lower)
  layer(0x424e53,'hardwood',taper)
  surface(part,true,'timber',0x65402b,'hardwood',palm,[Math.PI/2,0,0])
  surface(part,true,'rubber',dark,'hardwood',[[6.019,1.097,1.851,2.771],
    [6.396,1.159,1.962,2.88],[7.008,1.352,1.903,2.889],
    [7.272,1.431,1.72,2.651]],[Math.PI/2,0,0])
  fabric(part)
  accents(part)
  // Layered dark seams bridge the wood, paint and leather contours.
  for(const [z,y,w,h] of [[-36.171,6.17,2.211,3.213],[-21.651,5.307,2.58,2.587],
    [-25.001,8.071,2.034,1.607],[4.621,6.514,2.452,2.433]]){
    layer(0x303839,'graphite',[[z-.716,y,w*.851,h*.939],
      [z-.418,y,w*.994,h],[z+.223,y,w,h],[z+.401,y,w*.922,h*.943]])
    layer(0x726f65,'graphite',[[z+.148,y,w*.951,h*.976],
      [z+.209,y,w*1.014,h*1.011],[z+.289,y,w*.976,h*.99]],'steel')
  }
  layer(0x3e464a,'casting',[[-25.18,8.152,1.481,.741],[-24.536,8.145,1.773,1.394],
    [-23.774,8.124,1.685,1.243],[-21.843,8.024,1.788,1.268],[-19.782,7.961,1.667,1.138]])
  layer(slate,'fold',[[-13.742,9.241,.689,.16],[-11.842,9.276,.922,.21],
    [-7.202,9.336,1.096,.288],[-1.773,9.416,1.323,.343],[1.907,9.411,1.535,.463],
    [3.327,9.352,1.371,.394]])
  for(let i=0;i<9;i++)part.box('frame',slate,[0,9.736-.022*i,.153-.808*i],
    [1.916-.063*i,.167,.367],.073)
  for(const side of [-1,1]){
    surface(part,true,'frame',0x2b3031,'graphite',[
      [.488,9.74,.517,.552,side*1.087],[1.273,10.01,.643,.864,side*1.12],
      [2.644,10.21,.604,1.001,side*1.163],[3.081,10.207,.552,.916,side*1.174],
      [3.232,10.212,.493,.812,side*1.177]])
  }
  part.box('frame',dark,[0,8.649,-52.717],[.736,3.761,1.235],.218,[.107,0,0])
  part.box('steel',0xad9d77,[0,10.679,-52.183],[.267,.311,.343],.082)
  for(const z of [-54.397,-52.961,-38.042]){
    layer(0x252c2f,'hardwood',[[z-.457,6.891,1.058,1.079],
      [z-.281,6.891,1.327,1.339],[z+.232,6.891,1.316,1.321],[z+.45,6.891,1.09,1.087]])
  }
}

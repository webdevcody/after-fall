import {DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping} from 'three'
import {surface, sculpt} from './art.js'
import {mesh} from './scatter.mesh.js'

const {abs,cos,floor,PI,sin}=Math
const charcoal=0x272b2b, soot=0x191c1d, ocean=0x536269, nickel=0x97a19d
const brass=0xab8052, walnut=0x90593c, oil=0x70402d
const casting=[[1,0],[.998,.234],[.982,.482],[.927,.633],[.823,.801],
  [.708,.905],[.599,.954],[.386,.988],[.209,.998],[0,1]]
const oval=[[1,0],[.976,.256],[.88,.484],[.732,.705],[.49,.875],[.247,.97],[0,1]]

// A tile of figured walnut. Broad fluctuations in the cut steer much
// finer pores. Scratches cross the grain, exposing paler wood and taking
// the shine off the finish at the same place in the roughness map.
function varnish(part){
  const timber=part.m.timber.clone()
  part.m={...part.m,timber}
  let seed=2743
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const field=Float32Array.from({length:256*256},random)
  const albedo=new Uint8ClampedArray(field.length*4)
  const relief=new Uint8ClampedArray(albedo.length)
  const smooth=u=>u*u*(3-2*u)
  function noise(u,v,w,h){
    const x=u*w,y=v*h,ix=floor(x),iy=floor(y),a=smooth(x-ix),b=smooth(y-iy)
    const p=ix&(w-1),q=ix+1&(w-1),s=(iy&(h-1))*256,t=(iy+1&(h-1))*256
    return (field[s+p]*(1-a)+field[s+q]*a)*(1-b)+(field[t+p]*(1-a)+field[t+q]*a)*b
  }
  for(let j=0;j<256;j++)for(let i=0;i<256;i++){
    const k=4*(256*j+i),x=i/256,y=j/256
    const ripple=noise(x,y,8,4)
    const u=x+.119*noise(x,y,4,2)+.025*ripple+.007*noise(x,y,16,4)
    const amber=noise(u,y,16,4),wood=noise(u,y,64,4)
    const pore=noise(u,y,128,16)**4, fleck=random()-.5
    const fibre=noise(u+.001*fleck,y,256,8)
    const tone=42+105*wood+70*amber+87*fibre+36*fleck-122*pore
    albedo[k]=tone+9*ripple
    albedo[k+1]=tone-26*(1-amber)
    albedo[k+2]=tone-46*(1-amber)
    relief[k]=125+28*fibre+24*fleck-73*pore
    relief[k+1]=150+51*wood+35*ripple+22*fleck+43*pore
    albedo[k+3]=relief[k+3]=255
  }
  for(let i=0;i<166;i++){
    const x=random()*256,y=random()*256,d=(random()-.55)*.92
    const n=4+random()**4*61
    for(let j=0;j<n;j++){
      const k=((floor(y+j)&255)*256+(floor(x+d*j)&255))*4
      const wear=(.58+.58*random())*sin(j*PI/n)
      if(random()<.17)continue
      albedo[k]+=115*wear
      albedo[k+1]+=144*wear
      albedo[k+2]+=164*wear
      relief[k]-=47*wear
      relief[k+1]+=41*wear
    }
  }
  function tile(samples){
    const map=new DataTexture(new Uint8Array(samples.buffer),256,256)
    map.wrapS=map.wrapT=RepeatWrapping
    map.magFilter=LinearFilter
    map.minFilter=LinearMipmapLinearFilter
    map.generateMipmaps=true
    map.anisotropy=4
    map.needsUpdate=true
    return map
  }
  timber.map=tile(albedo)
  timber.roughnessMap=timber.bumpMap=tile(relief)
  timber.roughness=.655
  timber.bumpScale=.025
}

// Thin warm streaks cut across the heavier stained areas. The cold flecks
// on the steel collect where the rounded edge changes direction.
function weather(part){
  for(const [finish,layers] of part.buckets){
    if(!['timber','frame','steel','rubber'].includes(finish))continue
    for(const g of layers){
      const {color,position,normal,uv}=g.attributes
      for(let i=0;i<position.count;i++){
        const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
        const nx=normal.getX(i),ny=normal.getY(i),nz=normal.getZ(i)
        const n=.5+.27*sin(y*3.4-z*.71)+.23*cos(z*1.87+x*6.12)
        let t=1,r=0,b=0
        if(finish==='timber'){
          const curl=.039*sin(.331*z+.437*y+.239*x)+.017*cos(.568*z-.691*x)
          uv.setXY(i,uv.getX(i)+curl,uv.getY(i)*.69)
          const swirl=sin(z*.43+1.23*y+2.84*x)+.58*cos(.68*z-.487*y-.957*x)
          const scuff=.5+.5*sin(z*5.82-y*3.88)
          const worn=(scuff*n)**2
          t=.79+.193*swirl+.19*n+.078*ny+.21*worn
          r=.025*(.5+.5*swirl)**2+.039*worn
          b=.37*r
        }else if(finish==='rubber'){
          t=.93+.083*n+.09*ny
        }else{
          const glaze=(abs(nx*ny)+abs(nz*nx))**2
          t=.92+.122*n
          // The lip is brighter on the left, where the enamel has abraded.
          const chip=.5+.5*sin(x*14.6+z*3.39-y*9.43)
          const lip=abs(x)>2.62&&y>7.27&&z<1.2
          b=(.093+.241*n+.16*chip**3)*glaze+(lip ? .022+.141*chip**2:0)
          r=b*(.729+.267*n+(x<0&&lip ? .21:0))
        }
        color.setXYZ(i,t*color.getX(i)+r,t*color.getY(i)+.5*(r+b),t*color.getZ(i)+b)
      }
    }
  }
}

function leather(part){
  sculpt(part,true,'rubber',0x332f2b,mesh.leather)
  sculpt(part,true,'fabric',0x594d38,mesh.edge)
  sculpt(part,true,'rubber',0x906241,mesh.welt)
  sculpt(part,true,'rubber',0x514239,mesh.patch)
  sculpt(part,true,'fabric',0xb29366,mesh.thread)
}

// One solid painted silhouette, with the camera's extended leatherwork
// replaced by a rolled lip on the small version resting on a supply case.
export function draw(p,detail){
  if(detail)varnish(p)
  const form=(m,color,profile,rows,keep,rot)=>surface(p,detail,m,color,profile,
    detail?rows:keep.map(j=>rows[j]),rot)
  form('timber',walnut,'hardwood',[
    [4.42,6.32,1.945,2.176],[4.83,6.371,2.247,2.413],
    [5.16,6.392,2.394,2.474],[5.84,6.358,2.293,2.381],
    [6.43,6.19,2.108,2.23],[7.31,6.04,1.878,2.18],
    [8.08,5.938,1.73,2.061],[8.76,5.845,1.719,1.993],
    [9.67,5.708,1.863,2.021],[10.638,5.506,2.079,2.174],
    [11.59,5.27,2.254,2.59],[12.42,5.08,2.347,2.887],
    [13.364,4.882,2.384,3.362],[14.49,4.478,2.432,3.826],
    [15.467,4.064,2.482,4.179],[16.552,3.622,2.507,4.412],
    [18.29,2.91,2.56,4.793],[19.47,2.546,2.602,4.891],
    [20.28,2.327,2.603,4.969],[20.67,2.241,2.503,4.916]
  ],[0,2,7,11,13,19])
  if(detail)leather(p)
  else form('trim',0x3d352e,'fold',[[20.21,2.36,2.64,5.14],
    [21.58,2.09,2.734,5.222],[23.9,.16,2.394,4.925]],[0,1,2])
  form('frame',ocean,casting,[
    [-20.97,6.89,1.584,1.566],[-20.64,6.89,1.812,1.904],
    [-20.04,6.89,2.186,2.233],[-19.38,6.89,2.445,2.433],
    [-18.39,6.89,2.594,2.577],[-16.47,6.89,2.67,2.618],
    [-13.17,6.89,2.67,2.639],[-9.83,6.89,2.67,2.651],
    [-6.232,6.89,2.67,2.648],[-2.16,6.89,2.67,2.668],
    [1.11,6.89,2.67,2.689],[2.18,6.889,2.653,2.641],
    [3.07,6.848,2.588,2.57],[4.071,6.677,2.483,2.491],
    [4.729,6.532,2.398,2.452],[5.105,6.435,2.283,2.317]
  ],[0,3,5,8,11,13,15])
  form('frame',0x3d4646,'fold',[
    [-21.621,4.62,1.476,1.378],[-21.368,4.437,1.812,1.637],
    [-20.604,4.187,2.023,1.872],[-18.105,3.95,2.159,2.273],
    [-15.67,3.683,2.316,2.316],[-12.412,3.706,2.321,2.366],
    [-8.068,3.761,2.317,2.287],[-7.562,3.856,2.201,2.203],
    [-6.137,4.423,2.097,1.935],[-4.568,4.351,1.998,1.769],
    [-2.639,4.014,2.074,2.151],[-1.41,3.77,2.096,2.473],
    [.693,3.889,2.077,2.351],[2.58,4.534,1.949,2.118],[4.88,5.37,1.727,1.461]
  ],[0,4,7,12,14])
  form('timber',oil,'hardwood',[
    [-4.644,-.36,1.576,2.321],[-4.368,-.371,1.817,2.641],
    [-3.872,-.304,1.924,2.929],[-3.244,-.238,1.866,2.85],
    [-2.425,-.217,1.741,2.678],[-1.35,-.178,1.667,2.472],
    [.365,.129,1.651,2.418],[1.884,.379,1.722,2.473],
    [3.166,.76,1.816,2.699],[4.729,1.163,1.841,2.851],
    [5.71,1.347,1.737,2.713],[6.329,1.503,1.381,2.151]
  ],[0,2,6,10],[PI/2,0,0])
  form('steel',0x697576,oval,[
    [-61.59,6.89,1.352,1.352],[-61.442,6.89,1.453,1.453],
    [-60.91,6.89,1.473,1.473],[-57.27,6.89,1.459,1.459],
    [-48.54,6.89,1.417,1.417],[-35.9,6.89,1.436,1.436],
    [-26.39,6.89,1.511,1.511],[-20.732,6.89,1.685,1.685],
    [-19.152,6.89,1.781,1.781]
  ],[0,3,8])
  form('frame',0x303937,'hardwood',[
    [-52.67,4.227,1.021,1.039],[-52.36,4.21,1.164,1.192],
    [-51.79,4.203,1.209,1.198],[-47.15,4.18,1.195,1.145],
    [-38.22,4.13,1.217,1.173],[-34.51,4.07,1.254,1.193]
  ],[0,5])
  form('timber',0x996341,'hardwood',[
    [-38.815,4.303,1.689,1.586],[-38.464,4.27,2.137,2.254],
    [-38.126,4.177,2.32,2.499],[-37.584,4.144,2.416,2.612],
    [-36.778,4.124,2.503,2.67],[-35.246,4.122,2.536,2.673],
    [-33.472,4.141,2.517,2.695],[-31.14,4.124,2.458,2.716],
    [-29.74,4.146,2.433,2.706],[-27.67,4.192,2.493,2.752],
    [-25.107,4.227,2.643,2.79],[-23.863,4.208,2.711,2.844],
    [-22.65,4.207,2.69,2.788],[-21.945,4.23,2.534,2.61],
    [-21.541,4.247,2.231,2.473],[-21.16,4.316,1.901,2.162]
  ],[0,3,8,11,15])
  if(!detail){
    miniature(p)
    return
  }
  accents(p)
  weather(p)
}

function miniature(p){
  const panel=(tint,profile,rows)=>surface(p,false,'trim',tint,profile,rows)
  panel(0x484139,'fold',[[-15.86,-2.767,2.32,4.263],[-14.89,-2.712,2.477,4.58],
    [-8.24,-2.712,2.477,4.58],[-7.12,-2.77,2.331,4.27]])
  panel(0x768683,'fold',[[-16.49,6.81,.094,.481,2.53],[-13.817,6.51,.266,1.47,2.557],
    [-3.37,6.42,.261,1.252,2.577],[1.418,6.738,.184,.535,2.56]])
  panel(0x978061,'hardwood',[[4.825,6.439,2.439,2.534],[5.442,6.439,2.439,2.534]])
  p.box('trim',0x7c9b9d,[2.515,-5.39,-11.45],[.124,1.068,8.38])
  p.box('trim',0x879294,[0,8.296,-38.88],[.636,.338,39.64])
  p.box('trim',0x303632,[0,9.217,-56.238],[.776,2.025,1.521])
  for(const side of [-1,1])p.box('frame',charcoal,[side*1.16,9.754,2.083],[1.06,1.596,2.245])
  for(const z of [-37.31,-23.326])p.box('trim',0x704428,[2.392,4.48,z],[.299,2.821,.572])
  for(const z of [-5.47,-4.41,-3.39])p.box('trim',0x272f2d,[2.785,6.426,z],[.165,2.152,.324],0,[-.439,0,0])
}

function accents(p){
  const panel=(m,tint,profile,rows)=>surface(p,true,m,tint,profile,rows)
  // Blue-black porcelain enamel, polished through to bronze where it
  // brushes against the old walnut. Each lip has a different shoulder.
  panel('frame',soot,casting,[
    [4.034,6.66,2.464,2.396],[4.233,6.607,2.552,2.596],
    [4.758,6.532,2.519,2.581],[5.218,6.388,2.49,2.527],
    [5.443,6.389,2.36,2.378]])
  panel('steel',brass,casting,[[5.107,6.414,2.468,2.483],
    [5.229,6.405,2.51,2.548],[5.342,6.394,2.496,2.543],[5.449,6.38,2.376,2.418]])
  panel('rubber',charcoal,casting,[[-16.257,3.764,2.272,1.87],
    [-15.904,3.517,2.471,2.187],[-15.343,3.482,2.537,2.301],
    [-7.582,3.397,2.531,2.281],[-7.078,3.481,2.456,2.126],
    [-6.737,3.904,2.069,1.728]])
  panel('steel',0x646b69,'fold',[
    [-58.319,8.281,.372,.117],[-57.433,8.28,.456,.224],[-53.968,8.249,.461,.239],
    [-42.461,8.256,.488,.314],[-27.883,8.384,.616,.319],
    [-21.241,8.51,.647,.24],[-19.8,8.501,.522,.147]])
  panel('frame',charcoal,'graphite',[
    [-57.416,8.279,.398,.307],[-56.83,8.878,.46,.952],
    [-56.367,9.189,.42,1.25],[-55.781,9.186,.396,1.189],[-55.526,8.858,.319,.733]])
  p.disc('steel',0xd2a558,[0,10.224,-55.719],.135,.207,undefined,10)
  for(const [z,y,w,h] of [[-60.532,6.89,1.541,1.523],[-54.648,6.89,1.589,1.621],
    [-51.49,4.187,1.306,1.287],[-38.588,4.102,2.207,2.435],
    [-21.486,4.272,2.379,2.557],[-20.89,6.89,1.928,1.928]]){
    panel('frame',0x303a40,oval,[[z-.434,y,w*.87,h*.87],[z-.284,y,w,h],
      [z+.19,y,w,h],[z+.286,y,w*.96,h*.967],[z+.422,y,w*.888,h*.898]])
  }

  // The two broad reliefs are intentionally unlike. The long, swept
  // one catches the sunset fill and the shorter one is seen on the case.
  for(const side of [-1,1]){
    const start=side<0?-16.697:-15.113
    const rail=(finish,tint,rows)=>panel(finish,tint,'fold',
      rows.map(([z,y,w,h,x])=>[z,y,w,h,side*x]))
    rail('rubber',soot,[
      [start,6.828,.089,.552,2.468],[start+1.428,6.521,.216,1.379,2.531],
      [start+2.65,6.435,.265,1.531,2.534],[-7.94,6.351,.267,1.465,2.546],
      [-3.6,6.391,.263,1.369,2.565],[-.846,6.474,.196,1.065,2.576],
      [1.62,6.577,.164,.751,2.492],[2.846,6.772,.044,.301,2.352]])
    rail('frame',side<0?0x607077:0x636765,[
      [start+.51,6.88,.039,.383,2.647],[start+1.666,6.591,.116,1.124,2.677],
      [start+2.833,6.419,.126,1.298,2.732],[-8.54,6.401,.128,1.212,2.74],
      [-3.312,6.438,.133,1.117,2.745],[-1.712,6.482,.129,.916,2.731],
      [.921,6.593,.112,.638,2.63],[2.088,6.687,.041,.353,2.522]])
    p.line('steel',0xb9bdb0,[[side*2.59,7.61,start+.6],[side*2.688,7.9,start+2.61],
      [side*2.717,7.821,-10.56],[side*2.731,7.76,-6.67],
      [side*2.71,7.665,-3.271],[side*2.603,7.381,-.754]],.059)
    // The surviving polish down the edge skips over the deepest scuffs.
    for(const [x,y,z,len] of [[2.849,6.761,-11.64,1.69],[2.858,6.735,-9.62,.69],
      [2.853,5.921,-6.48,1.87],[2.855,5.939,-4.37,.53]]){
      p.line('steel',side<0?0xafa394:0x878f93,[[side*x,y,z],
        [side*(x+.018),y+.061,z+.48*len],[side*x,y+.128,z+len]],.032)
    }
    for(const [z,y,x,r] of [[start+2.77,6.553,2.841,.233],[-1.806,6.46,2.821,.243],
      [2.87,7.082,2.533,.313],[-18.164,6.591,2.584,.242]]){
      const turn=[0,0,PI/2]
      p.disc('rubber',soot,[side*x,y,z],r*1.33,.126,turn,14)
      p.disc('steel',z===2.87?brass:0x738084,[side*(x+.073),y,z],r,.081,turn,14)
      p.disc('frame',charcoal,[side*(x+.112),y,z],r*.587,.032,turn,10)
    }
    // Hand-carved scallops fade out short of each rounded end.
    for(let i=0;i<11;i++){
      const z=-35.934+i*1.111
      const w=2.446+.108*cos(.51*(z+36.14))
      const slant=.264+.025*i
      p.line('timber',i%3?0x69391e:0x73452d,[[side*w*.772,2.081,z+.227],
        [side*w*.927,2.926,z+.143],[side*w,4.121,z],
        [side*w*.942,5.189,z-slant*.47],[side*w*.737,6.011,z-slant]],.096)
    }
    p.line('steel',0x737d78,[[side*.93,8.001,-57.691],[side*.893,7.989,-49.19],
      [side*.92,8.023,-39.641],[side*.948,8.122,-29.155],[side*.987,8.24,-22.535]],.037)
    // Stepped crest for the two painted flecks added by the shared rig.
    panel('frame',0x3c4542,'graphite',[
      [.227,9.168,.432,.269,side*.936],[.935,9.548,.476,.588,side*1.03],
      [1.632,9.819,.581,.847,side*1.097],[2.369,9.897,.629,.896,side*1.122],
      [2.954,9.948,.606,.821,side*1.147],[3.154,9.932,.538,.739,side*1.155],
      [3.284,9.966,.485,.653,side*1.147]])
    p.disc('frame',soot,[side*1.14,10.381,3.235],.246,.171,undefined,15)
    p.line('steel',0x7c8381,[[side*.916,9.438,.292],[side*1.079,10.341,1.276],
      [side*1.114,10.733,2.074],[side*1.146,10.779,2.662],[side*1.148,10.692,3.113]],.052)
  }
  // A quiet ribbed, recessed band skims the top. Irregular highlights on
  // the bevel are readable when the rest of the metal falls into shadow.
  panel('frame',0x30373a,'fold',[[-13.44,9.383,.57,.075],[-10.94,9.421,.694,.179],
    [-7.63,9.486,.763,.236],[-3.111,9.527,.822,.229],[-.674,9.554,.862,.222],
    [.745,9.585,.877,.226],[1.659,9.536,.818,.184],[2.373,9.37,.68,.113]])
  for(let i=0;i<12;i++){
    const t=i/11,z=-8.191+t*9.279
    p.box('steel',i===10?nickel:0x5c6865,[0,9.717+.082*t,z],
      [1.281+.233*t,.082,.147],.037,[-.006,.023,0])
  }
}

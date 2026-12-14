// Original After Fall hand-held artwork. All surfaces are drawn in the
// camera rig's existing coordinates. The exchange prop is a separate actor.
import {BufferGeometry, Float32BufferAttribute, LatheGeometry, Vector2} from 'three'
import {skin, sculpt, surface} from './art.js'
import {mesh} from './carbine.mesh.js'

const soot=0x222729, charcoal=0x393f40, pewter=0x636967
const graphite=0x52595a, slate=0x464c4b, ash=0x797a74
const {PI,sin,cos,abs}=Math

// The small foreshortened silhouette on the kit case has only two paint
// groups. Pleats, secondary insets and the extended camera tail are omitted.
function caseArt(p) {
  const band=(color,rows,m='frame')=>surface(p,false,m,color,'casting',rows)
  band(slate,[[-54.39,6.9,1.1,1.1],[-51,6.9,1.19,1.19],[-50.92,6.9,.84,.84],[-40,6.9,.98,.98]])
  band(charcoal,[[-41.66,6.89,1.74,1.9],[-40.64,6.89,2.49,2.64],[-21.1,6.89,2.57,2.87],[-19.5,6.89,2.36,2.26]])
  band(graphite,[[-21,6.41,2.06,2.72],[-18.75,6.15,2.73,3.49],[-10.72,6.15,2.76,3.49],
    [-8.29,6.45,2.76,3.19],[3.53,6.51,2.7,3.14],[5.6,6.85,2.12,2.1]])
  band(pewter,[[4.94,6.82,1.91,1.96],[12.46,5.98,1.75,1.98]])
  band(charcoal,[[10.71,6.17,1.61,1.67],[12.83,5.95,1.943,2.06],[18.19,5.32,2.03,2.49],
    [20.97,4.72,2.12,3.04],[22.56,3.81,2.17,3.87],[23.89,2.44,1.99,3.78]])
  band(soot,[[-.34,10.33,1.52,1.33],[.97,11.16,1.93,2.12],[3.86,11.07,1.99,2.24]])
  band(slate,[[-49.73,8.12,.63,1.85],[-48.95,9.36,.48,2.74],[-47.29,8.7,.31,1.21]])
  surface(p,false,'frame',soot,'fold',[[-6.17,-1.2,1.72,2.74],[-5.73,-1.12,1.92,2.89],
    [1.09,.09,1.78,2.54],[4.2,.43,1.98,3.2]],[-PI/2,0,0])
  surface(p,false,'frame',graphite,'fold',[[-11.28,17.16,1.84,3.32],[-9.6,16.89,2.07,3.44],
    [1.31,14.73,1.94,3.21],[3.11,14.38,1.88,3.06]],[-PI/2,0,0])
  for(const side of [-1,1]){
    const flank=(a,b,y,h,w,x,color)=>band(color,[[a,y,w,h,x*side],[b,y,w,h,x*side]],'trim')
    flank(-18.65,-12.55,5.55,1.84,.31,2.64,pewter)
    flank(-11.81,-3.6,6.87,.53,.24,2.67,soot)
    flank(-39.63,-22.22,6.91,.97,.21,2.49,graphite)
    p.box('trim',0x978b6e,[side*1.99,-8.54,-16.63],[.28,.97,6.41],0,[.19,0,0])
    p.box('trim',0x969991,[side*2.58,6.61,-39.23],[.29,1.64,.54],0,[.53,0,0])
  }
}

// A shallow graphite moulding, one rolled edge and a flat diagonal end.
// Keep the paired profile points on the camera center plane, including
// the close corners beyond the visible edge of the raised pose.
function shoulder(p){
  surface(p,true,'frame',graphite,'fluted',[
    [10.62,6.29,1.51,1.46],[10.83,6.17,1.83,1.83],[11.19,6.08,1.96,1.99],
    [12.83,5.95,1.943,2.06],[15.97,5.71,1.97,2.18],[18.19,5.32,2.03,2.49],
    [20.22,4.97,2.055,2.77],[21.26,4.61,2.109,3.1],[22.56,3.90,2.134,3.69],
    [23.21,3.34,2.159,3.946],[23.31,3.34,1.995,3.808]])
  surface(p,true,'steel',charcoal,'fluted',[
    [11.28,6.07,1.95,1.96],[11.42,6.05,2.01,2.098],[11.94,6.01,2.012,2.096],
    [12.02,6.01,1.93,1.99]])
  surface(p,true,'rubber',0x343938,'graphite',[
    [12.41,7.22,.94,.62],[12.78,7.19,1.382,.88],[15.29,7.12,1.483,.91],
    [18.61,7,1.51,.93],[20.01,6.92,1.472,.88],[21.24,6.85,1.213,.79]])
  surface(p,true,'frame',0x42484a,'fold',[
    [18.26,4.12,1.79,.85],[19.15,3.82,1.944,1.22],[20.17,3.48,2.029,1.83],
    [21.49,3.12,2.15,2.83],[22.67,2.76,2.173,3.51],[23.39,2.47,2.073,3.59]])
  surface(p,true,'rubber',charcoal,[[1,0],[.996,.53],[.955,.85],[.904,.961],[.77,1],[0,1]],[
    [22.59,3.79,1.97,3.68],[22.88,3.39,2.16,4.11],[23.36,3.06,2.207,4.154],
    [23.71,2.95,2.201,4.041],[24.43,1.874,2.19,3.37],[25.57,.29,2.176,2.14],
    [26.72,-1.43,2.126,.99],[26.95,-1.62,1.985,.64],[27.015,-1.74,1.86,.34]])
  // Broad shallow inset on the camera-facing bevel. The two thin lips
  // break up the highlight without obscuring the textile grain.
  const pad=[[23.17,6.76,1.26,.482],[23.64,6.256,1.554,1.02],
    [24.26,4.904,1.625,.971],[25.39,2.106,1.62,.966],
    [26.53,-.732,1.574,.94],[26.81,-1.412,1.496,.716],[26.89,-1.72,1.29,.42]]
  surface(p,true,'frame',0x444848,'fold',pad)
  for(const side of [-1,1]){
    surface(p,true,'steel',slate,'pewter',[
      [23.64,6.13,.122,.58,side*1.831],[23.92,5.55,.156,1.087,side*1.854],
      [25.61,1.36,.144,1.058,side*1.847],[26.53,-.846,.122,.895,side*1.819],
      [26.77,-1.484,.081,.47,side*1.81]])
  }
}

function shell(p) {
  const cast=(paint,kind,rows,mat='frame')=>surface(p,true,mat,paint,kind,rows)
  cast(graphite,'casting',[[-20.27,6.89,1.94,1.8],[-19.97,6.89,2.19,2.09],
    [-18.42,6.89,2.62,2.31],[-16.48,6.89,2.76,2.4],[-12.96,6.89,2.76,2.4],
    [-10.32,6.89,2.76,2.39],[-6.27,6.89,2.76,2.34],[-2.1,6.89,2.76,2.38],
    [2.09,6.89,2.76,2.38],[3.52,6.89,2.67,2.32],[4.78,6.84,2.47,2.24],[5.38,6.76,2.12,2.12]])
  cast(charcoal,'graphite',[[-20.05,4.26,1.61,1.33],[-19.32,4.07,2.23,1.96],
    [-18.77,3.76,2.39,2.37],[-11.19,3.68,2.36,2.43],[-10.96,3.79,2.22,2.12],
    [-9.41,4.65,2.16,1.71],[-3.27,4.57,2.06,1.68],[-1.63,4.27,2.21,2.04],
    [2.05,4.5,2.15,1.93],[4.73,5.73,1.94,1.72],[5.04,6.25,1.83,1.42]])
  cast(slate,'fold',[[-19.61,2.19,2.12,.43],[-19.41,1.93,2.39,.64],
    [-18.96,1.87,2.52,.69],[-11.04,1.86,2.48,.69],[-10.71,2.06,2.29,.54]],'steel')
  surface(p,true,'rubber',charcoal,'fluted',[[-6.54,-1.25,1.62,2.53],
    [-6.24,-1.19,1.87,2.78],[-5.73,-1.11,1.86,2.81],[-2.39,-.36,1.71,2.57],
    [1.17,.13,1.69,2.64],[2.42,.09,1.88,2.81],[3.82,.34,1.95,3.39]],[-PI/2,0,0])
  cast(slate,'pewter',[[4.72,6.84,2.28,2.07],[4.88,6.83,2.43,2.21],[5.47,6.78,2.46,2.23],
    [5.72,6.73,2.31,2.18],[6.05,6.71,2.29,2.19],[6.21,6.68,2.09,2.01]])
  cast(pewter,'hardwood',[[5.78,6.7,2.12,1.96],[6.13,6.68,2.18,2.14],
    [6.42,6.61,2.14,2.12],[6.91,6.59,1.84,1.87],[8.62,6.34,1.77,1.9],
    [10.96,6.13,1.79,1.86],[13.42,5.72,1.85,1.89]],'steel')
  cast(soot,'hardwood',[[6.34,6.63,2.13,2.16],[6.58,6.61,2.19,2.17],[6.88,6.59,2.13,2.17],
    [7.03,6.57,1.93,1.92]])
  cast(0x888477,'hardwood',[[7.07,6.54,1.83,1.89],[7.16,6.54,1.94,1.96],[7.31,6.52,1.96,1.97],
    [7.38,6.51,1.84,1.88]],'steel')
  sculpt(p,true,'frame',0x2a3031,mesh.shadow)
  sculpt(p,true,'frame',slate,mesh.basalt)
  sculpt(p,true,'steel',pewter,mesh.pewter)
  sculpt(p,true,'rubber',slate,mesh.rubber)
  for(const side of [-1,1]){
    // Little stamped reliefs sit in the broad, otherwise blank side panels.
    for(const [z,y,r] of [[-17,5.38,.46],[-.39,5.41,.44],[-10.66,5.21,.27]]){
      p.disc('frame',soot,[side*2.943,y,z],r,.106,[0,0,PI/2],12)
      p.disc('steel',pewter,[side*2.996,y,z],r*.66,.025,[0,0,PI/2],12)
      p.disc('frame',charcoal,[side*3.009,y,z],r*.47,.022,[0,0,PI/2],10)
    }
  }
  shoulder(p)
}

// Narrower highlights on the far silhouette, wider at the camera so the
// spacing remains legible in perspective.
function highlights(p) {
  surface(p,true,'steel',slate,'hardwood',[[-54.39,6.89,.96,.99],[-54.2,6.89,1.22,1.22],
    [-53.85,6.89,1.19,1.19],[-53.52,6.89,1.1,1.11],[-51.38,6.89,1.15,1.15],
    [-51.04,6.89,1.19,1.19],[-50.87,6.89,.95,.94],[-48.3,6.89,.89,.89],[-40.26,6.89,1.01,1.01]])
  surface(p,true,'frame',charcoal,'fold',[[-50.36,7.39,.99,1.32],[-49.87,8.35,.81,2.51],
    [-49.43,9.39,.42,2.67],[-48.61,9.39,.41,2.67],[-48.32,8.36,.48,1.64],[-46.76,7.36,.94,.85]])
  p.disc('steel',0x999889,[0,11.93,-48.56],.133,.13,undefined,8)
  surface(p,true,'frame',charcoal,'casting',[[-42.18,6.89,1.26,1.54],[-41.91,6.89,1.93,2.07],
    [-41.39,6.89,2.2,2.36],[-40.22,6.89,2.34,2.55],[-38,6.89,2.41,2.77],
    [-32.11,6.89,2.44,2.83],[-29.43,6.89,2.45,2.8],[-23.92,6.89,2.46,2.86],
    [-21.3,6.89,2.52,2.81],[-20.61,6.89,2.45,2.64],[-19.74,6.89,2.14,2.37]])
  for(const z of [-41.4,-21.49]){
    surface(p,true,'steel',slate,'fluted',[[z-.13,6.89,2.11,2.23],[z+.12,6.89,2.58,2.86],
      [z+.68,6.89,2.61,2.91],[z+.8,6.89,2.48,2.79]])
  }
  surface(p,true,'frame',soot,'fold',[[-40.62,9.07,1.34,.53],[-39.18,9.1,1.58,.68],
    [-22.07,9.07,1.6,.73],[-17.16,9,1.59,.72],[1.04,8.96,1.74,.73],[3.9,8.98,1.98,.74]])
  // A continuous pressed pattern avoids the flat comb silhouette of the
  // earlier camera art. The very shallow notches catch light as it tilts.
  const xs=[-.99,-.8,-.68,.68,.8,.99], points=[],uv=[],index=[]
  const pattern=[[0,0],[.15,.04],[.23,.83],[.35,1],[1.21,1],[1.32,.87],[1.43,.12],[1.54,.01]]
  for(let k=0;k<22;k++)for(const [v,a] of pattern){
    const z=-38.97+k*1.72+v
    for(const x of xs){
      const j=points.length/3
      points.push(x*(1.48+.31*a),9.46+.69*a-.49*abs(x)**8,z)
      uv.push(x*.21,z*.125)
      if(j<6||j%6===0)continue
      index.push(j-7,j-1,j-6,j-1,j,j-6)
    }
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(points,3))
  g.setAttribute('uv',new Float32BufferAttribute(uv,2))
  g.setIndex(index)
  skin(p,true,'frame',graphite,g)
}

function halo(p) {
  surface(p,true,'frame',charcoal,'casting',[[-2.13,9.39,1.52,.27],[-1.81,9.66,1.84,.53],
    [-.93,9.69,2.02,.6],[2.66,9.78,2.11,.68],[3.89,9.71,1.94,.79],[4.06,9.52,1.79,.71]])
  for(const sign of [-1,1]){
    const x=sign*1.49
    surface(p,true,'frame',slate,'pewter',[[-1.27,10.36,.33,.53,x],[-.72,10.73,.4,.91,x],
      [.57,11.46,.51,1.42,x],[1.24,11.49,.53,1.64,x],[3.31,11.41,.58,1.66,x],
      [3.82,11.21,.5,1.61,x],[3.93,11.14,.447,1.58,x]])
    p.disc('steel',pewter,[sign*1.46,12.04,3.867],.309,.159,undefined,14)
    p.disc('frame',soot,[sign*1.46,12.04,3.943],.236,.063,undefined,14)
  }
  const turn=(m,c,path,n=28)=>{
    const shape=new LatheGeometry(path.map(([x,y])=>new Vector2(x,y)),n)
    skin(p,true,m,c,shape,[0,12.04,2.22],[PI/2,0,0])
  }
  turn('frame',graphite,[[1.2,-.89],[1.39,-.77],[1.53,-.44],[1.575,.35],[1.55,.62],
    [1.38,.78],[1.23,.83],[1.09,.79],[1,.65],[.992,-.72],[1.2,-.89]])
  turn('steel',ash,[[1.32,.786],[1.3,.828],[1.17,.853],[1.09,.827],[1.06,.77]])
  turn('rubber',soot,[[1.11,.786],[1,.694],[.958,.58],[.989,-.48],[1.09,-.75]])
  surface(p,true,'steel',pewter,'fold',[[3.87,9.86,1.43,.39],[4.04,9.89,1.57,.32],[4.18,9.93,1.33,.24]])
}

// Mottle the dark lacquer in broad patches, then break up its narrow
// highlights with dry abrasion. Evaluate in local space to keep the wear
// still through motion and carry it into the baked color atlas.
function patina(part) {
  for(const [key,layers] of part.buckets)for(const layer of layers){
    const {color,position,normal,uv}=layer.attributes
    const metal=key==='frame'||key==='steel'
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
      const nx=normal.getX(i),ny=normal.getY(i),nz=normal.getZ(i)
      const oxide=.5+.24*cos(x*1.12-y*.58+z*.82)+.26*sin(x*1.98+y*.39+z*1.76)
      const abrasion=.5+.5*sin(x*9.2+z*8.81)*cos(y*12.7+z*1.91)
      const edge=Math.min(1,abs(nx*ny)+abs(ny*nz)+abs(nx*nz))
      const glint=(metal?.153:.084)*edge*edge*abrasion**3
      const strength=.74+.39*oxide+.18*abrasion
      color.setXYZ(i,color.getX(i)*strength+glint,
        color.getY(i)*strength+glint*.98,color.getZ(i)*strength+glint*(1.09-.31*oxide))
      if(metal)uv.setY(i,uv.getY(i)+uv.getX(i)*.31)
    }
  }
}

export function draw(part,detail) {
  if(!detail)return caseArt(part)
  shell(part)
  highlights(part)
  halo(part)
  patina(part)
}
